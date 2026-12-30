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
  return `<div class="cameo-wrap"><div class="cameo">
    <div class="cm-art">${c.imageUrl ? `<img src="${esc(c.imageUrl)}" alt="">` : `<b>${esc((c.name || "?")[0])}</b>`}</div>
    <div class="cm-logo">BATTLE<br>WORLD</div><div class="cm-rarity">👑<br>${esc(c.rarity || "Mortal")}</div>
    <div class="cm-motto">POWER<br>BEYOND<br>LIMITS</div>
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
