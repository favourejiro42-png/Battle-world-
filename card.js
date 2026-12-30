// Cameo Card: a character's official profile and power-ranking card.
export const STATS = [["power", "Power level", "🔥"], ["strength", "Strength", "✊"], ["speed", "Speed", "⚡"], ["durability", "Durability", "🛡️"]];
function grade(stats) {
  const v = STATS.map(([k]) => stats?.[k]);
  if (v.some(x => !x)) return ["?", "Unrated"];
  const avg = v.reduce((a, b) => a + b) / v.length;
  return [[95, "S+", "Top tier"], [88, "S", "Elite"], [78, "A", "High tier"], [65, "B", "Mid tier"], [50, "C", "Rising"], [0, "D", "Rookie"]]
    .find(g => avg >= g[0]).slice(1);
}

export function cameoCard(c, id, esc) {
  const [rank, tier] = grade(c.stats);
  return `<div class="cameo-wrap"><div class="cameo" data-accent>
    <div class="cm-art">${c.imageUrl ? `<img src="${esc(c.imageUrl)}" alt="">` : `<b>${esc((c.name || "?")[0])}</b>`}</div>
    <div class="cm-logo">BATTLE<br>WORLD</div><div class="cm-rarity">👑<br>${esc(c.rarity || "Mortal")}</div>
    <div class="cm-grade"><small>RANK</small><b>${rank}</b></div>
    <div class="cm-body">
      <div class="cm-name">${esc(c.name || "Unnamed")}</div>
      <div class="cm-title">${esc(c.role || c.universe || "Fighter")}</div>
      <div class="cm-code">BW-${esc(String(id || "").slice(-4).toUpperCase())}</div>
      <div class="cm-box"><h5>ESSENCE</h5><p>${esc(c.description || "No essence recorded yet.")}</p></div>
      <div class="cm-box"><h5 class="mid">COMBAT STATISTICS</h5>${STATS.map(([k, label, icon]) => `<div class="cm-stat"><span>${icon}</span><span>${label.toUpperCase()}</span><i><u style="width:${c.stats?.[k] || 0}%"></u></i><em><b>${c.stats?.[k] || "–"}</b>/100</em></div>`).join("")}</div>
      <div class="cm-foot"><div>GLOBAL RANK<b data-global="${esc(id || "")}">Unranked</b></div><span>✴</span><div>CLASSIFICATION<b class="red">${tier.toUpperCase()}</b></div></div>
      <div class="cm-db">BATTLE WORLD • CHARACTER DATABASE</div>
    </div></div></div>`;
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
