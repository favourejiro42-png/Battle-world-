// Cameo Card: a character's official profile and power-ranking card.
export const STATS = [["power", "Power level", "🔥"], ["strength", "Strength", "✊"], ["speed", "Speed", "⚡"], ["durability", "Durability", "🛡️"]];
function grade(stats) {
  const v = STATS.map(([k]) => stats?.[k]);
  if (v.some(x => !x)) return ["?", "Unrated"];
  const avg = v.reduce((a, b) => a + b) / v.length;
  return [[95, "S+", "Top tier"], [88, "S", "Elite"], [78, "A", "High tier"], [65, "B", "Mid tier"], [50, "C", "Rising"], [0, "D", "Rookie"]]
    .find(g => avg >= g[0]).slice(1);
}

const ICONS = [[/absor|vortex|drain/i, "🌀"], [/teleport|space|reality|portal/i, "🌌"], [/fire|flame|heat|laser/i, "🔥"], [/ice|frost/i, "❄️"], [/lightning|electr|speed/i, "⚡"], [/shield|armou?r|defen|regen|heal/i, "🛡️"], [/god|divine|royal|authority/i, "👑"], [/mind|psych|tele/i, "🧠"], [/sword|blade|strike|slash/i, "⚔️"], [/strength|punch|fist/i, "✊"]];

export function cameoCard(c, id, esc) {
  const [rank, tier] = grade(c.stats);
  const values = STATS.map(([k]) => c.stats?.[k]);
  const level = values.every(Boolean) ? Math.min(99, Math.round(values.reduce((a, b) => a + b) / values.length)) : "?";
  const list = (Array.isArray(c.abilities) ? c.abilities : String(c.abilities || "").split(",")).map((x) => String(x).trim()).filter(Boolean).slice(0, 4);
  return `<div class="cameo-wrap"><div class="pc" data-accent>
    <div class="pc-head">CAMEO CARD</div>
    <div class="pc-art">${c.imageUrl ? `<img src="${esc(c.imageUrl)}" alt="">` : `<b>${esc((c.name || "?")[0])}</b>`}
      <div class="pc-rarity">👑<span>${esc(c.rarity || "Mortal")}</span></div>
      <div class="pc-plate"><div class="pc-name">${esc(c.name || "Unnamed")}</div><div class="pc-title">${esc(c.role || "Fighter")}</div></div></div>
    ${c.quote ? `<p class="pc-quote">“${esc(c.quote)}”</p>` : ""}
    <div class="pc-level"><span>LV. <b>${level}</b></span><span>⭐ RANK: <b>${rank}</b></span></div>
    <div class="pc-box">${STATS.map(([k, label, icon]) => `<div class="pc-stat ${k}"><span>${icon}</span><div><small>${label === "Power level" ? "POWER" : label.toUpperCase()}</small><i><u style="width:${c.stats?.[k] || 0}%"></u></i></div><b>${c.stats?.[k] || "–"}</b></div>`).join("")}</div>
    ${list.length ? `<h5>ABILITIES</h5><div class="pc-box pc-abil">${list.map((x) => `<div><span>${(ICONS.find(([re]) => re.test(x)) || [0, "✴️"])[1]}</span><small>${esc(x)}</small></div>`).join("")}</div>` : ""}
    <h5>BIO</h5><div class="pc-box pc-bio">${esc(c.description || "No biography recorded yet.")}</div>
    <div class="pc-foot"><div>AFFILIATION<b>${esc(c.universe || "Unknown")}</b></div><div>CLASS<b>${tier}</b></div><div>GLOBAL RANK<b data-global="${esc(id || "")}">Unranked</b></div></div>
    <div class="pc-brand">BATTLE WORLD<small>FIGHT • SURVIVE • CONQUER</small></div>
  </div></div>`;
}

export function miniCard(c, id, esc) {
  const [rank] = grade(c.stats);
  return `<div class="mini" data-accent data-id="${esc(id || "")}">
    <div class="mini-art">${c.imageUrl ? `<img src="${esc(c.imageUrl)}" alt="">` : `<b>${esc((c.name || "?")[0])}</b>`}<span>${rank}</span></div>
    <div class="mini-name">${esc(c.name || "Unnamed")}</div>
    ${STATS.map(([k, label, icon]) => `<div class="mini-stat" title="${label}">${icon}<i><u style="width:${c.stats?.[k] || 0}%"></u></i><b>${c.stats?.[k] || "–"}</b></div>`).join("")}
  </div>`;
}

// Tint each card with the strongest colour in its own picture.
function accentOf(img) {
  const c = document.createElement("canvas"); c.width = c.height = 32;
  const x = c.getContext("2d"); x.drawImage(img, 0, 0, 32, 32);
  const d = x.getImageData(0, 0, 32, 32).data, bins = Array.from({ length: 24 }, () => [0, 0]);
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b] = [d[i], d[i + 1], d[i + 2]], max = Math.max(r, g, b), n = max - Math.min(r, g, b);
    if (n < 20) continue;
    const h = ((max === r ? (g - b) / n : max === g ? 2 + (b - r) / n : 4 + (r - g) / n) * 60 + 360) % 360;
    const w = (n / max) * n, bin = bins[Math.floor(h / 15)];
    bin[0] += w; bin[1] += h * w;
  }
  const [w, sum] = bins.sort((a, b) => b[0] - a[0])[0];
  return w ? `hsl(${Math.round(sum / w)} 75% 55%)` : "hsl(220 12% 62%)";
}
document.addEventListener("load", e => {
  const card = e.target.tagName === "IMG" && e.target.closest("[data-accent]");
  if (!card) return;
  try { card.style.setProperty("--accent", accentOf(e.target)); } catch { /* cross-site image: keep default */ }
}, true);
