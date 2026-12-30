// Battle Royale: two teams of up to 5. Winner stays in, the losing team picks its next fighter.
export function createRoyale({ roster, api, esc, avatar, toast, tidy, refresh, userId }) {
  let s, owner;
  const names = ["Team Purple", "Team Blue"];
  const fresh = () => ({ teams: [[], []], picking: 0, started: false, active: [null, null], out: [new Set(), new Set()], log: [], busy: false });
  const find = id => roster().find(c => c.id === id);
  const left = t => s.teams[t].filter(id => !s.out[t].has(id));
  const over = () => s.started && (!left(0).length || !left(1).length);
  const card = (c, attrs = "", cls = "") => `<button type="button" class="ry-card ${cls}" ${attrs}>${avatar(c)}<span>${esc(c.name)}</span></button>`;

  function setup() {
    const slots = t => Array.from({ length: 5 }, (_, i) => {
      const c = find(s.teams[t][i]);
      return c ? card(c, `data-ry="remove" data-t="${t}" data-id="${c.id}"`) : `<div class="ry-card empty">${i + 1}</div>`;
    }).join("");
    const free = roster().filter(c => !s.teams.flat().includes(c.id));
    return `${[0, 1].map(t => `<div class="ry-team t${t} ${s.picking === t ? "on" : ""}" data-ry="side" data-t="${t}"><h3>${names[t]} <small>${s.teams[t].length}/5</small></h3><div class="ry-slots">${slots(t)}</div></div>`).join("")}
      <p class="muted">Tap a team, then tap fighters to add them. Tap a picked fighter to remove it.</p>
      <div class="ry-grid">${free.map(c => card(c, `data-ry="add" data-id="${c.id}"`)).join("") || "<p class='muted'>No more fighters in your Vault.</p>"}</div>
      <button class="btn gold block" data-ry="start" ${s.teams[0].length && s.teams[1].length ? "" : "disabled"}>START ROYALE</button>`;
  }

  function arena() {
    const score = t => `<div class="ry-score t${t}"><b>${names[t]}</b><div>${s.teams[t].map(id => `<i class="${s.out[t].has(id) ? "dead" : ""}"></i>`).join("")}</div></div>`;
    const side = t => { const c = find(s.active[t]); return `<div class="ry-fighter t${t}">${c ? `${avatar(c)}<b>${esc(c.name)}</b>` : "<div class='ry-q'>?</div><b>Choose</b>"}</div>`; };
    const last = s.log[s.log.length - 1];
    let action;
    if (over()) {
      const champ = left(0).length ? 0 : left(1).length ? 1 : null;
      action = `<div class="ry-win"><div>🏆</div><h2>${champ === null ? "DRAW" : `${names[champ]} WINS`}</h2>${champ === null ? "" : `<p>${left(champ).length} fighter(s) still standing</p>`}</div><button class="btn gold block" data-ry="reset">NEW ROYALE</button>`;
    } else {
      action = [0, 1].filter(t => !s.active[t]).map(t => `<div class="ry-team t${t} on"><h3>${names[t]}: send in a fighter</h3><div class="ry-slots">${left(t).map(id => find(id)).filter(Boolean).map(c => card(c, `data-ry="send" data-t="${t}" data-id="${c.id}"`)).join("")}</div></div>`).join("")
        || `<button class="btn gold block" data-ry="fight" ${s.busy ? "disabled" : ""}>${s.busy ? "THE AI IS JUDGING…" : `⚔ FIGHT BOUT ${s.log.length + 1}`}</button>`;
    }
    return `<div class="ry-scores">${score(0)}${score(1)}</div>
      <div class="ry-ring">${side(0)}<em>VS</em>${side(1)}</div>${action}
      ${last ? `<div class="card"><h3>Bout ${s.log.length}: ${esc(last.title)}</h3><details><summary>Read the battle</summary><p class="ry-text">${esc(last.report)}</p></details></div>` : ""}
      ${s.log.length > 1 ? `<div class="card">${s.log.map((b, i) => `<p>${i + 1}. ${esc(b.title)}</p>`).join("")}</div>` : ""}
      ${over() ? "" : `<button class="btn ghost block" data-ry="reset">Quit royale</button>`}`;
  }

  async function fight() {
    const game = s;
    const [a, b] = game.active.map(find);
    if (!a || !b) { toast("A fighter was deleted. Start a new royale."); return; }
    game.busy = true; refresh();
    try {
      const r = await api("/api/groq", { task: "battle", payload: {
        characterA: { ...a, imageUrl: undefined }, characterB: { ...b, imageUrl: undefined },
        conditions: { environment: "Neutral battlefield", knowledge: "Standard knowledge", preparation: "No preparation" }
      } });
      const name = text => String(text || "").replace(/Character A\b/g, () => a.name).replace(/Character B\b/g, () => b.name);
      const v = String(r.verdict || "");
      const winner = /character a wins/i.test(v) ? 0 : /character b wins/i.test(v) ? 1 : null;
      game.log.push({ title: winner === null ? `${a.name} and ${b.name}: no winner, both leave` : `${[a, b][winner].name} beat ${[a, b][1 - winner].name}`, report: tidy(name(r.report)) });
      for (const t of [0, 1]) if (t !== winner) { game.out[t].add(game.active[t]); game.active[t] = null; }
    } catch (e) { toast(e.message); }
    game.busy = false; refresh();
  }

  return {
    view() {
      if (!s || owner !== userId()) { s = fresh(); owner = userId(); }
      return `<div class="ry"><p class="eyebrow">LAST TEAM STANDING</p><h1>BATTLE ROYALE</h1>${s.started ? arena() : setup()}</div>`;
    },
    bind() {
      document.querySelectorAll("[data-ry]").forEach(el => el.onclick = () => {
        const { ry, id } = el.dataset, t = Number(el.dataset.t);
        if (ry === "fight") return fight();
        if (ry === "side") s.picking = t;
        if (ry === "add") {
          if (s.teams[s.picking].length >= 5) return toast("That team is full.");
          s.teams[s.picking].push(id);
        }
        if (ry === "remove") { s.teams[t] = s.teams[t].filter(x => x !== id); s.picking = t; }
        if (ry === "start") s.started = true;
        if (ry === "send") s.active[t] = id;
        if (ry === "reset") s = fresh();
        refresh();
      });
    }
  };
}
