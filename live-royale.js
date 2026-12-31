import { arenaClash } from "./arena.js";
import { stageFor } from "./royale-arenas.js";
let clash = null;
// Two-player Battle Royale inside a live room. The room document holds the shared state.
const picked = new Set();

async function thumb(url) {
  try {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement("canvas"), k = 160 / Math.max(img.width, img.height);
    c.width = img.width * k; c.height = img.height * k;
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  } catch { return ""; }
}

export function liveRoyale({ root, room, roomId, uid, characters, api, esc, toast }) {
  const r = room.royale && room.royale.guestId === room.guestId ? room.royale : null;
  const me = room.hostId === uid ? "host" : "guest", them = me === "host" ? "guest" : "host";
  const call = async (action, extra) => { try { await api("/api/rooms/royale", { roomId, action, ...extra }); } catch (e) { toast(e.message); } };
  if (!r) {
    picked.clear();
    if (!room.guestId) root.insertAdjacentHTML("afterbegin", '<button class="btn gold block" disabled style="margin-bottom:12px">👑 BATTLE ROYALE: WAITING FOR A SECOND PLAYER</button>');
    if (room.guestId && ["joined", "ready"].includes(room.status)) {
      root.insertAdjacentHTML("afterbegin", '<button class="btn gold block" id="lr-open" style="margin-bottom:12px">👑 BATTLE ROYALE (UP TO 5 VS 5)</button>');
      root.querySelector("#lr-open").onclick = () => call("open");
    }
    return;
  }
  if (clash && (!r || r.id !== clash.id)) clash.fail();
  else if (clash && r.log.length > clash.bouts) clash.done({ verdict: r.log.at(-1).win === 0 ? "A wins" : r.log.at(-1).win === 1 ? "B wins" : "No winner" });
  else if (clash && !r.busy) clash.fail();
  else if (!clash && r && r.busy && Date.now() - r.busy < 60000) {
    const pair = ["host", "guest"].map(s => r[s].find(f => f.id === r.active[s]));
    if (pair[0] && pair[1]) {
      let done, fail;
      const work = new Promise((res, rej) => { done = res; fail = rej; });
      const timer = setTimeout(() => fail(), 90000);
      clash = { id: r.id, bouts: r.log.length, done, fail };
      arenaClash(pair.map(f => `<div class="mini"><div class="mini-art">${f.thumb ? `<img src="${esc(f.thumb)}" alt="">` : ""}</div><div class="mini-name">${esc(f.name)}</div></div>`), pair.map(f => f.name), work, stageFor(r).name)
        .catch(() => {}).finally(() => { clearTimeout(timer); clash = null; });
    }
  }
  const names = { host: room.hostName || "Host", guest: room.guestName || "Guest" };
  const left = s => r[s].filter(f => !r.out.includes(f.id));
  const stage = r.host.length && r.guest.length ? stageFor(r) : null;
  const mark = f => !stage || !f.fx ? "" : f.fx[stage.index] > 0 ? '<small style="color:#4ade80">▲ Boosted</small>' : f.fx[stage.index] < 0 ? '<small style="color:#f87171">▼ Weakened</small>' : "";
  const card = (f, attrs = "", on = false) => `<button type="button" class="ry-card" ${attrs} style="${on ? "outline:2px solid var(--gold)" : ""}">${f.thumb ? `<img src="${esc(f.thumb)}" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:10px">` : ""}<span>${esc(f.name)}</span>${mark(f)}${f.id && r.cond?.[f.id] ? `<small title="${esc(r.cond[f.id].injuries)}">❤️ ${r.cond[f.id].health}%</small><meter min="0" max="100" low="35" high="70" optimum="100" value="${r.cond[f.id].health}" style="width:56px"></meter>` : f.id && started ? "<small>❤️ 100%</small>" : ""}</button>`;
  const started = r.host.length && r.guest.length;
  let body;
  // Older royales have no ready list.
  const ready = r.ready || {};
  if (!r[me].length) {
    body = `<p>Pick up to 5 fighters.</p><div class="ry-grid">${characters.map(c => card({ name: c.name, thumb: c.imageUrl }, `data-pick="${c.id}"`, picked.has(c.id))).join("")}</div><button class="btn gold block" id="lr-lock">LOCK IN TEAM (${picked.size}/5)</button>`;
  } else if (!started) {
    body = `<p>Your team is locked. Waiting for ${esc(names[them])}…</p>`;
  } else {
    const over = !left("host").length || !left("guest").length;
    const champ = left("host").length ? "host" : left("guest").length ? "guest" : null;
    const ring = ["host", "guest"].map(s => { const f = r[s].find(x => x.id === r.active[s]); return `<div><p>${esc(names[s])} (${left(s).length} left)</p>${f && stage.hidden && s !== me && !over ? "<b>❓ Hidden in the dark</b>" : f ? card(f) : (ready[s] ? "<b>🔒 Locked in</b>" : "<b>Choosing…</b>")}</div>`; }).join("<b>VS</b>");
    body = `${over ? "" : `<div class="card"><h3>${stage.title}: ${stage.name}</h3><p>${stage.rule}</p></div>`}<div style="display:flex;justify-content:space-between;align-items:center;text-align:center">${ring}</div>`;
    if (over) body += `<h2>🏆 ${champ ? `${esc(names[champ])} WINS` : "DRAW"}</h2>`;
    else if (!r.active[me] && ready[me]) body += `<p>Your pick is locked in secret. Waiting for ${esc(names[them])}…</p>`;
    else if (!r.active[me] && stage.random) body += `<button class="btn gold block" data-send="random">🎲 DRAW MY FIGHTER</button>`;
    else if (!r.active[me]) body += `<p>${ready[them] ? `${esc(names[them])} has picked. ` : ""}Pick your fighter in secret. A hurt winner can rest:</p><div class="ry-grid">${left(me).map(f => card(f, `data-send="${esc(f.id)}"`)).join("")}</div>`;
    else if (r.active[them]) body += `<button class="btn gold block" id="lr-fight">${Date.now() - r.busy < 60000 ? "THE AI IS JUDGING…" : "⚔ FIGHT"}</button>`;
    body += r.log.map((b, i) => `<div class="card"><h3>Bout ${i + 1}: ${esc(b.title)}</h3><details><summary>Read the battle</summary><p>${esc(b.report)}</p></details></div>`).reverse().join("");
  }
  root.innerHTML = `<div class="card glow-purple"><p class="eyebrow">LIVE BATTLE ROYALE</p><h3>${esc(room.name || "")}</h3>${body}<button class="btn ghost block" id="lr-close">END ROYALE</button></div>`;
  const redraw = () => liveRoyale({ root, room, roomId, uid, characters, api, esc, toast });
  root.querySelectorAll("[data-pick]").forEach(b => b.onclick = () => {
    const id = b.dataset.pick;
    if (!picked.delete(id)) { if (picked.size >= 5) return toast("Your team is full."); picked.add(id); }
    redraw();
  });
  root.querySelectorAll("[data-send]").forEach(b => b.onclick = () => call("send", { id: b.dataset.send }));
  const lock = root.querySelector("#lr-lock"), fight = root.querySelector("#lr-fight");
  if (lock) lock.onclick = async () => {
    lock.disabled = true;
    const fighters = await Promise.all(characters.filter(c => picked.has(c.id)).map(async c => ({ id: c.id, thumb: c.imageUrl ? await thumb(c.imageUrl) : "" })));
    await call("team", { fighters }); lock.disabled = false;
  };
  if (fight) fight.onclick = () => { fight.disabled = true; fight.textContent = "THE AI IS JUDGING…"; call("fight"); };
  root.querySelector("#lr-close").onclick = () => call("close");
}
