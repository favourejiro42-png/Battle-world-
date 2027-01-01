// The Gauntlet: four warriors, then Lord Ruler Zen. Progress is saved on this phone.
import { cameoCard, miniCard, capped } from "./card.js";
import { arenaClash, setTheme } from "./arena.js";

const foe = (key, name, role, arena, s, abilities, description, clue) =>
  ({ gauntlet: true, key, name, role, arena, abilities, description, clue, universe: "The Gauntlet", imageUrl: `./assets/g-${key}.jpg`,
    stats: { power: s[0], strength: s[1], speed: s[2], durability: s[3] } });

const FOES = [
  foe("malakor", "Malakor", "The Brute", "Volcano", [95, 100, 78, 100], ["Solar-system strength: blows that can shatter a star system", "Solar-system durability", "Brute force"],
    "Overwhelming physical force and exceptional resilience.", "Zen's defensive runes are a key part of his protection."),
  foe("blur", "Blur", "The Speedster", "Neon city", [94, 82, 100, 85], ["Cosmic speed", "Cosmic reflexes"],
    "Cosmic speed, rapid engagement and overwhelming mobility.", "Zen's movement is tied to some of his rune systems."),
  foe("azrael", "Azrael", "The Trickster", "Frozen citadel", [96, 80, 93, 88], ["Illusion Dominion", "Shadow Replication", "Phantom Shift", "Cursed Mark", "Spatial Deception", "Mind Mirage", "Reality Misdirection"],
    "Deception, illusion and misdirection.", "What you see of Zen's magic may not show where his true power is."),
  foe("balor", "Balor", "The Mage", "Celestial ruins", [99, 85, 92, 95], ["Lords of Justice and Judgement", "Spellcraft", "Magical barriers", "Judgement energy"],
    "A mage with access to the Lords of Justice and Judgement.", "Zen's Lord's Rules are cast like spells, so they can be contested."),
  foe("zen", "Lord Ruler Zen", "Final Boss", "Void realm", [100, 100, 100, 100], ["Primordial Runes: older than the first universe", "Time Seal: can halt or rewind a moment inside his domain", "Undying Throne: reforms as long as one rune survives", "Soul Erasure", "Rune Sorcery", "Lord's Rules", "Soul Dominion", "Sovereign Assimilation", "Spellcraft", "Multiversal Authority", "Innate: regeneration, perception, magic resistance"],
    "An ancient being who ruled before the first universe was born and has outlived countless gods. A multiversal ruler far above every warrior in the Gauntlet. He already wields the powers of Malakor, Blur, Azrael and Balor together. He temporarily gains the powers of everyone he defeats, with no limit. His Rules can suppress, bind, reflect and strengthen within his domain.")
];

const PHASES = [
  { name: "Runes and Spells", arena: "Void realm", text: "Ancient runes shield him. His spells bend dimensions.", line: "Kneel, or be written out of existence." },
  { name: "Lord's Rules", arena: "Celestial ruins", text: "His domain obeys him. The Rules hit far harder.", line: "Here, even your strength needs my permission." },
  { name: "Soul Dominion", arena: "Volcano", text: "The underworld answers. He tears at souls and wields every absorbed power at once.", line: "Your soul was mine before you arrived." }
];
const TACTICS = {
  "Rush": "attack first and hard, strong against casters, risky against counters",
  "Defend": "guard and outlast, saving health, but slow to finish",
  "Bait": "feign an opening and counter, strong against aggressive or overconfident foes",
  "Analyse": "study first and strike a weakness, strong when clues are known"
};
const RULES = [
  ["Suppression", "one of your fighter's strongest abilities is weakened"],
  ["Binding", "your fighter's movement is restricted"],
  ["Reflection", "incoming energy attacks are redirected back"],
  ["Authority", "Zen's own abilities are strengthened"],
  ["Dominion", "the battlefield itself turns against your fighter"]
];

export function openGauntlet({ root, characters, uid, api, esc, toast }) {
  const key = `bw-gauntlet-${uid}`;
  let run = null;
  try { run = JSON.parse(localStorage.getItem(key)); } catch {}
  const save = () => { try { localStorage.setItem(key, JSON.stringify(run)); } catch {} };
  const draw = () => openGauntlet({ root, characters, uid, api, esc, toast });
  const mine = (id) => characters.find((c) => c.id === id);
  const picks = new Set();
  const grid = (list) => `<div class="g-grid">${list.map((c) => `<div data-pick="${c.id}">${miniCard(c, "", esc)}${run ? `<small>❤️ ${run.hp[c.id] ?? 100}%</small>` : ""}</div>`).join("")}</div>`;
  const page = (html) => { root.innerHTML = `<h2>⚔️ THE GAUNTLET</h2>${html}`; };
  const restart = () => { try { localStorage.removeItem(key); } catch {} draw(); };
  // Choose between min and max cards, then press the button.
  const chooser = (min, max, label, done) => {
    const go = root.querySelector("#g-go");
    root.querySelectorAll("[data-pick]").forEach((el) => el.onclick = () => {
      const id = el.dataset.pick;
      if (!picks.delete(id)) { if (picks.size >= max) return toast(`Pick up to ${max}.`); picks.add(id); }
      el.classList.toggle("on", picks.has(id));
      go.textContent = `${label} (${picks.size}/${max})`;
    });
    go.onclick = () => (picks.size < min ? toast(`Pick at least ${min}.`) : done([...picks]));
  };

  if (!run) {
    if (characters.length < 3) return page("<p>You need at least 3 characters in your Vault to enter.</p>");
    page(`<p>Bring 3 to 8 fighters. Damage stays with them, and a fighter who loses is gone for this run.</p>${grid(characters)}<button class="btn gold block" id="g-go">ENTER THE GAUNTLET</button>`);
    return chooser(3, 8, "ENTER THE GAUNTLET", (squad) => { run = { squad, hp: {}, out: [], taken: [], stage: 0, phase: 0, bossHp: 100, team: null, note: "" }; save(); draw(); });
  }

  const alive = run.squad.filter((id) => mine(id) && !run.out.includes(id));
  const won = run.stage >= FOES.length;
  const clues = FOES.slice(0, Math.min(run.stage, 4)).map((f) => `<li>${esc(f.clue)}</li>`).join("");
  const scout = clues ? `<div class="card"><b>🔍 What you know about Zen</b><ul>${clues}</ul></div>` : "";
  const end = '<button class="btn ghost block" id="g-new">START A NEW RUN</button>';
  const bindEnd = () => { root.querySelector("#g-new").onclick = restart; };
  if (won || !alive.length) {
    page(`<h3>${won ? "🏆 LORD RULER ZEN HAS FALLEN" : "☠️ YOUR FIGHTERS HAVE FALLEN"}</h3><p>${esc(run.note)}</p>${end}`);
    return bindEnd();
  }

  const boss = run.stage === 4;
  run.phase = run.phase || 0;
  const phase = PHASES[run.phase] || PHASES[2];
  // A new Rule is announced before each boss bout.
  if (boss && run.rule === undefined) { run.rule = Math.floor(Math.random() * RULES.length); save(); }
  const rule = RULES[run.rule] || RULES[0];
  setTheme(boss ? "zen" : null);
  const enemy = FOES[run.stage];
  if (boss && !run.team) {
    page(`${scout}<p>Choose up to 8 survivors to face Zen through three phases. Each phase takes two victories, and he heals when he wins. Anyone he beats, he absorbs.</p>${grid(alive.map(mine))}<button class="btn gold block" id="g-go">FACE ZEN</button>${end}`);
    bindEnd();
    return chooser(1, Math.min(8, alive.length), "FACE ZEN", (team) => { run.team = team; save(); draw(); });
  }
  const ready = boss ? run.team.filter((id) => alive.includes(id)) : alive;
  if (!ready.length) {
    page(`<h3>☠️ ZEN STANDS</h3><p>${esc(run.note)}</p>${end}`);
    return bindEnd();
  }
  page(`${run.note ? `<div class="card">${esc(run.note)}</div>` : ""}<p class="eyebrow">${boss ? `PHASE ${run.phase + 1} OF 3 · ZEN ${run.bossHp}%` : `WARRIOR ${run.stage + 1} OF 4`} · ${(boss ? phase.arena : enemy.arena).toUpperCase()}</p>${boss ? `<div class="card"><h3>${phase.name}</h3><p><i>“${phase.line}”</i></p><p>${phase.text}</p><p><b>📜 Rule of ${rule[0]}:</b> ${rule[1]}.</p></div><meter min="0" max="100" value="${run.bossHp}" style="width:100%"></meter>` : ""}${cameoCard(enemy, "", esc)}${scout}<div class="form-field"><label>🎯 Tactic</label><select id="g-tactic">${Object.entries(TACTICS).map(([k, v]) => `<option value="${k}">${k}: ${v}</option>`).join("")}</select></div><label class="card" style="display:block"><input type="checkbox" id="g-ult"> 💥 Use ultimate (first ability, once per run for each fighter)</label>${boss && run.taken.length ? `<div class="card"><b>⛓️ Captured by Zen (he is using their powers)</b><p>${run.taken.map((id) => esc(mine(id)?.name || "Fighter")).join(", ")}</p></div>` : ""}<p>Tap your fighter:</p>${grid(ready.map(mine))}${end}`);
  bindEnd();
  let busy = false;
  root.querySelectorAll("[data-pick]").forEach((el) => el.onclick = async () => {
    if (busy) return;
    busy = true;
    const c = capped(mine(el.dataset.pick));
    // Ability budget: four powers, and the first is the ultimate.
    const powers = [].concat(c.abilities || []).slice(0, 4);
    const tactic = root.querySelector("#g-tactic").value, ult = root.querySelector("#g-ult").checked;
    run.ult = run.ult || {};
    if (ult && (run.ult[c.id] || !powers.length)) { busy = false; return toast(powers.length ? `${c.name} already used their ultimate.` : `${c.name} has no abilities.`); }
    const dossier = (x) => Object.fromEntries(["name", "role", "universe", "description", "abilities", "feats", "weaknesses", "stats"].map((k) => [k, x?.[k] ?? ""]));
    try {
      const result = await arenaClash([c, enemy].map((x) => miniCard(x, "", esc)), [c.name, enemy.name], api("/api/groq", {
        task: "gauntlet",
        payload: {
          characterA: { ...dossier(c), abilities: ult ? powers : powers.slice(1), tactic: `${tactic}: ${TACTICS[tactic]}`, ultimateUsed: ult ? powers[0] : "none", health: run.hp[c.id] ?? 100 },
          characterB: { ...dossier(enemy), health: boss ? run.bossHp : 100, absorbed: boss ? [...FOES.slice(0, 4), ...run.taken.map(mine)].map(dossier) : [] },
          conditions: { arena: boss ? phase.arena : enemy.arena, bossPhase: boss ? `${phase.name}: ${phase.text}` : "", activeRule: boss ? `Rule of ${rule[0]}: ${rule[1]}` : "", finalBoss: boss, knownWeaknesses: boss ? FOES.slice(0, 4).map((f) => f.clue) : [] }
        }
      }), boss ? phase.arena : enemy.arena, boss ? "zen" : undefined);
      if (ult) run.ult[c.id] = true;
      const victory = /A wins/i.test(result.verdict);
      const story = String(result.report || "").replace(/Character A\b/g, () => c.name).replace(/Character B\b/g, () => enemy.name).slice(0, 900);
      const clamp = (n, low, high, other) => Math.max(low, Math.min(high, Math.round(Number(n)) || other));
      // Each boss phase has its own health bar.
      const nextPhase = () => { run.taken = []; run.phase++; run.bossHp = 100; if (run.phase >= PHASES.length) run.stage = 5; };
      if (victory) {
        run.hp[c.id] = clamp(result.winnerHealth, 1, Math.max(1, (run.hp[c.id] ?? 100) - (boss ? 50 : 20)), (run.hp[c.id] ?? 100) - (boss ? 55 : 35));
        if (boss) { run.bossHp -= 60; if (run.bossHp <= 0) nextPhase(); } else run.stage++;
      } else {
        run.out.push(c.id);
        if (boss) {
          run.taken.push(c.id);
          run.bossHp -= clamp(result.bossDamage, 0, 20, 5);
          if (run.bossHp <= 0) nextPhase();
          else run.bossHp = Math.min(100, run.bossHp + 15);
        }
      }
      if (boss) delete run.rule;
      run.note = `${victory ? `${c.name} beat ${enemy.name}.` : boss ? `Zen captured ${c.name}.` : `${c.name} fell to ${enemy.name}.`} ${story}`;
      save(); draw(); window.scrollTo(0, 0);
    } catch (error) { busy = false; toast(error.message || "The fight could not be judged."); }
  });
}
