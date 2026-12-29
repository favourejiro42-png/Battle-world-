import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import * as Auth from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import * as DB from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import * as Storage from "https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js";
import config from "./config.js";

const firebaseApp = initializeApp(config);
const auth = Auth.getAuth(firebaseApp);
const db = DB.getFirestore(firebaseApp);
const storage = Storage.getStorage(firebaseApp);
const app = document.querySelector("#app");
const nav = document.querySelector("#nav");

const fields = {
  name: ["Character name", "text"],
  universe: ["Universe / origin", "text"],
  bio: ["Biography", "textarea"],
  powers: ["Powers and abilities", "textarea"],
  feats: ["Demonstrated feats", "textarea"],
  weaknesses: ["Weaknesses and limitations", "textarea"],
  equipment: ["Equipment", "textarea"]
};
const navItems = [
  ["home", "⌂", "Home"],
  ["versus", "⚔", "Versus"],
  ["live", "♟", "Live"],
  ["vault", "▣", "Vault"],
  ["rankings", "♛", "Rankings"],
  ["profile", "◉", "Profile"]
];
let user = null;
let unsubscribeRoom = null;
let currentRoute = "home";
let cachedCharacters = [];

const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
}[c]));
const el = id => document.getElementById(id);
const showError = error => alert(error?.message || "Something went wrong. Please try again.");
async function safe(task) {
  try { await task(); } catch (error) { console.error(error); showError(error); }
}
function setBusy(button, busy, label) {
  if (!button) return;
  button.disabled = busy;
  if (label) button.textContent = label;
}
function characterOptions(list, selected = "") {
  return `<option value="">Select a character</option>` + list.map(c =>
    `<option value="${escapeHTML(c.id)}" ${c.id === selected ? "selected" : ""}>${escapeHTML(c.name)} · ${escapeHTML(c.universe || "Unknown universe")}</option>`
  ).join("");
}
async function getCharacters() {
  const snap = await DB.getDocs(DB.query(
    DB.collection(db, "characters"),
    DB.where("owner", "==", user.uid)
  ));
  cachedCharacters = snap.docs.map(doc => ({ id: doc.id, ...doc.data() })).sort((a,b) => (a.name || "").localeCompare(b.name || ""));
  return cachedCharacters;
}
async function callBattle(payload) {
  const response = await fetch("/api/battle", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${await user.getIdToken()}`
    },
    body: JSON.stringify(payload)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Battle request failed.");
  return result;
}
function renderResult(result) {
  const evidence = Array.isArray(result.evidence) ? result.evidence : [];
  return `<section class="result-panel">
    <div class="eyebrow">BATTLE VERDICT</div>
    <h2>${escapeHTML(result.winner || "Inconclusive")}</h2>
    <div class="result-meta"><span>${escapeHTML(result.confidence || "Unrated")} confidence</span><span>${escapeHTML(result.verdictType || "AI assessment")}</span></div>
    <h3>The clash</h3><p>${escapeHTML(result.narrative)}</p>
    <h3>Why this verdict?</h3><p>${escapeHTML(result.reason)}</p>
    ${evidence.length ? `<h3>Evidence considered</h3><ul>${evidence.map(x => `<li>${escapeHTML(x)}</li>`).join("")}</ul>` : ""}
    <p class="disclaimer">Fictional analysis based on the submitted character information. Missing or unsupported feats are not assumed.</p>
  </section>`;
}
function renderNav() {
  nav.hidden = false;
  nav.innerHTML = navItems.map(([route, icon, label]) =>
    `<a href="#${route}" class="${route === currentRoute ? "active" : ""}" aria-label="${label}">
      <span class="nav-icon">${icon}</span><span>${label}</span>
    </a>`
  ).join("");
}
function shellHeader(kicker, title, description = "") {
  return `<header class="page-heading cinematic-heading"><div class="brand-mini"><span class="brand-mark">✦</span><span><b>BATTLE WORLD</b><small>by StoryLoft</small></span><a href="#vault">▣ My Vault</a><a href="#settings" aria-label="Settings">⚙</a></div><div class="heading-copy"><div class="eyebrow">${escapeHTML(kicker)}</div><h1>${title}</h1>${description ? `<p>${description}</p>` : ""}</div></header>`;
}
function loginView() {
  nav.hidden = true;
  app.innerHTML = `<section class="auth-layout">
    <div class="auth-art"><img src="hero.jpg" alt="Cosmic warrior standing before a dimensional portal"><div class="brand-lockup"><div class="eyebrow">AN OFFICIAL STORYLOFT PRODUCT</div><h1>BATTLE<br>WORLD</h1><p>WHERE UNIVERSES COLLIDE</p></div></div>
    <div class="auth-card"><div class="eyebrow">ENTER THE MULTIVERSE</div><h2>Your next battle begins here.</h2><p class="muted">Sign in or create an account to build your fighter vault and enter the arena.</p>
      <label>Email address<input id="email" type="email" autocomplete="email" placeholder="you@example.com"></label>
      <label>Password<input id="password" type="password" autocomplete="current-password" placeholder="At least 6 characters"></label>
      <button id="sign-in" class="primary">Sign in <span>↗</span></button>
      <button id="create-account" class="secondary">Create account</button>
      <button id="reset-password" class="text-button">Forgot your password?</button>
      <p class="tiny muted">By continuing, you agree to use Battle World responsibly. Character submissions are your responsibility.</p>
    </div>
  </section>`;
  el("sign-in").onclick = () => safe(() => Auth.signInWithEmailAndPassword(auth, el("email").value.trim(), el("password").value));
  el("create-account").onclick = () => safe(async () => {
    const email = el("email").value.trim(), password = el("password").value;
    if (password.length < 6) throw new Error("Use a password with at least 6 characters.");
    await Auth.createUserWithEmailAndPassword(auth, email, password);
  });
  el("reset-password").onclick = () => safe(async () => {
    if (!el("email").value.trim()) throw new Error("Enter your email address first.");
    await Auth.sendPasswordResetEmail(auth, el("email").value.trim());
    alert("Password reset email sent. Check your inbox.");
  });
}
async function homePage() {
  const chars = await getCharacters();
  const recentSnap = await DB.getDocs(DB.query(
    DB.collection(db, "battles"),
    DB.where("players", "array-contains", user.uid),
    DB.limit(5)
  ));
  const recent = recentSnap.docs.map(d => ({ id:d.id, ...d.data() })).sort((a,b) => (b.at || 0) - (a.at || 0));
  app.innerHTML = `<section class="home-hero">
    <div class="hero-copy"><div class="eyebrow">THE MULTIVERSE AWAITS</div><h1>WHERE<br>WORLDS<br><em>COLLIDE.</em></h1><p>Bring your characters. Bring their stories. Let the evidence decide.</p>
    <a class="hero-cta" href="#versus">ENTER THE ARENA <span>↗</span></a></div>
  </section>
  <div class="welcome-line"><div><span class="eyebrow">COMMAND CENTRE</span><h2>Welcome back, ${escapeHTML((user.email || "fighter").split("@")[0])}</h2></div><span class="status-pill"><i></i> ARENA ONLINE</span></div>
  <section class="dashboard-grid">
    <a href="#versus" class="feature-card feature-purple"><span class="feature-symbol">⚔</span><span class="eyebrow">AI MATCHUP</span><h3>AI Versus</h3><p>Put two characters head-to-head.</p><b>START A BATTLE ↗</b></a>
    <a href="#live" class="feature-card feature-blue"><span class="feature-symbol">◎</span><span class="eyebrow">MULTIPLAYER</span><h3>Live Battle</h3><p>Challenge another player in a shared room.</p><b>ENTER LIVE ARENA ↗</b></a>
    <a href="#vault" class="feature-card feature-gold"><span class="feature-symbol">◈</span><span class="eyebrow">YOUR UNIVERSE</span><h3>Character Vault</h3><p>${chars.length} character${chars.length === 1 ? "" : "s"} registered.</p><b>MANAGE FIGHTERS ↗</b></a>
  </section>
  <section class="section-block"><div class="section-title"><div><div class="eyebrow">RECENT ACTIVITY</div><h2>Battle records</h2></div><a href="#profile">View all ↗</a></div>
  ${recent.length ? recent.map(r => `<article class="history-row"><div><b>${escapeHTML(r.winner || "Battle complete")}</b><small>${escapeHTML(r.reason || "Verdict recorded")}</small></div><span>${r.at ? new Date(r.at).toLocaleDateString() : "Recent"}</span></article>`).join("") : `<div class="empty-state"><span>✧</span><b>Your arena is quiet.</b><p>Your completed battles will appear here.</p></div>`}
  </section>`;
}
async function vaultPage() {
  const list = await getCharacters();
  app.innerHTML = `${shellHeader("YOUR COLLECTION", "Character Vault", "Build the fighters who will represent your universe.")}
    <section class="panel"><div class="panel-heading"><div><div class="eyebrow">CHARACTER DOSSIER</div><h2 id="form-title">Create a character</h2></div><span class="panel-mark">◈</span></div>
    <form id="character-form" class="character-form">
      ${Object.entries(fields).map(([key,[label,type]]) => `<label>${label}${type === "textarea" ? `<textarea id="field-${key}" maxlength="1500" rows="${key === "bio" ? 3 : 4}" placeholder="Describe ${label.toLowerCase()}..."></textarea>` : `<input id="field-${key}" maxlength="150" placeholder="${label}">`}</label>`).join("")}
      <div class="form-actions"><button class="primary" id="save-character" type="submit">Save character</button><button class="secondary" id="cancel-edit" type="button" hidden>Cancel edit</button></div>
    </form></section>
    <section class="section-block"><div class="section-title"><div><div class="eyebrow">REGISTERED FIGHTERS</div><h2>Your roster <span class="count">${list.length}</span></h2></div></div>
    <div id="character-list">${list.length ? list.map(characterCard).join("") : `<div class="empty-state"><span>◈</span><b>No characters yet.</b><p>Create your first dossier above.</p></div>`}</div></section>`;
  let editingId = null;
  el("character-form").onsubmit = event => safe(async () => {
    event.preventDefault();
    const data = { owner:user.uid };
    for (const key of Object.keys(fields)) data[key] = el(`field-${key}`).value.trim();
    if (!data.name) throw new Error("Character name is required.");
    const button = el("save-character");
    setBusy(button, true, "Saving…");
    if (editingId) await DB.updateDoc(DB.doc(db, "characters", editingId), data);
    else await DB.addDoc(DB.collection(db, "characters"), data);
    await vaultPage();
  });
  el("cancel-edit").onclick = () => vaultPage();
  app.querySelectorAll("[data-edit]").forEach(button => button.onclick = () => {
    const c = list.find(item => item.id === button.dataset.edit);
    if (!c) return;
    editingId = c.id;
    for (const key of Object.keys(fields)) el(`field-${key}`).value = c[key] || "";
    el("form-title").textContent = "Edit character";
    el("save-character").textContent = "Update character";
    el("cancel-edit").hidden = false;
    window.scrollTo({top:0,behavior:"smooth"});
  });
  app.querySelectorAll("[data-delete]").forEach(button => button.onclick = () => safe(async () => {
    if (!confirm("Delete this character dossier? This cannot be undone.")) return;
    await DB.deleteDoc(DB.doc(db, "characters", button.dataset.delete));
    await vaultPage();
  }));
  app.querySelectorAll("[data-files]").forEach(button => button.onclick = () => openFiles(button.dataset.files));
}
function characterCard(c) {
  return `<article class="character-card"><div class="character-glyph">✧</div><div class="character-info"><h3>${escapeHTML(c.name)}</h3><small>${escapeHTML(c.universe || "Universe unknown")}</small><p>${escapeHTML((c.bio || "No biography added.").slice(0,130))}</p></div><div class="character-actions"><button class="mini-button" data-edit="${escapeHTML(c.id)}">Edit</button><button class="mini-button" data-files="${escapeHTML(c.id)}">Files</button><button class="mini-button danger" data-delete="${escapeHTML(c.id)}">Delete</button></div></article>`;
}
async function openFiles(characterId) {
  const character = cachedCharacters.find(c => c.id === characterId);
  if (!character) return;
  const snap = await DB.getDocs(DB.query(DB.collection(db,"characterFiles"), DB.where("owner","==",user.uid), DB.where("characterId","==",characterId)));
  const files = snap.docs.map(d => ({id:d.id,...d.data()}));
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";
  modal.innerHTML = `<section class="modal"><button class="modal-close" aria-label="Close">×</button><div class="eyebrow">SOURCE MATERIAL</div><h2>${escapeHTML(character.name)}</h2><p class="muted">Attach original story files to this character dossier. Files are stored privately in your Firebase Storage folder.</p>
    <label class="file-drop">＋ <b>Choose a source file</b><small>PDF, DOCX, TXT, HTML or image · maximum 15 MB</small><input id="source-file" type="file" accept=".pdf,.docx,.txt,.html,.htm,image/*"></label>
    <div id="upload-status" class="muted tiny"></div><h3>Attached files</h3><div class="file-list">${files.length ? files.map(f=>`<div class="file-row"><span>▤ ${escapeHTML(f.name)}</span><small>${Math.ceil((f.size||0)/1024)} KB</small></div>`).join("") : `<p class="muted">No source files attached yet.</p>`}</div>
  </section>`;
  document.body.append(modal);
  modal.querySelector(".modal-close").onclick = () => modal.remove();
  modal.onclick = e => { if (e.target === modal) modal.remove(); };
  modal.querySelector("#source-file").onchange = e => safe(async () => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) throw new Error("File exceeds the 15 MB limit.");
    const ext = file.name.split(".").pop().toLowerCase();
    if (!["pdf","docx","txt","html","htm","png","jpg","jpeg","webp"].includes(ext)) throw new Error("That file type is not supported.");
    const status = modal.querySelector("#upload-status");
    status.textContent = "Uploading source file…";
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(0,100);
    const mimeByExt = {pdf:"application/pdf",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",txt:"text/plain",html:"text/html",htm:"text/html",png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp"};
    const contentType = file.type || mimeByExt[ext];
    const path = `users/${user.uid}/characters/${characterId}/${Date.now()}-${safeName}`;
    const ref = Storage.ref(storage,path);
    await Storage.uploadBytes(ref,file,{contentType});
    await DB.addDoc(DB.collection(db,"characterFiles"), {
      owner:user.uid, characterId, name:file.name, path, size:file.size,
      contentType, createdAt:Date.now()
    });
    status.textContent = "Upload complete. Source file attached.";
    const row = document.createElement("div");
    row.className = "file-row";
    row.innerHTML = `<span>▤ ${escapeHTML(file.name)}</span><small>${Math.ceil(file.size/1024)} KB</small>`;
    modal.querySelector(".file-list").append(row);
    e.target.value = "";
  });
}
async function versusPage() {
  const chars = await getCharacters();
  app.innerHTML = `${shellHeader("THE AI MATCHUP ENGINE", "Versus Arena", "Two dossiers enter. Evidence decides what happens next.")}
    <section class="versus-layout">
      <div class="fighter-slot"><div class="slot-number">FIGHTER 01</div><div class="slot-art">◈</div><select id="fighter-a">${characterOptions(chars)}</select></div>
      <div class="versus-divider">VS</div>
      <div class="fighter-slot"><div class="slot-number">FIGHTER 02</div><div class="slot-art blue">✧</div><select id="fighter-b">${characterOptions(chars)}</select></div>
    </section>
    <section class="panel"><div class="eyebrow">BATTLE CONDITIONS</div><label>Arena / environment<input id="arena" maxlength="200" value="Neutral cosmic arena"></label>
      <p class="muted tiny">The judge weighs demonstrated feats, abilities, counters, weaknesses, strategy and the submitted source material. Unsupported claims do not count as proof.</p>
      <button id="start-battle" class="primary full-button" ${chars.length < 2 ? "disabled" : ""}>⚔ &nbsp; Start AI battle</button>
      ${chars.length < 2 ? `<p class="muted tiny">Add at least two characters to your vault before starting a matchup.</p>` : ""}
    </section><div id="battle-output"></div>`;
  el("start-battle").onclick = () => safe(async () => {
    const a = el("fighter-a").value, b = el("fighter-b").value;
    if (!a || !b || a === b) throw new Error("Choose two different characters.");
    const button = el("start-battle"); setBusy(button,true,"THE JUDGE IS ANALYSING…");
    el("battle-output").innerHTML = `<div class="loading-panel"><div class="spinner"></div><b>World Intelligence is assessing the evidence.</b><p>Comparing feats, abilities and limitations…</p></div>`;
    try { const result = await callBattle({a,b,arena:el("arena").value}); el("battle-output").innerHTML = renderResult(result); }
    finally { setBusy(button,false,"⚔  Start AI battle"); }
  });
}
async function livePage() {
  const chars = await getCharacters();
  app.innerHTML = `${shellHeader("MULTIPLAYER ARENA", "Live Battles", "Create a room or enter a room code to face another player.")}
    <section class="panel"><div class="eyebrow">HOST A MATCH</div><h2>Open a battle room</h2><p class="muted">A six-character room code will be generated for your opponent.</p><button id="create-room" class="primary full-button">Create live room ↗</button></section>
    <section class="panel"><div class="eyebrow">JOIN A MATCH</div><h2>Have a room code?</h2><input id="room-code" maxlength="6" placeholder="ENTER CODE" class="room-code-input"><button id="join-room" class="secondary full-button">Join room</button></section>`;
  el("create-room").onclick = () => safe(async () => {
    const code = Math.random().toString(36).slice(2,8).toUpperCase().padEnd(6,"X");
    await DB.setDoc(DB.doc(db,"rooms",code),{host:user.uid,guest:null,hostChar:null,guestChar:null,hostName:"",guestName:"",status:"waiting",createdAt:Date.now()});
    await roomPage(code);
  });
  el("join-room").onclick = () => safe(async () => {
    const code = el("room-code").value.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) throw new Error("Enter a valid six-character room code.");
    const ref = DB.doc(db,"rooms",code), snap = await DB.getDoc(ref);
    if (!snap.exists()) throw new Error("No room found with that code.");
    const data = snap.data();
    if (data.host !== user.uid && data.guest !== user.uid) {
      if (data.guest) throw new Error("This room is already full.");
      await DB.updateDoc(ref,{guest:user.uid});
    }
    await roomPage(code);
  });
}
async function roomPage(code) {
  unsubscribeRoom?.(); unsubscribeRoom = null;
  const chars = await getCharacters();
  const ref = DB.doc(db,"rooms",code);
  app.innerHTML = `${shellHeader("LIVE MATCH ROOM", `Room ${escapeHTML(code)}`, "Share this code with the other player. Both players must choose a character.")}
    <section class="panel room-panel"><div class="room-code-large">${escapeHTML(code)}</div><button id="copy-code" class="mini-button">Copy room code</button><div id="room-state" class="room-state"><div class="spinner"></div> Connecting to room…</div></section>
    <button id="leave-room" class="secondary full-button">← Back to Live Battles</button>`;
  el("copy-code").onclick = async () => { try { await navigator.clipboard.writeText(code); el("copy-code").textContent = "Copied"; } catch { alert(`Room code: ${code}`); } };
  el("leave-room").onclick = () => { unsubscribeRoom?.(); unsubscribeRoom=null; location.hash="#live"; };
  unsubscribeRoom = DB.onSnapshot(ref, snapshot => {
    if (!snapshot.exists()) { el("room-state").innerHTML = `<p>This room no longer exists.</p>`; return; }
    const data = snapshot.data(), isHost = data.host === user.uid, isGuest = data.guest === user.uid;
    const myField = isHost ? "hostChar" : "guestChar";
    const myNameField = isHost ? "hostName" : "guestName";
    const host = chars.find(c=>c.id===data.hostChar), guest = chars.find(c=>c.id===data.guestChar);
    el("room-state").innerHTML = `
      <div class="player-slots"><div class="player-box"><span class="eyebrow">HOST</span><b>${escapeHTML(data.hostName || "Choosing fighter…")}</b><small>${host ? escapeHTML(host.name) : "No character selected"}</small></div>
      <div class="player-box"><span class="eyebrow">GUEST</span><b>${escapeHTML(data.guestName || (data.guest ? "Choosing fighter…" : "Waiting for player…"))}</b><small>${guest ? escapeHTML(guest.name) : "No character selected"}</small></div></div>
      ${data.status === "done" ? renderResult(data.result || {}) : data.status === "judging" ? `<div class="loading-panel"><div class="spinner"></div><b>The AI judge is deciding the outcome…</b></div>` :
      `<label>Your fighter<select id="room-character">${characterOptions(chars,data[myField] || "")}</select></label>
      <p class="muted tiny">${data.guest ? "Both players are connected." : "Waiting for your opponent to join."}</p>
      ${isHost ? `<button id="begin-live" class="primary full-button" ${data.hostChar && data.guestChar ? "" : "disabled"}>Start shared battle</button>` : `<p class="muted tiny">The host starts the battle once both fighters are ready.</p>`}`}`;
    const select = el("room-character");
    if (select) select.onchange = () => safe(async () => {
      const selected = chars.find(c=>c.id===select.value);
      await DB.updateDoc(ref,{[myField]:selected ? selected.id : null,[myNameField]:selected ? selected.name : ""});
    });
    const start = el("begin-live");
    if (start) start.onclick = () => safe(async () => {
      setBusy(start,true,"Starting shared battle…");
      const result = await callBattle({room:code});
      el("room-state").innerHTML = renderResult(result);
    });
  }, error => { console.error(error); if(el("room-state")) el("room-state").textContent = error.message; });
}
async function profilePage() {
  const snap = await DB.getDocs(DB.query(DB.collection(db,"battles"),DB.where("players","array-contains",user.uid),DB.limit(50)));
  const records = snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.at||0)-(a.at||0));
  const wins = records.filter(r=>r.winner && r.winner !== "Draw" && r.winner !== "Inconclusive").length;
  app.innerHTML = `${shellHeader("FIGHTER PROFILE", "Your records", "Your battles, verdicts and account controls.")}
    <section class="profile-card"><div class="profile-avatar">${escapeHTML((user.email||"F").slice(0,1).toUpperCase())}</div><div><div class="eyebrow">SIGNED IN AS</div><h2>${escapeHTML(user.email || "Battle World user")}</h2><small>Account created ${user.metadata.creationTime ? new Date(user.metadata.creationTime).toLocaleDateString() : "recently"}</small></div></section>
    <section class="stats-grid"><div class="stat-card"><b>${records.length}</b><span>Battles</span></div><div class="stat-card"><b>${wins}</b><span>Decisive verdicts</span></div><div class="stat-card"><b>${cachedCharacters.length || (await getCharacters()).length}</b><span>Characters</span></div></section>
    <section class="section-block"><div class="section-title"><div><div class="eyebrow">ARCHIVE</div><h2>Battle history</h2></div></div>
    ${records.length ? records.map(r=>`<article class="history-row"><div><b>${escapeHTML(r.winner || "Verdict pending")}</b><small>${escapeHTML(r.reason || "Battle recorded")}</small></div><span>${r.at ? new Date(r.at).toLocaleDateString() : "—"}</span></article>`).join("") : `<div class="empty-state"><span>✧</span><b>No completed battles yet.</b><p>Your battle archive will grow here.</p></div>`}</section>
    <section class="panel"><div class="eyebrow">ACCOUNT</div><h2>Session controls</h2><button id="sign-out" class="secondary full-button">Sign out</button></section>`;
  el("sign-out").onclick = () => safe(()=>Auth.signOut(auth));
}
async function rankingsPage() {
  const snap = await DB.getDocs(DB.query(DB.collection(db,"battles"),DB.where("players","array-contains",user.uid),DB.limit(100)));
  const records = snap.docs.map(d=>d.data()).sort((a,b)=>(b.at||0)-(a.at||0));
  const decisive = records.filter(r=>r.winner && !["Draw","Inconclusive"].includes(r.winner));
  const wins = decisive.length;
  const total = records.length;
  const rate = total ? (wins/total*100).toFixed(1) : "0.0";
  app.innerHTML = `${shellHeader("TOP PLAYERS · LEGENDARY FIGHTERS", "Rankings & Leaderboards", "Track your own battle record. Community rankings will appear when public ranking data is available.")}
    <div class="ranking-tabs"><span class="selected">♛ My Ranking</span><span>⚔ Character Rankings</span><span>◉ Universe Rankings</span><span>◷ Battle History</span></div>
    <section class="ranking-layout"><div class="panel ranking-table"><div class="panel-heading"><div><div class="eyebrow">YOUR ARENA RECORD</div><h2>Player statistics</h2></div><span class="panel-mark">♛</span></div>
      <div class="ranking-row"><b>01</b><span class="rank-avatar">${escapeHTML((user.email||"F").slice(0,1).toUpperCase())}</span><strong>${escapeHTML((user.email||"Fighter").split("@")[0])}<small>Your account</small></strong><b>${wins}</b><b>${rate}%</b></div>
      <p class="muted tiny">A public global rank is not assigned yet. It would be misleading to invent positions or other players' statistics.</p></div>
      <aside class="panel your-rank"><div class="eyebrow">YOUR CURRENT RECORD</div><div class="rank-emblem">S</div><h2>${wins} wins</h2><p>${total} battles recorded</p><strong>${rate}%</strong><small>Decisive verdict rate</small></aside></section>
    <section class="stats-grid"><div class="stat-card"><b>${total}</b><span>Total battles</span></div><div class="stat-card"><b>${wins}</b><span>Wins</span></div><div class="stat-card"><b>${Math.max(0,total-wins)}</b><span>Draws / losses / inconclusive</span></div></section>`;
}
function settingsPage() {
  const prefs = JSON.parse(localStorage.getItem("bw-prefs") || "{}");
  app.innerHTML = `${shellHeader("CONTROL YOUR ACCOUNT · PERSONALIZE YOUR EXPERIENCE", "Settings & Account Management", "Manage your Battle World experience and account preferences.")}
    <div class="settings-grid"><section class="panel"><div class="panel-heading"><h2>Account Settings</h2><span>♙</span></div><div class="settings-account"><div class="profile-avatar">${escapeHTML((user.email||"F").slice(0,1).toUpperCase())}</div><div><b>${escapeHTML((user.email||"Fighter").split("@")[0])}</b><small>${escapeHTML(user.email||"")}</small></div></div><button id="settings-profile" class="secondary full-button">Edit profile details</button></section>
    <section class="panel"><div class="panel-heading"><h2>Preferences</h2><span>☷</span></div>
      <label class="setting-line">App theme<select id="pref-theme"><option value="dark">Dark</option><option value="light">Light (coming soon)</option><option value="auto">Auto (coming soon)</option></select></label>
      <label class="setting-line">Battle animations <input id="pref-animation" type="checkbox" ${prefs.animation===false?"":"checked"}></label>
      <label class="setting-line">Sound effects <input id="pref-sound" type="checkbox" ${prefs.sound?"checked":""}></label>
      <label class="setting-line">Battle alerts <input id="pref-alerts" type="checkbox" ${prefs.alerts===false?"":"checked"}></label>
      <p class="tiny muted">These preferences are saved on this device. Push notification delivery is managed separately by the notification service.</p></section>
    <section class="panel"><div class="panel-heading"><h2>Security</h2><span>♙</span></div><button id="change-password" class="secondary full-button">Send password reset email</button><button id="sign-out-settings" class="secondary full-button">Sign out</button></section>
    <section class="panel"><div class="panel-heading"><h2>Privacy & Data</h2><span>◈</span></div><p class="muted">Your character dossiers and battle records are stored under your signed-in account and protected by Firebase rules.</p><button id="refresh-app" class="secondary full-button">Refresh application</button></section></div>
    <p class="tiny muted settings-about">BATTLE WORLD by StoryLoft · Where Universes Collide · Version 1.1</p>`;
  el("pref-theme").value = "dark";
  ["animation","sound","alerts"].forEach(key=>el(`pref-${key}`).onchange=()=>{const next=JSON.parse(localStorage.getItem("bw-prefs")||"{}");next[key]=el(`pref-${key}`).checked;localStorage.setItem("bw-prefs",JSON.stringify(next));});
  el("change-password").onclick=()=>safe(async()=>{await Auth.sendPasswordResetEmail(auth,user.email);alert("Password reset email sent.");});
  el("sign-out-settings").onclick=()=>safe(()=>Auth.signOut(auth));
  el("refresh-app").onclick=()=>location.reload();
  el("settings-profile").onclick=()=>alert("Profile editing will be available once profile fields are added to the account schema.");
}
const routes = {home:homePage,vault:vaultPage,versus:versusPage,live:livePage,rankings:rankingsPage,profile:profilePage,settings:settingsPage};
async function route() {
  if (!user) return;
  unsubscribeRoom?.(); unsubscribeRoom=null;
  currentRoute = location.hash.slice(1);
  if (!routes[currentRoute]) currentRoute = "home";
  renderNav();
  try { await routes[currentRoute](); }
  catch (error) { console.error(error); app.innerHTML = `<div class="empty-state"><b>We hit a loading issue.</b><p>${escapeHTML(error.message)}</p><button class="secondary" onclick="location.reload()">Reload</button></div>`; }
}
window.addEventListener("hashchange",route);
Auth.onAuthStateChanged(auth, nextUser => {
  user = nextUser;
  if (user) { if (!location.hash) location.hash="#home"; route(); }
  else { unsubscribeRoom?.(); unsubscribeRoom=null; loginView(); }
});
if ("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(console.warn));
