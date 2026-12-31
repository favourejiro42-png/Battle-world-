import { arenaClash } from "./arena.js";
import { optionsHtml, readOptions } from "./match-options.js";
import { liveRoyale } from "./live-royale.js";
import { createRoyale } from "./royale.js";
import { cameoCard, miniCard, classify } from "./card.js";
import { auth, db } from "./firebase.js";
import {
  onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signInWithPopup, GoogleAuthProvider, signOut, updateProfile
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  collection, addDoc, getDocs, query, where, orderBy, limit, serverTimestamp,
  getCountFromServer, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const $ = (s, r = document) => r.querySelector(s);
const page = $("#page");
let currentUser = null;
let activePage = "home";
let navStack = ["home"];

let characters = [];
let aiHistory = [];
let myRanking = null;
let myPhoto = null;
let lastAnalysis = null;
let extractionDraft = null;
let vaultTab = "all";

// Live battle state
let currentRoomId = null;
let currentBattleId = null;
let roomData = null;
let battleData = null;
let roomUnsub = null;
let battleUnsub = null;
let chatUnsub = null;
let lobbyUnsub = null;
let requestUnsub = null;
let hostWatchUnsub = null;
let battleClock = null;
let finalizeCalled = false;
let finalizeResult = null;

// Rankings state
let rankRows = [];
let rankHasMore = false;
let rankTab = "global";

const MAIN_PAGES = new Set(["home", "versus", "live", "vault", "rankings", "profile"]);

/* ---------------- helpers ---------------- */

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 3200);
}

function go(name, replace = false) {
  activePage = name;
  if (MAIN_PAGES.has(name)) {
    if (!replace) navStack.push(name);
    navStack = navStack.slice(-8);
  }
  if (name !== "room") leaveRoomSubscriptions();
  if (name !== "live" && lobbyUnsub) { lobbyUnsub(); lobbyUnsub = null; }
  document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.nav === name));
  $("#back-btn").style.visibility = MAIN_PAGES.has(name) ? "hidden" : "visible";
  $("#back-btn").style.display = name === "home" ? "none" : "";
  $("#head-logo").style.display = name === "home" ? "block" : "none";
  render();
}

$("#back-btn").addEventListener("click", () => {
  if (navStack.length > 1) navStack.pop();
  const target = navStack[navStack.length - 1] || "home";
  go(target, true);
});
document.querySelectorAll(".nav-btn").forEach(b => b.addEventListener("click", () => go(b.dataset.nav)));
$("#head-vault").addEventListener("click", () => go("vault"));
$("#head-settings").addEventListener("click", openSettingsSheet);

function modal(html) {
  $("#modal").innerHTML = html;
  $("#modal-layer").classList.remove("hidden");
}
function closeModal() { $("#modal-layer").classList.add("hidden"); }
$("#modal-layer").addEventListener("click", e => { if (e.target.id === "modal-layer") closeModal(); });

function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function avatarHtml(c = {}, blue = false) {
  const initial = escapeHtml((c.name || "?")[0] || "?");
  const inner = c.imageUrl ? `<img src="${c.imageUrl}" alt="">` : initial;
  return `<div class="avatar ${blue ? "blue" : ""}">${inner}</div>`;
}

async function api(path, body = {}) {
  if (navigator.onLine === false) throw new Error("You’re offline. Connect to the internet and try again.");
  if (!currentUser) throw new Error("You must be signed in.");
  const token = await currentUser.getIdToken();
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
  return data;
}
async function apiGet(path) {
  if (!currentUser) throw new Error("You must be signed in.");
  const token = await currentUser.getIdToken();
  const res = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
  return data;
}

/* ---------------- authentication ---------------- */

function welcomeView() {
  return `<div class="hero" style="min-height:220px"><div class="hero-bg"></div>
    <p class="eyebrow">AN OFFICIAL STORYLOFT PRODUCT</p>
    <h1>Welcome to <span>Battle World</span></h1>
    <p class="sub">Sign in or create an account to join the ultimate fictional battle arena.</p></div>
  <div class="auth-stack">
    <button class="auth-btn primary" id="auth-email-btn"><span>✉️</span> Continue with Email <span class="arrow">→</span></button>
    <button class="auth-btn" id="auth-google-btn"><span>🟢</span> Continue with Google <span class="arrow">→</span></button>
    <button class="auth-btn" id="auth-phone-btn"><span>📱</span> Continue with Phone <span class="arrow">→</span></button>
  </div>
  <div class="auth-divider">OR</div>
  <button class="auth-btn primary block" id="auth-create-btn"><span>👤</span> Create New Account <span class="arrow">→</span></button>
  <p class="auth-alt">Already have an account? <b id="auth-signin-link">Sign In</b></p>`;
}

function bindWelcome() {
  $("#auth-email-btn")?.addEventListener("click", () => authSheet("login"));
  $("#auth-signin-link")?.addEventListener("click", () => authSheet("login"));
  $("#auth-create-btn")?.addEventListener("click", () => authSheet("signup"));
  $("#auth-google-btn")?.addEventListener("click", async () => {
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (e) { toast("Google sign-in unavailable. Enable Google provider in Firebase or use email."); }
  });
  $("#auth-phone-btn")?.addEventListener("click", () =>
    toast("Phone sign-in must be enabled in Firebase Authentication before this button can be used."));
}

function authSheet(mode) {
  modal(`<div class="sheet-head"><div><p class="eyebrow">BATTLE WORLD</p><h2>${mode === "login" ? "Sign In" : "Create Account"}</h2></div><button class="icon-btn" id="close-auth">✕</button></div>
  <form id="auth-form">
    <div class="form-field" id="name-field" style="display:${mode === "signup" ? "block" : "none"}"><label>DISPLAY NAME</label><input id="auth-name" placeholder="Your arena name"></div>
    <div class="form-field"><label>EMAIL</label><input type="email" id="auth-email" placeholder="you@example.com" required></div>
    <div class="form-field"><label>PASSWORD</label><input type="password" id="auth-password" placeholder="At least 6 characters" minlength="6" required></div>
    <button class="btn primary block" type="submit" id="auth-submit">${mode === "login" ? "SIGN IN" : "CREATE MY ACCOUNT"}</button>
    <p class="muted" style="margin-top:12px">Your account keeps characters, verified ratings and battle history in sync.</p>
  </form>`);
  $("#close-auth").onclick = closeModal;
  $("#auth-form").onsubmit = async e => {
    e.preventDefault();
    const email = $("#auth-email").value.trim(), pass = $("#auth-password").value;
    const btn = $("#auth-submit");
    btn.disabled = true; btn.textContent = "CONTACTING THE MULTIVERSE…";
    try {
      if (mode === "signup") {
        const cred = await createUserWithEmailAndPassword(auth, email, pass);
        const name = $("#auth-name").value.trim() || email.split("@")[0];
        await updateProfile(cred.user, { displayName: name });
        await setDoc(doc(db, "users", cred.user.uid), { displayName: name, email, createdAt: serverTimestamp() }, { merge: true });
      } else {
        await signInWithEmailAndPassword(auth, email, pass);
      }
      closeModal(); toast("Welcome to the arena.");
    } catch (err) { toast(err.message || "Authentication failed."); }
    finally { btn.disabled = false; btn.textContent = mode === "login" ? "SIGN IN" : "CREATE MY ACCOUNT"; }
  };
}

function showApp() {
  $("#splash").classList.add("hidden");
  $("#app").classList.remove("hidden", "signed-out");
  go("home");
  restoreRoom();
}

/* ---------------- data loading ---------------- */

async function loadCharacters() {
  if (!currentUser) return;
  try {
    const snap = await getDocs(query(collection(db, "characters"), where("ownerId", "==", currentUser.uid), limit(100)));
    characters = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (e) { console.warn("Character load:", e); }
}
async function loadAiHistory() {
  if (!currentUser) return;
  try {
    const history = await getDocs(query(collection(db, "aiBattles"), where("ownerId", "==", currentUser.uid), limit(30)));
    aiHistory = history.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  } catch (e) { aiHistory = []; }
}
async function loadMyPhoto() {
  myPhoto = null;
  try { myPhoto = (await getDoc(doc(db, "users", currentUser.uid))).data()?.photo || null; }
  catch (e) { console.warn("Photo load:", e); }
}
async function loadMyRanking() {
  if (!currentUser) return;
  try {
    const snap = await getDoc(doc(db, "rankings", currentUser.uid));
    myRanking = snap.exists() ? snap.data() : null;
  } catch (e) { myRanking = null; }
}

/* ---------------- page rendering ---------------- */

const royale = createRoyale({
  roster: () => characters, api: (p, b) => api(p, b), esc: v => escapeHtml(v), avatar: c => avatarHtml(c), toast: m => toast(m), tidy: t => tidy(t),
  refresh: () => { if (activePage === "royale") render(); }, userId: () => currentUser?.uid
});
const royaleBanner = `<button type="button" class="ry-banner" data-go="royale"><b>👑 BATTLE ROYALE</b><span>5 vs 5. Last team standing.</span></button>`;
function render() {
  const views = {
    home: () => royaleBanner + homeView(), versus: () => royaleBanner + versusView(), royale: () => royale.view(), vault: vaultView, create: createView, extract: extractView,
    analysis: analysisView, simulation: simulationView, live: liveView, room: roomShellView,
    rankings: rankingsView, profile: profileView, settings: settingsView
  };
  page.innerHTML = (views[activePage] || homeView)();
  bindPage();
}

function pageTitle(kicker, title, sub) {
  return `<div style="margin:4px 2px 14px"><p class="eyebrow">${kicker}</p><h1 style="font:900 clamp(22px,6vw,30px) Orbitron;margin:0">${title}</h1><p class="muted" style="margin-top:6px">${sub}</p></div>`;
}

function homeView() {
  const name = escapeHtml((currentUser?.displayName || "FIGHTER").toUpperCase());
  return `<div class="hero"><div class="hero-bg"></div>
    <p class="eyebrow">THE MULTIVERSE AWAITS</p>
    <h1>WHO <span>WINS?</span></h1>
    <p class="sub">Bring your characters. Set the conditions. Let AI decide from the evidence.</p>
    <div class="hero-cta"><button class="btn gold" data-go="versus">⚔ BEGIN BATTLE</button><button class="btn ghost" data-go="live">◎ LIVE BATTLE</button></div></div>
  <div class="section-head"><h2>Command Deck</h2><span class="muted">${name}</span></div>
  <div class="feature-grid">
    <button class="feature-card violet" data-go="versus"><span class="f-ico">⚔</span><b>AI VERSUS</b><p>Battle any two characters with evidence-led analysis.</p></button>
    <button class="feature-card blue" data-go="live"><span class="f-ico">◎</span><b>LIVE BATTLE</b><p>Challenge another player in a synchronized room.</p></button>
    <button class="feature-card goldc" data-go="rankings"><span class="f-ico">🏆</span><b>RANKINGS</b><p>Verified Elo leaderboard from finalized battles.</p></button>
    <button class="feature-card violet" data-go="vault"><span class="f-ico">◈</span><b>CHARACTER VAULT</b><p>Manage your multiverse roster.</p></button>
  </div>
  <div class="section-head"><h2>Featured Analyses</h2><span class="link" data-go="versus">VIEW ALL →</span></div>
  <div class="card">${aiHistory.length ? aiHistory.slice(0, 3).map(x => `<div class="activity-item"><div class="dot"></div><p><b>${escapeHtml(x.characterAName || "Fighter A")}</b> vs <b>${escapeHtml(x.characterBName || "Fighter B")}</b><br><small class="muted">${escapeHtml(x.verdict || "Analysis complete")}</small></p></div>`).join("") : `<p class="muted">No analyses yet. Run your first AI versus matchup from the Versus tab.</p>`}</div>
  <div class="section-head"><h2>Quick Actions</h2></div>
  <div class="quick-grid">
    <button class="quick" data-go="create"><span class="q-ico">＋</span><span>Create</span></button>
    <button class="quick" data-go="extract"><span class="q-ico">⇧</span><span>Upload</span></button>
    <button class="quick" data-go="vault"><span class="q-ico">◈</span><span>Explore</span></button>
    <button class="quick" data-go="rankings"><span class="q-ico">📊</span><span>Stats</span></button>
    <button class="quick" id="quick-settings"><span class="q-ico">⚙</span><span>Settings</span></button>
  </div>`;
}

function versusView() {
  const opts = characters.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");
  return `${pageTitle("THE CLASH BEGINS", "VERSUS ARENA", "Pick two fighters and let the AI judge the evidence.")}
  <div class="fighter-row">
    <div class="fighter-card">${avatarHtml({ name: "A" })}<h4>CHALLENGER A</h4><select id="fighter-a" style="margin-top:8px"><option value="">Select character</option>${opts}</select></div>
    <div class="vs-mid">VS</div>
    <div class="fighter-card blue">${avatarHtml({ name: "B" }, true)}<h4>CHALLENGER B</h4><select id="fighter-b" style="margin-top:8px"><option value="">Select character</option>${opts}</select></div>
  </div>
  <div class="card">
    <p class="eyebrow">⚙ BATTLE SETTINGS</p>
    <div class="setting-row"><span class="s-ico">⚖️</span><div class="s-label"><small>Judging Mode</small><select id="knowledge"><option>Standard knowledge</option><option>Full knowledge</option><option>No prior knowledge</option></select></div></div>
    <div class="setting-row"><span class="s-ico">🏟️</span><div class="s-label"><small>Arena</small><select id="environment"><option>Volcano</option><option>Frozen citadel</option><option>Celestial ruins</option><option>Void realm</option><option>Neon city</option></select></div></div>
    <div class="setting-row"><span class="s-ico">⚡</span><div class="s-label"><small>Preparation</small><select id="prep"><option>No preparation</option><option>One day</option><option>One week</option></select></div></div>
    <div class="setting-row"><span class="s-ico">👑</span><div class="s-label"><small>Special Conditions</small><select><option>None</option></select></div></div>
  </div>
  <div class="card glow-purple">
    <p class="eyebrow">🧠 AI ANALYSIS</p>
    <ul class="check-list" id="analysis-checks"><li>Select two characters to begin</li></ul>
    <div class="estimate" style="margin-top:10px"><span class="muted">Estimated Result</span><b id="estimate-chip">—</b></div>
  </div>
  <div class="card" id="vs-opts">${optionsHtml({}, ["distance", "mindset", "winBy", "powers"])}</div>
  <button class="btn gold block" id="run-battle">⚔ START BATTLE</button>`;
}

function vaultView() {
  const universes = [...new Set(characters.map(c => c.universe).filter(Boolean))];
  return `${pageTitle("YOUR COLLECTION", "CHARACTER VAULT", "Your characters. Your universes.")}
  <div class="cta-duo">
    <button class="cta-card" data-go="extract"><span style="font-size:20px">⇧</span><b>Upload Character File</b><p>Import from a story document.</p></button>
    <button class="cta-card" data-go="create"><span style="font-size:20px">＋</span><b>Create Manually</b><p>Build a new character.</p></button>
  </div>
  <div class="tab-row">
    <button class="tab ${vaultTab === "all" ? "active" : ""}" data-vault-tab="all">My Characters</button>
    <button class="tab ${vaultTab === "universes" ? "active" : ""}" data-vault-tab="universes">Universe Collections</button>
    <button class="tab ${vaultTab === "private" ? "active" : ""}" data-vault-tab="private">Private</button>
    <button class="tab ${vaultTab === "recent" ? "active" : ""}" data-vault-tab="recent">Recent</button>
  </div>
  <div class="code-row" style="margin-bottom:12px">
    <input id="character-search" placeholder="Search characters...">
    <select id="universe-filter" style="max-width:150px"><option value="">All Universes</option>${universes.map(u => `<option>${escapeHtml(u)}</option>`).join("")}</select>
  </div>
  <div class="vault-grid" id="vault-grid">${characters.length ? characters.map(vaultCard).join("") : `<div class="empty-state" style="grid-column:1/-1"><div class="big">◈</div><h3>Vault is empty</h3><p>Create a character or extract one from a story file.</p></div>`}</div>`;
}

function vaultCard(c) {
  return `<div class="vcard">${miniCard(c, c.id, escapeHtml)}<div class="v-body"><h4>${escapeHtml(c.name || "Unnamed")}</h4><div class="univ">${escapeHtml(c.universe || "Unknown universe")} · ${classify(c)}</div>
  <div class="v-actions"><button class="btn ghost small" data-character="${c.id}">VIEW</button><button class="btn primary small" data-manage="${c.id}">MANAGE</button></div></div></div>`;
}

function createView() {
  return `${pageTitle("FORGE A LEGEND", "CHARACTER CREATION", "Define. Design. Dominate.")}
  <form class="card" id="character-form">
    <div class="upload-zone" id="image-zone" style="margin-bottom:14px">
      <div class="u-ico">🖼️</div>
      <b>Tap to choose an image</b>
      <p class="muted">JPG, PNG or WEBP · or use the default avatar</p>
      <input type="file" id="character-image" accept="image/*" class="hidden">
      <div id="image-preview" style="display:none;margin-top:10px"><img id="image-preview-img" style="width:72px;height:72px;border-radius:50%;object-fit:cover;margin:0 auto" alt=""></div>
      <button type="button" class="btn ghost small" id="default-avatar" style="margin-top:10px">USE DEFAULT AVATAR</button>
    </div>
    <div class="row-2"><div class="form-field"><label>CHARACTER NAME *</label><input name="name" required placeholder="e.g. Shadow Monarch"></div>
    <div class="form-field"><label>UNIVERSE *</label><input name="universe" placeholder="e.g. One Punch Man"></div></div>
    <div class="row-2"><div class="form-field"><label>CHARACTER TYPE</label><select name="role"><option value="">Select type</option><option>Hero</option><option>Villain</option><option>Anti-hero</option><option>Cosmic entity</option></select></div>
    <div class="form-field"><label>RARITY</label><select name="rarity"><option>Mortal</option><option>Heroic</option><option>Elite</option><option>God-tier</option></select></div></div>
    <div class="form-field"><label>ABILITIES & POWERS</label><textarea name="abilities" rows="2" placeholder="Separate abilities with commas, e.g. Super strength, teleportation..."></textarea></div>
    <div class="form-field"><label>DEMONSTRATED FEATS & SKILLS</label><textarea name="feats" rows="2" placeholder="What has the character actually done in the story?"></textarea></div>
    <div class="form-field"><label>WEAKNESSES</label><textarea name="weaknesses" rows="2" placeholder="Known weaknesses, costs and limits..."></textarea></div>
    <div class="form-field"><label>CHARACTER STORY</label><textarea name="description" rows="3" placeholder="Origin, personality, goals and journey..."></textarea></div>
    <div class="form-field"><label>SOURCE / REFERENCE</label><input name="source" placeholder="Book, episode, chapter or URL"></div>
    <button class="btn gold block" type="submit">⚔ CREATE CHARACTER</button>
  </form>`;
}

function extractView() {
  return `${pageTitle("WORLD INTELLIGENCE", "FILE UPLOAD & AI EXTRACTION", "Upload a story file, review the draft, save verified characters.")}
  <div class="stepper">
    <div class="step active"><div class="num">1</div><small>Upload File</small></div>
    <div class="step"><div class="num">2</div><small>AI Analysis</small></div>
    <div class="step"><div class="num">3</div><small>Review & Edit</small></div>
    <div class="step"><div class="num">4</div><small>Save Character</small></div>
  </div>
  <div class="card">
    <div class="upload-zone" id="upload-zone"><div class="u-ico">☁️</div><b>Tap to upload a story file</b><p class="muted">or choose from your files</p>
      <input type="file" id="story-file" accept=".pdf,.docx,.txt,.html,.htm,text/plain,text/html,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" class="hidden">
      <div class="fmt-row"><span class="fmt html">HTML</span><span class="fmt pdf">PDF</span><span class="fmt docx">DOCX</span><span class="fmt txt">TXT</span></div>
    </div>
    <div class="toggle-row"><input type="checkbox" id="opt-universe" checked> Auto-detect universe</div>
    <div class="toggle-row"><input type="checkbox" id="opt-enhance" checked> Enhance details with AI</div>
    <div class="upload-progress hidden" id="extract-progress" style="margin-top:12px"><div class="progress-track"><i id="extract-bar"></i></div><small class="status-line" id="extract-status">Preparing…</small></div>
    <button class="btn gold block" id="extract-file" style="margin-top:12px">⚡ EXTRACT CHARACTER INFO</button>
  </div>
  <div class="card">
    <p class="eyebrow">✨ AI EXTRACTION PREVIEW</p>
    <div id="extract-preview">
      <div class="preview-row"><span>Character Name</span><span>(auto-detected after upload)</span></div>
      <div class="preview-row"><span>Universe</span><span>(auto-detected)</span></div>
      <div class="preview-row"><span>Abilities</span><span>(auto-extracted)</span></div>
      <div class="preview-row"><span>Feats</span><span>(auto-extracted)</span></div>
      <div class="preview-row"><span>Weaknesses</span><span>(auto-extracted)</span></div>
      <div class="preview-row"><span>Story Summary</span><span>(auto-generated)</span></div>
    </div>
  </div>
  <div id="extract-result"></div>`;
}

function analysisView() {
  return `${pageTitle("WORLD INTELLIGENCE", "AI CHARACTER ANALYSIS", "True power, limits and combat potential — from supplied evidence only.")}
  <div class="card"><div class="form-field"><label>SELECT CHARACTER</label><select id="analysis-character"><option value="">Choose from your vault</option>${characters.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("")}</select></div>
  <button class="btn primary block" id="analyze-character">RUN DEEP ANALYSIS</button></div>
  <div id="analysis-output">${lastAnalysis ? analysisResultHtml(lastAnalysis) : `<div class="empty-state"><div class="big">◉</div><h3>Evidence before estimates</h3><p>Select a character to review strengths, limitations and unknowns.</p></div>`}</div>`;
}

function analysisResultHtml(r) {
  const bars = [
    ["Power Level", Math.min(98, 40 + (r.strengths?.length || 0) * 9), r.verdict || "ASSESSMENT"],
    ["Combat Data", Math.min(99, 55 + (r.confirmedFacts?.length || 0) * 8), ""],
    ["Insights", Math.min(97, 50 + (r.interpretations?.length || 0) * 9), ""],
    ["Versatility", Math.min(98, 45 + (r.unsupportedClaims?.length || 0) * 4), ""]
  ];
  const abilities = r.strengths?.length ? r.strengths : [];
  const limits = r.weaknesses?.length ? r.weaknesses : (r.unknowns || []);
  return `<div class="card glow-blue">
    <div class="bar-row">${bars.map(([label, w, note]) => `<div class="bar-row"><div class="bar-top"><span>${label}</span><b>${w}% ${note}</b></div><div class="bar-track"><i style="width:${w}%"></i></div></div>`).join("")}</div>
  </div>
  <div class="card"><p class="eyebrow">★ KEY ABILITIES</p>${abilities.length ? abilities.map(a => `<div class="activity-item"><div class="dot"></div><p>${escapeHtml(a)}</p></div>`).join("") : '<p class="muted">No confirmed abilities supplied in the dossier.</p>'}</div>
  <div class="card"><p class="eyebrow">⚠️ LIMITATIONS & UNKNOWNS</p>${limits.length ? limits.map(a => `<div class="activity-item"><div class="dot" style="background:var(--red)"></div><p>${escapeHtml(a)}</p></div>`).join("") : '<p class="muted">No limitations documented. Unknown does not mean none.</p>'}</div>
  <div class="verdict-panel"><p class="eyebrow">🏆 FINAL VERDICT</p><h2>${escapeHtml(r.verdict || "EVIDENCE ASSESSMENT")}</h2><pre>${escapeHtml(tidy(r.report || r.verdict))}</pre></div>`;
}

function simulationView() {
  const result = lastAnalysis;
  let body = `<div class="empty-state"><div class="big">✦</div><h3>No battle run yet</h3><p>Configure a matchup in the Versus tab and run the analysis.</p><button class="btn primary" data-go="versus" style="margin-top:12px">CONFIGURE MATCHUP</button></div>`;
  if (result) {
    const lines = tidy(result.report).split("\n").map(s => s.trim()).filter(s => s.length > 14).slice(0, 8);
    const log = lines.map((l, i) => `<div class="activity-item"><div class="dot"></div><p><small class="muted">00:${String(i * 7).padStart(2, "0")}</small> ${escapeHtml(l)}</p></div>`).join("");
    body = `<div class="card"><p class="eyebrow">⚔ LIVE BATTLE LOG</p><div class="timeline">${log || "<p class='muted'>Narrative report available below.</p>"}</div></div>
    <div class="verdict-panel"><p class="eyebrow">🏆 FINAL VERDICT</p><h2>${escapeHtml(result.verdict || "INCONCLUSIVE")}</h2><pre>${escapeHtml(tidy(result.report))}</pre></div>
    <div class="battle-actions" style="display:flex;gap:10px;margin-top:12px">
      <button class="btn ghost block" id="replay-battle">▶ REPLAY</button>
      <button class="btn primary block" id="share-result">⤴ SHARE RESULT</button>
    </div>`;
  }
  return `${pageTitle("THE ARENA ENGINE", "BATTLE SIMULATION", "Witness the evidence-based clash.")}<div id="simulation-output">${body}</div>`;
}

function liveView() {
  return `${pageTitle("MULTIPLAYER ARENA", "LIVE BATTLES", "Battle in real time with players worldwide.")}
  <div class="tab-row">
    <button class="tab active">Live Lobby</button>
    <button class="tab" data-goto="profile">My Battles</button>
    <button class="tab" data-goto="rankings">Leaderboard</button>
    <button class="tab" id="tab-friends">Friends</button>
  </div>
  <button class="btn gold block" id="create-room">⚡ CREATE LIVE BATTLE</button>
  <div class="card" style="margin-top:14px"><div class="form-field"><label>ROOM NAME (OPTIONAL)</label><input id="room-name" placeholder="Leave empty for a unique name"></div></div>
  <div class="section-head"><h2>Active Live Battles</h2><span class="link" id="refresh-rooms">REFRESH ↻</span></div>
  <div id="room-list"><p class="status-line">Loading rooms…</p></div>
  <div class="card"><p class="eyebrow">📡 JOIN WITH BATTLE CODE</p><div class="code-row"><input id="join-code" placeholder="e.g. BW-4K7Q"><button class="btn primary" id="join-room">JOIN</button></div><p class="muted" style="margin-top:8px">Enter the private code shared by the host.</p></div>`;
}

function roomShellView() {
  return `${pageTitle("MULTIPLAYER SESSION", "LIVE BATTLE ROOM", "One shared timeline. Both devices see the same fight.")}
  <div id="room-stage-root"><p class="status-line">Connecting to room…</p></div>`;
}

function rankingsView() {
  return `${pageTitle("THE MULTIVERSE RECORD", "RANKINGS & LEADERBOARDS", "Top players. Legendary fighters. Verified only.")}
  <div class="tab-row">
    <button class="tab ${rankTab === "global" ? "active" : ""}" data-rank-tab="global">🏆 Global</button>
    <button class="tab ${rankTab === "characters" ? "active" : ""}" data-rank-tab="characters">⚔ Characters</button>
    <button class="tab ${rankTab === "universes" ? "active" : ""}" data-rank-tab="universes">🌐 Universes</button>
    <button class="tab" data-goto="profile">🕘 Battle History</button>
  </div>
  <div class="card your-card glow-gold">
    ${avatarHtml({ name: currentUser?.displayName || "P" })}
    <div style="flex:1"><p class="eyebrow">★ YOUR RANK</p><b style="font:900 20px Orbitron">${myRanking ? `ELO ${myRanking.rating ?? 1000}` : "UNRANKED"}</b><p class="muted">${myRanking ? `${myRanking.wins || 0}W · ${myRanking.losses || 0}L · ${myRanking.draws || 0}D · ${myRanking.battles || 0} battles` : "Finish a Live Battle to enter the leaderboard."}</p></div>
  </div>
  <div id="rank-body"><p class="status-line">Loading rankings…</p></div>
  <div id="rank-more-wrap"></div>`;
}

function profileView() {
  const r = myRanking || {};
  const wins = r.wins || 0, losses = r.losses || 0, draws = r.draws || 0, battles = r.battles || 0;
  const decisive = wins + losses + draws;
  const winPct = decisive ? Math.round((wins / decisive) * 100) : 0;
  const tier = battles >= 20 ? "SS ELITE" : battles >= 5 ? "S FIGHTER" : "ROOKIE";
  return `${pageTitle("YOUR IDENTITY", "USER PROFILE", "Your journey. Your legacy.")}
  <div class="card profile-head glow-purple">
    <label class="my-photo" title="Change profile picture">${avatarHtml({ name: currentUser?.displayName || "P", imageUrl: myPhoto || "./assets/icon.jpg" }, true)}<span>✎</span><input type="file" id="my-photo-input" accept="image/*" hidden></label>
    <div style="flex:1"><p class="eyebrow">PLAYER</p><h2 style="font:900 18px Orbitron;margin:0 0 4px">${escapeHtml(currentUser?.displayName || "Arena Explorer")}</h2><span class="chip gold">${tier}</span><p class="muted" style="margin-top:6px">${escapeHtml(currentUser?.email || "")}</p></div>
  </div>
  <div class="stat-grid">
    <div class="stat-card"><b>${r.rating ?? 1000}</b><span>COMPETITIVE RATING</span></div>
    <div class="stat-card"><b>${wins}W · ${losses}L</b><span>VERIFIED RECORD</span></div>
    <div class="stat-card"><b>${battles}</b><span>FINALIZED BATTLES</span></div>
    <div class="stat-card"><b>${winPct}%</b><span>WIN RATE</span></div>
  </div>
  <div class="section-head"><h2>Favourite Characters</h2><span class="link" data-go="vault">VIEW ALL →</span></div>
  <div class="agg-mini" id="fav-chars">${characters.slice(0, 4).map(c => `<div class="mini" style="text-align:center">${avatarHtml(c)}<b>${escapeHtml(c.name)}</b><small class="muted">${escapeHtml(c.universe || "")}</small></div>`).join("") || '<p class="muted">No characters yet.</p>'}</div>
  <div class="section-head"><h2>Achievements</h2></div>
  <div class="ach-list">
    ${achievement("👑", "Warrior", battles >= 1 ? `${battles} battles` : "Play 1 battle", battles >= 1)}
    ${achievement("⭐", "Champion", wins >= 10 ? `${wins} wins` : "Reach 10 wins", wins >= 10)}
    ${achievement("⚔️", "Battle Master", battles >= 25 ? `${battles} battles` : "Reach 25 battles", battles >= 25)}
    ${achievement("🌌", "Universe Explorer", new Set(characters.map(c => c.universe).filter(Boolean)).size >= 5 ? "5+ universes" : "Collect 5 universes", new Set(characters.map(c => c.universe).filter(Boolean)).size >= 5)}
  </div>
  <div class="section-head"><h2>Recent Activity</h2></div>
  <div class="card" id="profile-verified"><p class="status-line">Loading verified record…</p></div>`;
}

function achievement(icon, title, desc, unlocked) {
  return `<div class="ach ${unlocked ? "" : "locked"}"><div class="a-ico">${icon}</div><b>${title}</b><small>${desc}</small></div>`;
}

function settingsView() {
  return `${pageTitle("CONTROL CENTRE", "SETTINGS & ACCOUNT", "Manage your account and preferences.")}
  <div class="card"><p class="eyebrow">ACCOUNT</p><b>${escapeHtml(currentUser?.email || "Signed-in account")}</b><p class="muted" style="margin-top:6px">Characters and verified ratings are tied to Firebase sign-in.</p></div>
  <div class="card"><p class="eyebrow">🔔 PUSH NOTIFICATIONS</p><b>Managed by FreeWebToApp</b><p class="muted" style="margin-top:6px">The Android wrapper handles notification permission and delivery. No duplicate push service (such as OneSignal) is integrated.</p></div>
  <div class="card"><p class="eyebrow">🛡️ SECURITY</p><p class="muted">AI calls, rooms, battle generation and finalization require a verified Firebase token and server-side rate limits. Authoritative records cannot be edited from the client.</p></div>
  <button class="btn danger block" id="sign-out">SIGN OUT</button>`;
}

/* ---------------- page binding ---------------- */

function bindPage() {
  if (activePage === "royale") royale.bind();
  document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => go(b.dataset.go)));
  document.querySelectorAll("[data-goto]").forEach(b => b.addEventListener("click", () => go(b.dataset.goto)));
  document.querySelectorAll("[data-character]").forEach(b => b.addEventListener("click", () => showCharacter(b.dataset.character)));
  document.querySelectorAll("[data-manage]").forEach(b => b.addEventListener("click", () => { const c = characters.find(x => x.id === b.dataset.manage); if (c) editCharacter(c); }));
  if ($("#character-form")) bindCreateForm();
  if ($("#run-battle")) $("#run-battle").onclick = runBattle;
  if ($("#analyze-character")) $("#analyze-character").onclick = analyzeCharacter;
  if ($("#extract-file")) $("#extract-file").onclick = extractFile;
  const zone = $("#upload-zone");
  if (zone) zone.addEventListener("click", () => $("#story-file").click());
  if ($("#story-file")) $("#story-file").addEventListener("change", () => {
    const f = $("#story-file").files[0];
    if (f) { $("#extract-progress")?.classList.remove("hidden"); $("#extract-status").textContent = `Selected: ${f.name}`; }
  });
  if ($("#create-room")) $("#create-room").onclick = createRoom;
  if ($("#join-room")) $("#join-room").onclick = joinRoom;
  if ($("#refresh-rooms")) $("#refresh-rooms").onclick = loadRooms;
  if ($("#sign-out")) $("#sign-out").onclick = () => signOut(auth);
  if ($("#character-search")) $("#character-search").oninput = filterVault;
  if ($("#universe-filter")) $("#universe-filter").onchange = filterVault;
  document.querySelectorAll("[data-vault-tab]").forEach(t => t.onclick = () => { vaultTab = t.dataset.vaultTab; render(); });
  document.querySelectorAll("[data-rank-tab]").forEach(t => t.onclick = () => { rankTab = t.dataset.rankTab; rankRows = []; render(); });
  if ($("#tab-friends")) $("#tab-friends").onclick = () => toast("Friends arrive with a future update.");
  if ($("#quick-settings")) $("#quick-settings").onclick = openSettingsSheet;
  if ($("#room-list")) loadRooms();
  if (activePage === "room") bindRoomPage();
  if (activePage === "rankings") bindRankingsPage();
  if (activePage === "profile") bindProfilePage();
  if (activePage === "simulation") bindSimulation();
}

function bindSimulation() {
  $("#replay-battle")?.addEventListener("click", () => go("versus"));
  $("#share-result")?.addEventListener("click", async () => {
    const text = `BATTLE WORLD VERDICT: ${lastAnalysis?.verdict || "analysis"}`;
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast("Result copied."); } }
    catch { toast("Share cancelled."); }
  });
}

function filterVault() {
  const term = ($("#character-search")?.value || "").toLowerCase();
  const universe = $("#universe-filter")?.value || "";
  let list = characters.filter(c => (c.name || "").toLowerCase().includes(term) && (!universe || c.universe === universe));
  if (vaultTab === "private") list = list.filter(c => c.private);
  if (vaultTab === "recent") list = [...list].sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
  const grid = $("#vault-grid");
  if (!grid) return;
  grid.innerHTML = list.length ? list.map(vaultCard).join("") : `<div class="empty-state" style="grid-column:1/-1"><h3>No matching characters</h3></div>`;
  grid.querySelectorAll("[data-character]").forEach(b => b.onclick = () => showCharacter(b.dataset.character));
  grid.querySelectorAll("[data-manage]").forEach(b => b.onclick = () => { const c = characters.find(x => x.id === b.dataset.manage); if (c) editCharacter(c); });
}

/* ---------------- character CRUD ---------------- */

let pickedImage = null;

function bindCreateForm() {
  const zone = $("#image-zone");
  const input = $("#character-image");
  zone?.addEventListener("click", e => { if (e.target.id !== "default-avatar") input.click(); });
  input?.addEventListener("change", () => {
    const file = input.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 1080 / Math.max(img.width, img.height));
        canvas.width = img.width * scale; canvas.height = img.height * scale;
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        pickedImage = canvas.toDataURL("image/jpeg", 0.85);
        $("#image-preview").style.display = "block";
        $("#image-preview-img").src = pickedImage;
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  $("#default-avatar")?.addEventListener("click", () => { pickedImage = null; $("#image-preview").style.display = "none"; });
  $("#character-form").onsubmit = saveCharacter;
}

async function saveCharacter(e) {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  const data = {
    ownerId: currentUser.uid,
    name: f.get("name").trim(),
    universe: f.get("universe").trim(),
    origin: f.get("origin").trim(),
    role: f.get("role").trim(),
    rarity: f.get("rarity") || "Mortal",
    description: f.get("description").trim(),
    abilities: f.get("abilities").split(",").map(x => x.trim()).filter(Boolean),
    feats: f.get("feats").trim(),
    weaknesses: f.get("weaknesses").trim(),
    source: f.get("source").trim(),
    imageUrl: pickedImage || null,
    private: true,
    extracted: false,
    createdAt: serverTimestamp()
  };
  try {
    const created = await addDoc(collection(db, "characters"), data);
    pickedImage = null;
    await loadCharacters();
    toast("Character saved. Working out combat stats…");
    go("vault");
    ensureStats(created.id);
  } catch (err) { toast(err.message || "Could not save character."); }
}

function showCharacter(id) {
  const c = characters.find(x => x.id === id);
  if (!c) return;
  modal(`<div class="sheet-head"><div><p class="eyebrow">CHARACTER DOSSIER</p><h2>${escapeHtml(c.name)}</h2></div><button class="icon-btn" id="close-detail">✕</button></div>
  <div class="char-detail">
  ${cameoCard(c, c.id, escapeHtml)}
  <div style="display:flex;gap:14px;align-items:center">${avatarHtml(c, true)}<div><span class="chip">${escapeHtml(c.universe || "Unknown universe")}</span> <span class="chip blue">${escapeHtml(c.rarity || c.role || "Fighter")}</span></div></div>
  <h3>Biography</h3><p>${escapeHtml(c.description || "No biography supplied.")}</p>
  <h3>Abilities</h3><p>${escapeHtml((c.abilities || []).join(", ") || "Not specified")}</p>
  <h3>Demonstrated Feats</h3><p>${escapeHtml(c.feats || "No feats documented.")}</p>
  <h3>Weaknesses</h3><p>${escapeHtml(c.weaknesses || "Not documented. Unknown does not mean none.")}</p>
  <h3>Source</h3><p>${escapeHtml(c.source || "Not supplied")}</p></div>
  <div class="sheet-actions"><button class="btn ghost" id="analyze-this">◉ ANALYZE</button><button class="btn primary" id="edit-character">EDIT</button><button class="btn danger" id="delete-character">DELETE</button></div>`);
  fillGlobalRanks();
  if (!c.statsAuto) ensureStats(id).then(done => {
    if (done && $("#modal .cameo-wrap") && $("#modal h2")?.textContent === c.name) showCharacter(id);
  });
  $("#close-detail").onclick = closeModal;
  $("#edit-character").onclick = () => editCharacter(c);
  $("#delete-character").onclick = () => deleteCharacter(c);
  $("#analyze-this").onclick = () => { closeModal(); go("analysis"); const sel = $("#analysis-character"); if (sel) { sel.value = c.id; } analyzeCharacter(); };
}

function editCharacter(c) {
  modal(`<div class="sheet-head"><div><p class="eyebrow">UPDATE PROFILE</p><h2>Edit character</h2></div><button class="icon-btn" id="close-edit">✕</button></div>
  <form id="edit-character-form">
    <div class="form-field"><label>NAME</label><input name="name" required value="${escapeHtml(c.name || "")}"></div>
    <div class="row-2"><div class="form-field"><label>UNIVERSE</label><input name="universe" value="${escapeHtml(c.universe || "")}"></div>
    <div class="form-field"><label>ROLE</label><input name="role" value="${escapeHtml(c.role || "")}"></div></div>
    <div class="form-field"><label>BIOGRAPHY</label><textarea name="description" rows="3">${escapeHtml(c.description || "")}</textarea></div>
    <div class="form-field"><label>CARD QUOTE</label><input name="quote" maxlength="70" value="${escapeHtml(c.quote || "")}"></div>
    <div class="form-field"><label>TYPE (HERO, VILLAIN…)</label><input name="type" maxlength="16" value="${escapeHtml(c.type || "")}"></div>
    <div class="form-field"><label>ABILITIES (comma separated)</label><textarea name="abilities" rows="2">${escapeHtml((c.abilities || []).join(", "))}</textarea></div>
    <div class="form-field"><label>FEATS</label><textarea name="feats" rows="2">${escapeHtml(c.feats || "")}</textarea></div>
    <div class="form-field"><label>WEAKNESSES</label><textarea name="weaknesses" rows="2">${escapeHtml(c.weaknesses || "")}</textarea></div>
    <div class="form-field"><label>SOURCE</label><input name="source" value="${escapeHtml(c.source || "")}"></div>
    <button class="btn primary block" type="submit">SAVE CHANGES</button>
  </form>`);
  $("#close-edit").onclick = closeModal;
  let newImage = null;
  photoField($("#edit-character-form"), c.imageUrl, url => { newImage = url; });
  $("#edit-character-form").onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const update = {
      name: f.get("name").trim(), universe: f.get("universe").trim(), role: f.get("role").trim(),
      description: f.get("description").trim(),
      quote: String(f.get("quote") || "").trim(), type: String(f.get("type") || "").trim(),
      abilities: f.get("abilities").split(",").map(x => x.trim()).filter(Boolean),
      feats: f.get("feats").trim(), weaknesses: f.get("weaknesses").trim(),
      source: f.get("source").trim(), stats: null, statsAuto: false, updatedAt: serverTimestamp()
    };
    if (newImage) update.imageUrl = newImage;
    try {
      await updateDoc(doc(db, "characters", c.id), update);
      await loadCharacters(); closeModal(); toast("Character updated."); go("vault"); ensureStats(c.id);
    } catch (err) { toast(err.message || "Could not update character."); }
  };
}

async function deleteCharacter(c) {
  if (!confirm(`Delete ${c.name}? This cannot be undone.`)) return;
  try {
    await deleteDoc(doc(db, "characters", c.id));
    await loadCharacters(); closeModal(); toast("Character deleted."); render();
  } catch (err) { toast(err.message || "Could not delete character."); }
}

/* ---------------- AI versus / analysis ---------------- */

function setChecks(items) {
  const el = $("#analysis-checks");
  if (el) el.innerHTML = items.map(t => `<li>${t}</li>`).join("");
}

async function runBattle() {
  const a = characters.find(c => c.id === $("#fighter-a").value);
  const b = characters.find(c => c.id === $("#fighter-b").value);
  if (!a || !b) { toast("Choose two characters from your vault first."); return; }
  if (a.id === b.id) { toast("Choose two different characters."); return; }
  const btn = $("#run-battle");
  btn.disabled = true; btn.textContent = "ANALYZING…";
  setChecks(["Reading character feats…", "Comparing abilities…", "Preparing battle simulation…", "Applying conditions…"]);
  try {
    const result = await arenaClash([a, b].map(c => miniCard(c, "", escapeHtml)), [a.name, b.name], api("/api/groq", {
      task: "battle",
      payload: {
        characterA: { ...a, imageUrl: undefined }, characterB: { ...b, imageUrl: undefined },
        conditions: { environment: $("#environment").value, knowledge: $("#knowledge").value, preparation: $("#prep").value, ...readOptions($("#vs-opts")) }
      }
    }), $("#environment").value);
    for (const key of ["verdict", "report"]) result[key] = String(result[key] || "").replace(/Character A\b/g, () => a.name).replace(/Character B\b/g, () => b.name);
    lastAnalysis = result;
    const verdictLabel = result.verdict || "Inconclusive";
    $("#estimate-chip").textContent = verdictLabel;
    setChecks(["Character feats reviewed", "Abilities compared", "Battle conditions applied", "Verdict issued"]);
    try {
      await addDoc(collection(db, "aiBattles"), {
        ownerId: currentUser.uid, characterAId: a.id, characterBId: b.id,
        characterAName: a.name, characterBName: b.name,
        verdict: verdictLabel, report: result.report || "",
        conditions: { environment: $("#environment").value, knowledge: $("#knowledge").value, preparation: $("#prep").value, ...readOptions($("#vs-opts")) },
        createdAt: serverTimestamp()
      });
      await loadAiHistory();
    } catch (e) { console.warn("History save skipped:", e); }
    go("simulation");
  } catch (e) { toast(e.message); setChecks(["Select two characters to begin"]); }
  finally { btn.disabled = false; btn.textContent = "⚔ START BATTLE"; }
}

async function analyzeCharacter() {
  const c = characters.find(x => x.id === $("#analysis-character").value);
  if (!c) { toast("Select a character."); return; }
  const out = $("#analysis-output");
  out.innerHTML = `<div class="status-line">Analyzing supplied evidence…</div>`;
  try {
    lastAnalysis = await api("/api/groq", { task: "character", payload: { character: { ...c, imageUrl: undefined } } });
    out.innerHTML = analysisResultHtml(lastAnalysis);
  } catch (e) { out.innerHTML = `<div class="scanned-warning" style="color:var(--red)">${escapeHtml(e.message)}</div>`; }
}

/* ---------------- document extraction ---------------- */

const scriptCache = {};
function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (scriptCache[src]) return resolve();
    const s = document.createElement("script");
    s.src = src; s.onload = () => { scriptCache[src] = true; resolve(); };
    s.onerror = () => reject(new Error("Parser library failed to load. Check connection."));
    document.head.appendChild(s);
  });
}

function setStep(n) {
  document.querySelectorAll(".step").forEach((s, i) => { s.classList.toggle("done", i < n - 1); s.classList.toggle("active", i === n - 1); });
}
function setProgress(pct, label) {
  setStep(2);
  const box = $("#extract-progress"); if (!box) return;
  box.classList.remove("hidden");
  $("#extract-bar").style.width = `${Math.min(100, Math.round(pct))}%`;
  if (label) $("#extract-status").textContent = label;
}
function clearProgress() { const b = $("#extract-progress"); if (b) b.classList.add("hidden"); }

async function parseFile(file) {
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  if (ext === "txt" || file.type === "text/plain") {
    setProgress(20, "Reading text file…");
    return { text: await file.text(), scanned: false, format: "txt" };
  }
  if (ext === "html" || ext === "htm" || file.type === "text/html") {
    setProgress(20, "Reading HTML document…");
    const raw = await file.text();
    const doc = new DOMParser().parseFromString(raw, "text/html");
    doc.querySelectorAll("script,style").forEach(n => n.remove());
    return { text: (doc.body.innerText || doc.body.textContent || "").replace(/\n{3,}/g, "\n\n").trim(), scanned: false, format: "html" };
  }
  if (ext === "docx" || (file.type || "").includes("wordprocessingml")) {
    setProgress(15, "Loading DOCX parser…");
    await loadScript("https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js");
    setProgress(45, "Extracting paragraphs and headings…");
    const buf = await file.arrayBuffer();
    const result = await window.mammoth.extractRawText({ arrayBuffer: buf });
    return { text: (result.value || "").trim(), scanned: false, format: "docx" };
  }
  if (ext === "pdf" || file.type === "application/pdf") {
    setProgress(12, "Loading PDF engine…");
    await loadScript("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js");
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    setProgress(25, "Opening PDF…");
    const pdf = await window.pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const parts = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      parts.push(content.items.map(it => it.str).join(" "));
      setProgress(25 + (65 * i) / pdf.numPages, `Reading page ${i} of ${pdf.numPages}…`);
    }
    const text = parts.join("\n\n").replace(/[ \t]+/g, " ").trim();
    return { text, scanned: text.length < 300, format: "pdf", pages: pdf.numPages };
  }
  throw new Error(`Unsupported format ".${ext}". Use PDF, DOCX, TXT or HTML.`);
}

async function extractFile() {
  const file = $("#story-file").files[0];
  const out = $("#extract-result");
  if (!file) { toast("Choose a file first."); return; }
  if (file.size > 15 * 1024 * 1024) { toast("Please keep files under 15 MB."); return; }
  out.innerHTML = "";
  try {
    const parsed = await parseFile(file);
    if (parsed.scanned) {
      clearProgress();
      out.innerHTML = `<div class="card" style="border-color:var(--red)"><b>Scanned / image-only PDF detected.</b><p class="muted" style="margin-top:8px">This document has ${parsed.pages || "several"} pages but almost no selectable text. PDF.js cannot read characters from images: OCR software is required first. Run the file through an OCR tool, export a text-based PDF, then upload again.</p></div>`;
      return;
    }
    if (!parsed.text || parsed.text.length < 20) {
      clearProgress();
      out.innerHTML = `<div class="card" style="border-color:var(--red)"><b>Empty or unreadable document.</b><p class="muted" style="margin-top:8px">No usable text found. Check that the file is not corrupted or password-protected.</p></div>`;
      return;
    }
    setProgress(88, "Sending text to World Intelligence…");
    const result = await api("/api/groq", {
      task: "extract",
      payload: { filename: file.name, format: parsed.format, text: parsed.text.slice(0, 14000) }
    });
    clearProgress();
    extractionDraft = normalizeDraft(result, file.name, parsed.format);
    updatePreview();
    renderExtractionReview();
  } catch (e) {
    clearProgress();
    out.innerHTML = `<div class="card" style="border-color:var(--red)">${escapeHtml(e.message || "Extraction failed.")}</div>`;
  }
}

function normalizeDraft(result, filename, format) {
  const characters = Array.isArray(result.characters) ? result.characters.map(c => ({
    name: c.name || "Unnamed character", universe: c.universe || "", origin: c.origin || "", role: c.role || "",
    description: c.description || "", abilities: Array.isArray(c.abilities) ? c.abilities.join(", ") : (c.abilities || ""),
    feats: c.feats || "", weaknesses: c.weaknesses || "",
    transformations: Array.isArray(c.transformations) ? c.transformations.join(", ") : (c.transformations || ""),
    combatExperience: c.combatExperience || "", storyNotes: c.storyNotes || "",
    confidence: ["confirmed", "interpreted", "unknown"].includes(c.confidence) ? c.confidence : "interpreted",
    saved: false
  })) : [];
  return { filename, format, summary: result.summary || "", universes: Array.isArray(result.universes) ? result.universes : [], unknowns: Array.isArray(result.unknowns) ? result.unknowns : [], characters };
}

function updatePreview() {
  const box = $("#extract-preview");
  if (!box || !extractionDraft) return;
  const c = extractionDraft.characters[0] || {};
  box.innerHTML = [
    ["Character Name", c.name || "—"], ["Universe", c.universe || "—"],
    ["Abilities", c.abilities || "—"], ["Feats", c.feats || "—"],
    ["Weaknesses", c.weaknesses || "—"], ["Story Summary", extractionDraft.summary || "—"]
  ].map(([k, v]) => `<div class="preview-row"><span>${k}</span><span>${escapeHtml(v)}</span></div>`).join("");
}

function renderExtractionReview() {
  const out = $("#extract-result");
  if (!extractionDraft || !out) return;
  const d = extractionDraft;
  setStep(d.characters.some(c => c.saved) ? 4 : 3);
  const meta = `<div class="card"><p class="eyebrow">SOURCE REVIEW</p>
    ${d.summary ? `<p class="muted">${escapeHtml(d.summary)}</p>` : ""}
    ${d.universes.length ? `<div style="margin-top:8px">${d.universes.map(u => `<span class="chip blue">${escapeHtml(u)}</span>`).join(" ")}</div>` : ""}
    ${d.unknowns.length ? `<h3 style="font:800 12px Orbitron;margin:10px 0 6px;color:var(--red)">Unknowns / gaps</h3><p class="muted">${d.unknowns.map(escapeHtml).join(" · ")}</p>` : ""}</div>`;
  const cards = d.characters.length
    ? `<div class="review-grid">${d.characters.map((c, i) => reviewCardHtml(c, i)).join("")}</div>`
    : `<div class="empty-state"><div class="big">◉</div><h3>No named characters detected</h3><p>Try a clearer source or create a profile manually.</p></div>`;
  out.innerHTML = meta + cards;
  bindReviewCards();
}

function reviewCardHtml(c, i) {
  const badge = `<span class="badge ${c.confidence}">${c.confidence.toUpperCase()}</span>`;
  return `<div class="review-card ${c.saved ? "saved" : ""}" data-index="${i}">
    <h4>${escapeHtml(c.name)} ${badge} ${c.saved ? '<span class="badge confirmed">SAVED</span>' : ""}</h4>
    <div class="form-field"><label>NAME</label><input data-f="name" value="${escapeHtml(c.name)}" ${c.saved ? "disabled" : ""}></div>
    <div class="form-field"><label>UNIVERSE</label><input data-f="universe" value="${escapeHtml(c.universe)}" ${c.saved ? "disabled" : ""}></div>
    <div class="form-field"><label>BIOGRAPHY</label><textarea data-f="description" rows="2" ${c.saved ? "disabled" : ""}>${escapeHtml(c.description)}</textarea></div>
    <div class="form-field"><label>ABILITIES (comma separated)</label><textarea data-f="abilities" rows="2" ${c.saved ? "disabled" : ""}>${escapeHtml(c.abilities)}</textarea></div>
    <div class="form-field"><label>FEATS</label><textarea data-f="feats" rows="2" ${c.saved ? "disabled" : ""}>${escapeHtml(c.feats)}</textarea></div>
    <div class="form-field"><label>WEAKNESSES</label><textarea data-f="weaknesses" rows="2" ${c.saved ? "disabled" : ""}>${escapeHtml(c.weaknesses)}</textarea></div>
    <div class="sheet-actions"><button class="btn primary" data-save="${i}" ${c.saved ? "disabled" : ""}>SAVE TO VAULT</button><button class="btn ghost" data-remove="${i}" ${c.saved ? "disabled" : ""}>REMOVE</button></div>
  </div>`;
}

function bindReviewCards() {
  document.querySelectorAll(".review-card").forEach(card => {
    const i = Number(card.dataset.index);
    card.querySelectorAll("[data-f]").forEach(input => {
      input.addEventListener("input", () => { extractionDraft.characters[i][input.dataset.f] = input.value; });
    });
    const draft = extractionDraft.characters[i];
    if (!draft.saved) photoField(card, draft.imageUrl, url => { draft.imageUrl = url; });
    card.querySelector("[data-save]").onclick = () => saveExtractedCharacter(i);
    card.querySelector("[data-remove]").onclick = () => { extractionDraft.characters.splice(i, 1); renderExtractionReview(); updatePreview(); };
  });
}

async function saveExtractedCharacter(i) {
  const c = extractionDraft.characters[i];
  if (!c.name.trim()) { toast("Give the character a name before saving."); return; }
  try {
    await addDoc(collection(db, "characters"), {
      ownerId: currentUser.uid, name: c.name.trim(), universe: c.universe.trim(), origin: c.origin.trim(),
      role: c.role.trim(), description: c.description.trim(),
      abilities: c.abilities.split(",").map(x => x.trim()).filter(Boolean),
      feats: c.feats.trim(), weaknesses: c.weaknesses.trim(),
      transformations: c.transformations.split(",").map(x => x.trim()).filter(Boolean),
      combatExperience: c.combatExperience.trim(),
      imageUrl: c.imageUrl || null,
      source: `Extracted from ${extractionDraft.filename} (${extractionDraft.format})`,
      extracted: true, reviewed: true, private: true, createdAt: serverTimestamp()
    });
    c.saved = true;
    await loadCharacters();
    toast("Character saved to your vault.");
    renderExtractionReview();
  } catch (err) { toast(err.message || "Could not save character."); }
}

/* ---------------- live rooms + battle ---------------- */

async function createRoom() {
  const name = $("#room-name").value.trim() || "";
  const btn = $("#create-room");
  btn.disabled = true; btn.textContent = "OPENING ROOM…";
  try {
    const data = await api("/api/rooms/create", { name });
    stopRequest();
    enterRoom(data.room.id, true);
    toast(`Room created: ${data.room.code}`);
  } catch (e) { toast(e.message); }
  finally { btn.disabled = false; btn.textContent = "⚡ CREATE LIVE BATTLE"; }
}

async function joinRoom() {
  const code = $("#join-code").value.trim().toUpperCase();
  if (!code) { toast("Enter a room code."); return; }
  const btn = $("#join-room");
  btn.disabled = true; btn.textContent = "JOINING…";
  try {
    const data = await api("/api/rooms/join", { code });
    stopRequest();
    toast(data.rejoined ? "Reconnected to your room." : "Room joined.");
    enterRoom(data.room.id, data.room.hostId === currentUser.uid);
  } catch (e) { toast(e.message); }
  finally { btn.disabled = false; btn.textContent = "JOIN"; }
}

/* Open rooms update live. Old abandoned rooms (over 2 hours) are hidden. */
const ROOM_MAX_AGE = 2 * 60 * 60 * 1000;
let openRooms = [];
let pendingRoomId = null;

function loadRooms() {
  if (lobbyUnsub) lobbyUnsub();
  lobbyUnsub = onSnapshot(query(collection(db, "rooms"), where("status", "==", "waiting"), limit(100)), snap => {
    openRooms = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .filter(r => !r.guestId && Date.now() - (r.createdAt?.toMillis?.() ?? Date.now()) < ROOM_MAX_AGE)
      .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    renderRoomList();
  }, () => { const t = $("#room-list"); if (t) t.innerHTML = '<p class="status-line">Room list unavailable. Tap refresh.</p>'; });
}

function renderRoomList() {
  const target = $("#room-list");
  if (!target) return;
  const mine = savedRoomId();
  const back = mine ? '<button class="btn primary block" id="return-room">RETURN TO MY ROOM</button>' : "";
  const others = openRooms.filter(r => r.hostId !== currentUser.uid);
  target.innerHTML = back + (others.map(r => `<div class="room-item"><div class="avatar sm">${escapeHtml((r.hostName || "H")[0])}</div><div class="meta"><b>${escapeHtml(r.name || "Battle room")}</b><small>${escapeHtml(r.hostName || "Host")}</small></div>${
    pendingRoomId === r.id ? '<button class="btn ghost small" data-cancel="1">WAITING… ✕</button>' : `<button class="btn ghost small" data-request="${escapeHtml(r.id)}">JOIN</button>`}</div>`).join("")
    || '<p class="status-line">No open rooms right now. Create one to start the fight.</p>');
  if ($("#return-room")) $("#return-room").onclick = () => enterRoom(mine);
  target.querySelectorAll("[data-request]").forEach(b => b.onclick = () => requestJoin(b.dataset.request));
  target.querySelectorAll("[data-cancel]").forEach(b => b.onclick = cancelRequest);
}

function stopRequest() {
  if (requestUnsub) requestUnsub();
  requestUnsub = null; pendingRoomId = null;
}

async function cancelRequest() {
  const roomId = pendingRoomId;
  stopRequest(); renderRoomList();
  if (roomId) { try { await api("/api/rooms/patch", { roomId, action: "cancel" }); } catch (e) { toast(e.message); } }
}

async function requestJoin(roomId) {
  if (pendingRoomId) await cancelRequest();
  pendingRoomId = roomId; renderRoomList();
  try {
    await api("/api/rooms/join", { roomId });
    if (pendingRoomId !== roomId) return;
    toast("Request sent. Waiting for the host.");
    const ended = message => { stopRequest(); toast(message); renderRoomList(); };
    requestUnsub = onSnapshot(doc(db, "rooms", roomId), { includeMetadataChanges: true }, snap => {
      if (snap.metadata.fromCache) return;
      const r = snap.data();
      if (r?.guestId === currentUser.uid) { stopRequest(); toast("The host accepted you!"); enterRoom(roomId); }
      else if (!r || r.status !== "waiting" || !r.requests?.[currentUser.uid]) ended("The host declined or closed the room.");
    }, () => ended("That room is no longer open."));
  } catch (e) { stopRequest(); toast(e.message); renderRoomList(); }
}

/* The current room is remembered so switching apps or reloading does not lose it. */
const roomKey = () => `bw-room-${currentUser?.uid}`;
function savedRoomId() { try { return localStorage.getItem(roomKey()); } catch { return currentRoomId; } }
function forgetRoom() {
  try { localStorage.removeItem(roomKey()); } catch {}
  if (hostWatchUnsub) hostWatchUnsub();
  hostWatchUnsub = null; currentRoomId = null;
}
function enterRoom(roomId) {
  stopRequest();
  currentRoomId = roomId;
  try { localStorage.setItem(roomKey(), roomId); } catch {}
  watchRequests(roomId);
  go("room");
}
/* Tells the host about join requests even while on another page. */
function watchRequests(roomId) {
  if (hostWatchUnsub) hostWatchUnsub();
  let seen = new Set();
  hostWatchUnsub = onSnapshot(doc(db, "rooms", roomId), snap => {
    const r = snap.data();
    if (!r || r.hostId !== currentUser?.uid) return;
    const ids = Object.keys(r.requests || {});
    const fresh = ids.find(id => !seen.has(id));
    seen = new Set(ids);
    if (!fresh || r.guestId) return;
    const message = `${r.requests[fresh]} wants to join your room.`;
    phoneNotify("Battle World", message);
    if (activePage !== "room") toast(`${message} Open Live to answer.`);
  }, () => {});
}
async function restoreRoom() {
  const id = savedRoomId();
  if (!id) return;
  try {
    const r = (await getDoc(doc(db, "rooms", id))).data();
    const inRoom = r && (r.hostId === currentUser.uid || r.guestId === currentUser.uid);
    if (inRoom && r.status !== "closed" && r.status !== "completed") enterRoom(id);
    else forgetRoom();
  } catch (e) { console.warn("Room restore:", e); }
}

async function leaveRoom() {
  const roomId = currentRoomId;
  try { await api("/api/rooms/patch", { roomId, action: "leave" }); }
  catch (e) { toast(e.message); return; }
  forgetRoom(); go("live");
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const box = document.createElement("textarea");
  box.value = text; document.body.append(box); box.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch {}
  box.remove();
  return ok;
}

function leaveRoomSubscriptions() {
  [roomUnsub, battleUnsub, chatUnsub].forEach(u => { if (u) u(); });
  roomUnsub = battleUnsub = chatUnsub = null;
  if (battleClock) { clearInterval(battleClock); battleClock = null; }
  battleData = null; currentBattleId = null; finalizeCalled = false; finalizeResult = null; roomData = null;
}

function bindRoomPage() {
  if (!currentRoomId) {
    $("#room-stage-root").innerHTML = `<div class="empty-state"><h3>No active room</h3><button class="btn primary" data-goto="live" style="margin-top:12px">BACK TO LOBBY</button></div>`;
    $("#room-stage-root").querySelector("[data-goto]").onclick = () => go("live");
    return;
  }
  if (!roomUnsub) {
    roomUnsub = onSnapshot(doc(db, "rooms", currentRoomId), snap => {
      if (!snap.exists()) { $("#room-stage-root").innerHTML = `<div class="empty-state"><h3>Room not found</h3><button class="btn primary" data-goto="live">BACK TO LOBBY</button></div>`; return; }
      const before = roomData;
      roomData = snap.data();
      if (roomData.status === "closed") { forgetRoom(); toast("The host closed the room."); go("live"); return; }
      const host = roomData.hostId === currentUser.uid;
      if (before && host && !before.guestId && roomData.guestId) phoneNotify("Battle World", `${roomData.guestName || "A challenger"} joined your room.`);
      if (before && !host && !before.battleId && roomData.battleId) phoneNotify("Battle World", "Your battle has started.");
      if (roomData.battleId) { currentBattleId = roomData.battleId; subscribeBattle(roomData.battleId); }
      else renderRoomLobby();
    }, () => { forgetRoom(); toast("You are no longer in that room."); go("live"); });
  } else if (roomData) {
    if (roomData.battleId) { currentBattleId = roomData.battleId; subscribeBattle(roomData.battleId); }
    else renderRoomLobby();
  }
}

function renderRoomLobby() {
  const root = $("#room-stage-root");
  if (!root || !roomData) return;
  const isHost = roomData.hostId === currentUser.uid;
  const myCharId = isHost ? roomData.hostCharacterId : roomData.guestCharacterId;
  const opts = `<option value="">Select your character</option>` + characters.map(c => `<option value="${c.id}" ${c.id === myCharId ? "selected" : ""}>${escapeHtml(c.name)}</option>`).join("");
  const readyChip = ready => ready ? '<span class="chip green">READY</span>' : '<span class="chip">NOT READY</span>';
  const startDisabled = roomData.status !== "ready";

  const draft = $("#chat-input")?.value || "";
  const requests = isHost && !roomData.guestId ? Object.entries(roomData.requests || {}) : [];
  const requestCards = requests.map(([uid, name]) => `<div class="card glow-purple"><p><b>${escapeHtml(name)}</b> wants to join.</p><div style="display:flex;gap:10px"><button class="btn gold block" data-accept="${escapeHtml(uid)}">ACCEPT</button><button class="btn ghost block" data-decline="${escapeHtml(uid)}">DECLINE</button></div></div>`).join("");

  const cards = [["host", roomData.hostCard, roomData.hostCharacterId], ["guest", roomData.guestCard, roomData.guestCharacterId]]
    .map(([, card, id]) => card ? miniCard(card, id, escapeHtml) : "<div></div>").join("");

  root.innerHTML = `${requestCards}
  <div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h3 style="margin:0;overflow-wrap:anywhere">${escapeHtml(roomData.name || "Battle room")}</h3>${isHost ? '<button class="btn ghost small" id="rename-room">RENAME</button>' : ""}</div>
  <div class="card glow-purple" style="display:flex;justify-content:space-between;align-items:center">
    <div><p class="eyebrow">ROOM CODE — SHARE WITH OPPONENT</p><b style="font:900 18px Orbitron;color:var(--gold);letter-spacing:2px;user-select:all">${escapeHtml(roomData.code || "")}</b></div>
    <div style="display:flex;flex-direction:column;gap:8px"><button class="btn ghost small" id="copy-code">COPY</button><button class="btn ghost small" id="share-code">SHARE</button></div>
  </div>
  <div class="room-cards">${cards}</div>
  <div class="room-two">
    <div class="room-player">
      <p class="role">👑 HOST · ${escapeHtml(roomData.hostName || "Host")}</p>
      ${avatarHtml({ name: roomData.hostCharacterName || "H" })}
      <h4 style="font:800 13px Orbitron;margin:6px 0 2px">${escapeHtml(roomData.hostCharacterName || "No character")}</h4>
      <small class="muted">${escapeHtml(roomData.hostCharacterUniverse || "")}</small><br>${readyChip(roomData.hostReady)}
      ${isHost ? `<select id="my-character" style="margin-top:10px"><option value="">Choose fighter</option>${characters.map(c => `<option value="${c.id}" ${c.id === myCharId ? "selected" : ""}>${escapeHtml(c.name)}</option>`).join("")}</select><button class="btn ghost small block" id="my-ready" style="margin-top:8px">${roomData.hostReady ? "MARK NOT READY" : "MARK READY"}</button>` : '<p class="muted" style="margin-top:10px">Waiting for host.</p>'}
    </div>
    <div class="vs-mid">VS</div>
    <div class="room-player guest">
      <p class="role">👤 GUEST · ${escapeHtml(roomData.guestName || "Waiting")}</p>
      ${avatarHtml({ name: roomData.guestCharacterName || "G" }, true)}
      <h4 style="font:800 13px Orbitron;margin:6px 0 2px">${escapeHtml(roomData.guestCharacterName || (roomData.guestId ? "No character" : "Awaiting join"))}</h4>
      <small class="muted">${escapeHtml(roomData.guestCharacterUniverse || "")}</small><br>${readyChip(roomData.guestReady)}
      ${!isHost ? `<select id="my-character" style="margin-top:10px"><option value="">Choose fighter</option>${characters.map(c => `<option value="${c.id}" ${c.id === myCharId ? "selected" : ""}>${escapeHtml(c.name)}</option>`).join("")}</select><button class="btn ghost small block" id="my-ready" style="margin-top:8px">${roomData.guestReady ? "MARK NOT READY" : "MARK READY"}</button>` : '<p class="muted" style="margin-top:10px">Waiting for guest.</p>'}
    </div>
  </div>
  <div class="card" id="room-opts"><p class="eyebrow">MATCH OPTIONS ${isHost ? "" : "(HOST CHOOSES)"}</p>${optionsHtml(roomData.settings, undefined, !isHost)}</div>
  <div class="card chat-panel"><p class="eyebrow">💬 LIVE CHAT</p><div class="chat-msgs" id="chat-msgs"></div><div class="chat-row"><input id="chat-input" placeholder="Type a message…"><button class="btn primary" id="chat-send">➤</button></div></div>
  <div style="display:flex;gap:10px">
    ${isHost ? `<button class="btn gold block" id="start-battle" ${startDisabled ? "disabled" : ""}>⚔ START BATTLE</button>` : '<p class="status-line">The host starts when both fighters are ready.</p>'}
    <button class="btn ghost block" id="leave-room">${isHost ? "CLOSE ROOM" : "LEAVE ROOM"}</button>
  </div>
  ${startDisabled && isHost ? '<p class="status-line">Both players must select a character and mark READY.</p>' : ""}`;

  $("#chat-input").value = draft;
  fillGlobalRanks();
  $("#leave-room").onclick = leaveRoom;
  const answer = (action, guestId) => async () => { try { await api("/api/rooms/patch", { roomId: currentRoomId, action, guestId }); } catch (e) { toast(e.message); } };
  root.querySelectorAll("[data-accept]").forEach(x => x.onclick = answer("accept", x.dataset.accept));
  root.querySelectorAll("[data-decline]").forEach(x => x.onclick = answer("decline", x.dataset.decline));
  root.querySelectorAll("#room-opts select").forEach(x => x.onchange = async () => {
    try { await api("/api/rooms/patch", { roomId: currentRoomId, action: "settings", settings: readOptions($("#room-opts")) }); }
    catch (e) { toast(e.message); }
  });
  const copy = async () => {
    const ok = await copyText(roomData.code);
    const b = $("#copy-code");
    if (ok && b) { b.textContent = "COPIED ✓"; setTimeout(() => b.textContent = "COPY", 3000); }
    else toast("Press and hold the code to copy it.");
  };
  $("#copy-code").onclick = copy;
  if ($("#rename-room")) $("#rename-room").onclick = () => {
    modal(`<h3>Rename room</h3><div class="form-field"><input id="new-room-name" maxlength="40"></div><button class="btn gold block" id="save-room-name">SAVE NAME</button><button class="btn ghost block" id="cancel-rename">CANCEL</button>`);
    $("#new-room-name").value = roomData.name || "";
    $("#cancel-rename").onclick = closeModal;
    $("#save-room-name").onclick = async () => {
      try { await api("/api/rooms/patch", { roomId: currentRoomId, action: "rename", name: $("#new-room-name").value }); closeModal(); toast("Room renamed."); }
      catch (e) { toast(e.message); }
    };
  };
  $("#share-code").onclick = async () => {
    if (!navigator.share) return copy();
    try { await navigator.share({ text: `Join my Battle World room: ${roomData.code}` }); } catch {}
  };
  const sel = $("#my-character");
  if (sel) sel.onchange = async () => { try { await ensureStats(sel.value); await api("/api/rooms/patch", { roomId: currentRoomId, action: "select", characterId: sel.value }); toast("Character selected. Mark ready when set."); } catch (e) { toast(e.message); } };
  const readyBtn = $("#my-ready");
  if (readyBtn) readyBtn.onclick = async () => {
    const next = isHost ? !roomData.hostReady : !roomData.guestReady;
    try { await api("/api/rooms/patch", { roomId: currentRoomId, action: "ready", ready: next }); } catch (e) { toast(e.message); }
  };
  const startBtn = $("#start-battle");
  if (startBtn) startBtn.onclick = startBattle;
  subscribeChat();
  liveRoyale({ root, room: roomData, roomId: currentRoomId, uid: currentUser.uid, characters, api, esc: escapeHtml, toast });
}

function subscribeChat() {
  if (chatUnsub) chatUnsub();
  chatUnsub = onSnapshot(collection(db, "rooms", currentRoomId, "chat"), snap => {
    const msgs = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
    const box = $("#chat-msgs");
    if (!box) return;
    box.innerHTML = msgs.map(m => `<div class="chat-bubble ${m.uid === currentUser.uid ? "me" : ""}"><small>${escapeHtml(m.name || "Fighter")}</small>${escapeHtml(m.text)}</div>`).join("") || '<p class="muted" style="text-align:center">Say hello to your opponent.</p>';
    box.scrollTop = box.scrollHeight;
  }, () => {});
  $("#chat-send")?.addEventListener("click", sendChat);
  $("#chat-input")?.addEventListener("keydown", e => { if (e.key === "Enter") sendChat(); });
}

async function sendChat() {
  const input = $("#chat-input");
  const text = input.value.trim();
  if (!text) return;
  try {
    await addDoc(collection(db, "rooms", currentRoomId, "chat"), {
      uid: currentUser.uid, name: currentUser.displayName || "Fighter", text, createdAt: serverTimestamp()
    });
    input.value = "";
  } catch (e) { toast("Message could not be sent."); }
}

async function startBattle() {
  const btn = $("#start-battle");
  btn.disabled = true; btn.textContent = "GENERATING TIMELINE…";
  try {
    const data = await api("/api/battles/start", { roomId: currentRoomId, });
    currentBattleId = data.battleId;
    battleData = data.battle;
    toast("Battle timeline generated. Both devices are synced.");
  } catch (e) { toast(e.message); btn.disabled = false; btn.textContent = "⚔ START BATTLE"; }
}

function subscribeBattle(battleId) {
  if (battleUnsub && currentBattleId === battleId) return;
  currentBattleId = battleId;
  battleUnsub = onSnapshot(doc(db, "battles", battleId), snap => {
    if (!snap.exists()) return;
    battleData = snap.data();
    renderBattleCinematic();
  }, () => {});
}

function renderBattleCinematic() {
  const root = $("#room-stage-root");
  if (!root || !battleData) return;
  const host = battleData.host || {}, guest = battleData.guest || {};
  const env = battleData.conditions?.arena || battleData.conditions?.environment || "Cosmic Arena";
  const events = battleData.events || [];
  root.innerHTML = `<div class="card glow-purple">
    <p class="eyebrow" style="text-align:center">LIVE AI BATTLE · ${escapeHtml(env).toUpperCase()}</p>
    <div class="battle-head">
      <div class="fighter-card">${avatarHtml(roomData?.hostCard || host.character || { name: "H" })}<h4>${escapeHtml(host.character?.name || "Host")}</h4><small class="univ">${escapeHtml(host.character?.universe || "")}</small><div class="hp-bar"><i style="width:100%"></i></div></div>
      <div class="vs-mid">VS</div>
      <div class="fighter-card blue">${avatarHtml(roomData?.guestCard || guest.character || { name: "G" }, true)}<h4>${escapeHtml(guest.character?.name || "Guest")}</h4><small class="univ">${escapeHtml(guest.character?.universe || "")}</small><div class="hp-bar"><i style="width:100%"></i></div></div>
    </div>
    <div class="room-cards">${roomData?.hostCard ? miniCard(roomData.hostCard, roomData.hostCharacterId, escapeHtml) : ""}${roomData?.guestCard ? miniCard(roomData.guestCard, roomData.guestCharacterId, escapeHtml) : ""}</div>
    <div class="progress-track"><i id="battle-progress"></i></div>
    <div class="timeline" id="battle-timeline">${events.map((ev, i) => `<div class="event-card" data-event-index="${i}"><div class="ep">${String(i + 1).padStart(2, "0")} · ${escapeHtml(ev.phase)}</div><p>${escapeHtml(ev.text)}</p></div>`).join("")}</div>
    <div id="verdict-slot"></div>
    <button class="btn ghost block" data-goto="live" style="margin-top:12px">RETURN TO LOBBY</button>
  </div>`;
  root.querySelector("[data-goto]").onclick = () => go("live");
  fillGlobalRanks();
  if (battleClock) clearInterval(battleClock);
  battleClock = setInterval(updateBattleClock, 700);
  updateBattleClock();
  if (battleData.finalizedAt || finalizeResult) {
    const slot = $("#verdict-slot");
    if (slot) { slot.dataset.filled = "1"; arenaFinish(); renderVerdict(); }
  }
}

function startedMs() {
  const ts = battleData?.startedAt;
  return ts?.toMillis ? ts.toMillis() : Date.now() - 1000;
}

function updateBattleClock() {
  if (!battleData) return;
  const events = battleData.events || [];
  const elapsed = Date.now() - startedMs();
  let unlocked = 0;
  events.forEach((ev, i) => {
    const card = document.querySelector(`[data-event-index="${i}"]`);
    const show = elapsed >= ev.delaySeconds * 1000;
    if (card) card.classList.toggle("unlocked", show);
    if (show) unlocked = i + 1;
  });
  const progress = $("#battle-progress");
  if (progress) progress.style.width = `${Math.min(100, (unlocked / events.length) * 100)}%`;
  const slot = $("#verdict-slot");
  if (slot && unlocked >= events.length && events.length > 0 && !slot.dataset.filled) {
    slot.dataset.filled = "1";
    arenaFinish();
    renderVerdict();
    if (!finalizeCalled) { finalizeCalled = true; finalizeBattle(); }
  }
}

// The arena clash plays once per battle, as the timeline finishes.
let clashed = null;
function arenaFinish() {
  const events = battleData.events || [], last = Math.max(0, ...events.map(e => e.delaySeconds || 0));
  const h = roomData?.hostCard, g = roomData?.guestCard;
  if (clashed === currentBattleId || !h || !g || Date.now() - startedMs() > (last + 60) * 1000) return;
  clashed = currentBattleId;
  const v = battleData.verdict;
  arenaClash([h, g].map(c => miniCard(c, "", escapeHtml)), [h.name, g.name],
    Promise.resolve({ verdict: v === "host" ? "A wins" : v === "guest" ? "B wins" : "No winner" }), battleData.conditions?.arena).catch(() => {});
}

function renderVerdict() {
  const slot = $("#verdict-slot");
  if (!slot) return;
  const v = battleData.verdict;
  const title = v === "host" ? `${battleData.host?.character?.name || "Host"} WINS`
    : v === "guest" ? `${battleData.guest?.character?.name || "Guest"} WINS`
    : v === "draw" ? "DRAW — MUTUAL STALEMATE" : "INCONCLUSIVE — INSUFFICIENT EVIDENCE";
  let deltas = "";
  if (finalizeResult?.verified) {
    const vf = finalizeResult.verified;
    deltas = `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">
      <div class="delta-chip">${escapeHtml(battleData.host?.character?.name || "Host")}<b class="${vf.deltaHost > 0 ? "delta-up" : vf.deltaHost < 0 ? "delta-down" : "delta-flat"}">${vf.deltaHost >= 0 ? "+" : ""}${vf.deltaHost}</b><small>${vf.ratingHostBefore} → ${vf.ratingHostAfter}</small></div>
      <div class="delta-chip">${escapeHtml(battleData.guest?.character?.name || "Guest")}<b class="${vf.deltaGuest > 0 ? "delta-up" : vf.deltaGuest < 0 ? "delta-down" : "delta-flat"}">${vf.deltaGuest >= 0 ? "+" : ""}${vf.deltaGuest}</b><small>${vf.ratingGuestBefore} → ${vf.ratingGuestAfter}</small></div>
    </div>`;
  }
  slot.innerHTML = `<div class="verdict-panel"><p class="eyebrow">FINAL VERDICT</p><h2>${escapeHtml(title)}</h2><p class="muted">${escapeHtml(battleData.verdictReason || "")}</p><pre>${escapeHtml(tidy(battleData.report))}</pre>${deltas}</div>`;
}

async function finalizeBattle() {
  try {
    finalizeResult = await api("/api/battles/finalize", { battleId: currentBattleId });
    await loadMyRanking();
    const slot = $("#verdict-slot");
    if (slot) { slot.dataset.filled = ""; renderVerdict(); }
    toast("Verified ratings updated.");
  } catch (e) {
    finalizeCalled = false;
    const slot = $("#verdict-slot"); if (slot) slot.dataset.filled = "";
    toast(e.message);
  }
}

/* Stats are judged by the AI from the character's own profile. */
const statJobs = new Map();
function ensureStats(id) {
  const c = characters.find(x => x.id === id);
  if (!c || c.statsAuto) return Promise.resolve(false);
  if (!statJobs.has(id)) statJobs.set(id, api("/api/groq", { task: "stats", payload: { characterId: id } })
    .then(r => { Object.assign(characters.find(x => x.id === id) || {}, { stats: r.stats, statsAuto: true }); return true; })
    .catch(e => { toast(`Stats not ready: ${e.message}`); return false; })
    .finally(() => statJobs.delete(id)));
  return statJobs.get(id);
}

/* Global rank = place by verified battle wins. */
async function fillGlobalRanks() {
  for (const el of document.querySelectorAll("[data-global]")) {
    try {
      const wins = (await getDoc(doc(db, "characterRankings", el.dataset.global))).data()?.wins;
      if (!wins) continue;
      const above = await getCountFromServer(query(collection(db, "characterRankings"), where("wins", ">", wins)));
      el.textContent = `#${String(above.data().count + 1).padStart(3, "0")}`;
    } catch (e) { console.warn("Global rank:", e); }
  }
}
document.addEventListener("click", e => {
  const mini = e.target.closest(".mini");
  if (!mini) return;
  const id = mini.dataset.id;
  const c = id && id === roomData?.hostCharacterId ? roomData.hostCard : id && id === roomData?.guestCharacterId ? roomData.guestCard : characters.find(x => x.id === id);
  if (!c) return;
  modal(cameoCard(c, id, escapeHtml) + '<button class="btn ghost block" id="close-card">CLOSE</button>');
  fillGlobalRanks();
  $("#close-card").onclick = closeModal;
});

/* ---------------- rankings ---------------- */

function bindRankingsPage() {
  loadRankings();
}

async function loadRankings() {
  const body = $("#rank-body");
  if (!body) return;
  if (rankTab === "global") {
    try {
      const params = new URLSearchParams({ limit: "25" });
      if (rankRows.length && rankHasMore) { params.set("after", rankRows[rankRows.length - 1].uid); params.set("afterRating", rankRows[rankRows.length - 1].rating); }
      const data = await apiGet(`/api/leaderboard?${params.toString()}`);
      rankRows = rankRows.concat(data.rows);
      rankHasMore = data.hasMore;
      renderGlobalTable(body);
    } catch (e) { body.innerHTML = `<div class="card" style="border-color:var(--red)">${escapeHtml(e.message)}</div>`; }
  } else if (rankTab === "characters") {
    try {
      const snap = await getDocs(query(collection(db, "characterRankings"), orderBy("battles", "desc"), limit(20)));
      const rows = snap.docs;
      body.innerHTML = rows.length ? `<div class="rank-list">${rows.map((d, i) => { const r = d.data(); return `<div class="rank-row"><div class="rank-pos">#${i + 1}</div><div class="rank-main"><b>${escapeHtml(r.name || "Unknown")}</b><small>${escapeHtml(r.universe || "")}</small></div><div class="rank-side"><b>${r.battles || 0}</b><small>battles</small></div></div>`; }).join("")}</div>` : emptyRank("characters");
    } catch (e) { body.innerHTML = `<div class="card" style="border-color:var(--red)">${escapeHtml(e.message)}</div>`; }
  } else {
    try {
      const snap = await getDocs(query(collection(db, "universeRankings"), orderBy("battles", "desc"), limit(20)));
      body.innerHTML = snap.empty ? emptyRank("universes") : `<div class="rank-list">${snap.docs.map((d, i) => { const r = d.data(); return `<div class="rank-row"><div class="rank-pos">#${i + 1}</div><div class="rank-main"><b>${escapeHtml(r.name || "Unknown universe")}</b></div><div class="rank-side"><b>${r.battles || 0}</b><small>battles</small></div></div>`; }).join("")}</div>`;
    } catch (e) { body.innerHTML = `<div class="card" style="border-color:var(--red)">${escapeHtml(e.message)}</div>`; }
  }
  const more = $("#rank-more-wrap");
  if (more) more.innerHTML = rankTab === "global" && rankHasMore ? '<button class="btn ghost block" id="rank-more">LOAD MORE PLAYERS</button>' : "";
  const moreBtn = $("#rank-more");
  if (moreBtn) moreBtn.onclick = loadRankings;
}

function renderGlobalTable(body) {
  if (!rankRows.length) { body.innerHTML = emptyRank("players"); return; }
  body.innerHTML = `<div class="rank-list">${rankRows.map((r, i) => `
    <div class="rank-row ${i === 0 ? "top1" : ""} ${r.uid === currentUser.uid ? "top1" : ""}">
      <div class="rank-pos">#${i + 1}</div>
      ${avatarHtml({ name: r.displayName })}
      <div class="rank-main"><b>${escapeHtml(r.displayName)}${r.uid === currentUser.uid ? " (you)" : ""}</b><small>${r.wins}W · ${r.losses}L · ${r.draws}D · ${r.battles} battles</small></div>
      <div class="rank-side"><b>${r.rating}</b><small>${r.winPct}% win</small></div>
    </div>`).join("")}</div>`;
}

function emptyRank(kind) {
  return `<div class="empty-state"><div class="big">♜</div><h3>No verified ${kind} records yet</h3><p>Ratings appear after finalized Live Battles. No invented statistics are shown.</p><button class="btn primary" data-goto="live" style="margin-top:10px">ENTER A LIVE BATTLE</button></div>`;
}

/* ---------------- profile ---------------- */

async function bindProfilePage() {
  const input = $("#my-photo-input");
  if (input) input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const url = await shrinkImage(file);
      await setDoc(doc(db, "users", currentUser.uid), { photo: url }, { merge: true });
      myPhoto = url;
      if (activePage === "profile") render();
      toast("Profile picture saved.");
    } catch { toast("Your picture could not be saved. Check your connection or try another image."); }
  };
  const slot = $("#profile-verified");
  if (!slot) return;
  try {
    const [asHost, asGuest] = await Promise.all([
      getDocs(query(collection(db, "verifiedBattles"), where("hostId", "==", currentUser.uid), limit(20))).catch(() => ({ docs: [] })),
      getDocs(query(collection(db, "verifiedBattles"), where("guestId", "==", currentUser.uid), limit(20))).catch(() => ({ docs: [] }))
    ]);
    const all = [...asHost.docs, ...asGuest.docs].sort((a, b) => (b.data().finalizedAt?.seconds || 0) - (a.data().finalizedAt?.seconds || 0)).slice(0, 10);
    slot.innerHTML = all.length ? all.map(d => {
      const v = d.data();
      const mineHost = v.hostId === currentUser.uid;
      const foe = escapeHtml((mineHost ? v.guestCharacterName : v.hostCharacterName) || "Opponent");
      const label = v.result === "draw" ? `Draw vs ${foe}`
        : v.result === "host_win" || v.result === "guest_win" ? `${(v.result === "host_win") === mineHost ? "Win" : "Loss"} vs ${foe}` : "Inconclusive battle";
      const delta = v.hostId === currentUser.uid ? v.deltaHost : v.deltaGuest;
      const cls = delta > 0 ? "delta-up" : delta < 0 ? "delta-down" : "delta-flat";
      return `<div class="activity-item"><div class="dot"></div><p>${label}<br><small class="muted">Rating ${v.hostId === currentUser.uid ? v.ratingHostBefore : v.ratingGuestBefore} → ${v.hostId === currentUser.uid ? v.ratingHostAfter : v.ratingGuestAfter} <b class="${cls}">${delta >= 0 ? "+" : ""}${delta}</b></small></p></div>`;
    }).join("") : '<p class="muted">Finalized Live Battles and rating changes will appear here.</p>';
  } catch { slot.innerHTML = '<p class="muted">Verified record unavailable.</p>'; }
}

function openSettingsSheet() {
  modal(`<div class="sheet-head"><div><p class="eyebrow">CONTROL CENTRE</p><h2>Settings</h2></div><button class="icon-btn" id="close-settings">✕</button></div>
  <div class="card"><b>Account</b><p class="muted">${escapeHtml(currentUser?.email || "Signed-in account")}</p></div>
  <div class="card"><b>🔔 Push notifications</b><p class="muted">Managed by the FreeWebToApp Android wrapper. No duplicate push service is integrated.</p></div>
  <div class="card"><b>🛡️ Security</b><p class="muted">Authoritative battles and ratings are server-only; clients cannot alter results.</p></div>
  <div class="sheet-actions"><button class="btn ghost" id="cancel-settings">CLOSE</button><button class="btn danger" id="sign-out">SIGN OUT</button></div>`);
  $("#close-settings").onclick = closeModal;
  $("#modal").insertAdjacentHTML("beforeend", '<button class="btn ghost block" id="test-notify" style="margin-top:10px">Test notification</button>');
  $("#test-notify").onclick = () => toast(phoneNotify("Battle World", "Notifications are working."));
  $("#cancel-settings").onclick = closeModal;
  $("#sign-out").onclick = () => signOut(auth);
}

/* ---------------- readable text + styled dropdowns ---------------- */
function tidy(text) {
  return String(text || "")
    .replace(/[\u2010-\u2012]/g, "-")
    .replace(/^\s*\|?[\s:|-]{3,}\|?\s*$/gm, "")
    .replace(/^\s*\|(.*)\|\s*$/gm, (m, row) => row.split("|").map(x => x.trim()).join(": "))
    .replace(/^\s*#{1,6}\s*/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/^\s*[*-]\s+/gm, "• ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
function openPicker(select) {
  const layer = document.createElement("div");
  layer.className = "picker-layer";
  layer.innerHTML = `<div class="picker">${[...select.options].map((o, i) => `<button type="button" data-i="${i}" class="${i === select.selectedIndex ? "on" : ""}">${escapeHtml(o.text)}</button>`).join("")}</div>`;
  layer.onclick = e => {
    const i = e.target.dataset.i;
    if (i !== undefined) { select.selectedIndex = Number(i); select.dispatchEvent(new Event("change", { bubbles: true })); }
    if (i !== undefined || e.target === layer) layer.remove();
  };
  document.body.appendChild(layer);
}
// Stop the phone's own list from opening, then show the themed one.
document.addEventListener("mousedown", e => { if (e.target.closest?.("select")) e.preventDefault(); }, true);
document.addEventListener("click", e => { const s = e.target.closest?.("select"); if (s && !s.disabled) { e.preventDefault(); openPicker(s); } }, true);

/* ---------------- app wrapper notifications ---------------- */
// Uses the wrapper's bridge (window.FreeApp). Does nothing in a normal browser.
function phoneNotify(title, body) {
  if (!window.FreeApp?.notify) return "Notifications only work inside the installed app.";
  try { window.FreeApp.notify(title, body); return "Notification sent."; }
  catch (e) { return `Notification failed: ${e.message}`; }
}

/* ---------------- character pictures ---------------- */
async function shrinkImage(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 900 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = img.width * scale; canvas.height = img.height * scale;
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}
function photoField(parent, current, onPick) {
  const label = document.createElement("label");
  label.className = "photo-field";
  label.innerHTML = `<img alt="" ${current ? `src="${escapeHtml(current)}"` : "hidden"}><span>${current ? "Change picture" : "Add picture"}</span><input type="file" accept="image/*" hidden>`;
  label.querySelector("input").onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const url = await shrinkImage(file);
      const img = label.querySelector("img");
      img.src = url; img.hidden = false;
      label.querySelector("span").textContent = "Change picture";
      onPick(url);
    } catch { toast("That picture could not be opened. Try a JPG or PNG."); }
  };
  parent.prepend(label);
}
// Show the chosen fighter's picture in the Versus Arena.
document.addEventListener("change", e => {
  if (e.target.id !== "fighter-a" && e.target.id !== "fighter-b") return;
  const c = characters.find(x => x.id === e.target.value);
  const avatar = e.target.closest(".fighter-card").querySelector(".avatar");
  avatar.innerHTML = c?.imageUrl ? `<img src="${escapeHtml(c.imageUrl)}" alt="">` : escapeHtml((c?.name || (e.target.id === "fighter-a" ? "A" : "B"))[0]);
});

/* ---------------- boot ---------------- */

function boot() {
  setTimeout(() => $("#splash").classList.add("hidden"), 1100);
  onAuthStateChanged(auth, async user => {
    currentUser = user;
    if (user) {
      closeModal();
      await Promise.all([loadCharacters(), loadAiHistory(), loadMyRanking(), loadMyPhoto()]);
      showApp();
    } else {
      leaveRoomSubscriptions();
      stopRequest();
      if (lobbyUnsub) lobbyUnsub();
      if (hostWatchUnsub) hostWatchUnsub();
      lobbyUnsub = hostWatchUnsub = null; currentRoomId = null;
      closeModal();
      $("#splash").classList.add("hidden");
      $("#app").classList.remove("hidden");
      $("#app").classList.add("signed-out");
      page.innerHTML = welcomeView();
      bindWelcome();
    }
  });
}

boot();
