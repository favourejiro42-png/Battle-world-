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

// The full card is one SVG drawn on a 1536×1024 sheet, so it keeps the same layout on every screen.
let uid = 0;
const wrap = (text, size, lines) => {
  const out = [""];
  for (const word of String(text).split(/\s+/)) {
    const last = out.length - 1;
    if (!out[last]) out[last] = word;
    else if (out[last].length + word.length < size) out[last] += " " + word;
    else out.push(word);
  }
  if (out.length > lines) { out.length = lines; out[lines - 1] += "…"; }
  return out;
};

// Class comes from what the profile says first, then from the stats.
export function classify(c) {
  const text = [c.name, c.role, c.universe, c.description, [].concat(c.abilities || []).join(" ")].join(" ");
  const values = STATS.map(([k]) => Number(c.stats?.[k]) || 0).filter(Boolean);
  const avg = values.length ? values.reduce((a, b) => a + b) / values.length : 0;
  if (/\b(sentinel|robot|android|automaton|mecha?)\b/i.test(text)) return "Sentinel";
  if (/\bdemi.?god/i.test(text)) return "Demigod";
  if (/\b(god|goddess|deity|godhood)\b/i.test(text)) return avg >= 80 ? "God" : "Demigod";
  if (/\bcelestial being\b|\ba celestial\b/i.test(text)) return "Celestial";
  if (/\b(mythical|mythic|dragon|phoenix|titan)\b/i.test(text)) return "Mythical";
  if (/\b(alien|extraterrestrial|martian|xeno)\b|from (the )?planet/i.test(text)) return "Alien";
  if (/\b(demon|devil)\b/i.test(text)) return "Demon";
  if (/\bmutant\b/i.test(text)) return "Mutant";
  if (avg >= 95) return "God";
  if (avg >= 92) return "Celestial";
  if (avg >= 90) return "Cosmic";
  if (avg >= 85) return "Mythical";
  if (/super.?soldier|enhanced|serum|superhuman/i.test(text) || avg >= 75) return "Superhuman";
  return "Mortal";
}

// Players' characters stop at 97. Only Gauntlet fighters may go higher.
export function capped(c) {
  if (c.gauntlet || !c.stats) return c;
  return { ...c, stats: Object.fromEntries(Object.entries(c.stats).map(([k, v]) => [k, Math.min(97, Number(v) || 0)])) };
}

export function cameoCard(c, id, esc) {
  c = capped(c);
  const n = ++uid;
  const values = STATS.map(([k]) => c.stats?.[k]);
  const level = values.every(Boolean) ? Math.min(99, Math.round(values.reduce((a, b) => a + b) / values.length)) : "?";
  const list = (Array.isArray(c.abilities) ? c.abilities : String(c.abilities || "").split(",")).map((x) => String(x).trim()).filter(Boolean).slice(0, 4);
  const rarity = classify(c).toUpperCase();
  const [title] = String(c.role || "Fighter").split(",");
  const type = String(c.type || grade(c.stats)[1]).toUpperCase();
  // Text that shrinks to fit instead of spilling out of its panel.
  const t = (x, y, size, text, o = {}) => {
    const fit = o.max && String(text).length * size * 0.55 > o.max ? ` textLength="${o.max}" lengthAdjust="spacingAndGlyphs"` : "";
    return `<text x="${x}" y="${y}" font-size="${size}" fill="${o.fill || "#fff"}" text-anchor="${o.anchor || "start"}" class="${o.cls || "xc-h"}"${fit}>${esc(String(text))}</text>`;
  };
  const panel = (d, stroke, fill = "#07050cee") => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="3"/>`;
  const bars = [["✊", "POWER", "#ff1f3d"], ["💪", "STRENGTH", "#ffb300"], ["🏃", "SPEED", "#19a7ff"], ["🛡️", "DURABILITY", "#d032ff"]];
  const rings = ["#ff2e93", "#b54cff", "#ffc52e", "#ff3347"];
  const icons = [[/absor|vortex|drain/i, "🌀"], [/space|reality|portal|teleport/i, "🌌"], [/fire|flame|heat|laser/i, "🔥"], [/ice|frost/i, "❄️"], [/lightning|electr|speed/i, "⚡"], [/shield|armou?r|defen|regen|heal/i, "🛡️"], [/god|divine|authority/i, "👑"], [/mind|psych/i, "🧠"], [/sword|blade|strike|slash/i, "⚔️"], [/strength|punch|fist/i, "✊"]];
  const art = "M52 62 L96 28 H690 L812 120 V890 L776 918 H84 L40 880 V100 Z";

  return `<div class="cameo-wrap"><svg class="xc" data-accent viewBox="0 0 1536 1024" role="img" aria-label="${esc(c.name || "Unnamed")} cameo card">
  <defs><clipPath id="xa${n}"><path d="${art}"/></clipPath>
    <linearGradient id="xb${n}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2a0614"/><stop offset=".5" stop-color="#05030a"/><stop offset="1" stop-color="#2b0a5c"/></linearGradient>
    <linearGradient id="xf${n}" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".92"/></linearGradient>
    <linearGradient id="xs${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#b9bccb"/><stop offset="1" stop-color="#f4f4fa"/></linearGradient></defs>
  <rect width="1536" height="1024" rx="26" fill="url(#xb${n})"/>
  <path d="M14 70 L70 14 H720 L770 44 H960 L990 10 H1470 L1522 62 V960 L1470 1012 H70 L14 956 Z" fill="none" stroke="#7b2cff" stroke-width="10"/>
  <path d="M14 320 V70 L70 14 H330 M1200 10 H1470 L1522 62 V300 M14 760 V956 L70 1012 H330" fill="none" stroke="url(#xs${n})" stroke-width="12"/>

  <g clip-path="url(#xa${n})"><rect x="40" y="28" width="772" height="890" fill="#1a0810"/>
    ${c.imageUrl ? `<image href="${esc(c.imageUrl)}" x="40" y="28" width="772" height="890" preserveAspectRatio="xMidYMin slice"/>` : t(426, 500, 300, (c.name || "?")[0], { anchor: "middle" })}
    <rect x="40" y="28" width="772" height="890" fill="url(#xf${n})"/></g>
  <path class="xc-glow" d="${art}" fill="none" style="stroke:var(--accent,#ff1f3d)" stroke-width="8"/>

  ${t(170, 138, 92, "👑", { anchor: "middle" })}
  ${panel("M52 172 L80 142 H262 L290 172 L262 188 H80 Z", "#ffc52e", "#1a0d02")}
  ${t(171, 180, 34, rarity, { anchor: "middle", fill: "#ffd23f", max: 190 })}

  <g class="xc-glow" style="stroke:var(--accent,#ff1f3d)" stroke-width="5" fill="#0b0610ee"><path d="M110 752 L160 690 H620 L668 752 L620 822 H160 Z"/></g>
  ${t(390, 778, 92, String(c.name || "Unnamed").toUpperCase(), { anchor: "middle", fill: `url(#xs${n})`, max: 470 })}
  ${t(390, 814, 34, title.toUpperCase(), { anchor: "middle", fill: "#ff3347", max: 440 })}
  ${c.quote ? t(390, 872, 27, `— “${c.quote}” —`, { anchor: "middle", cls: "xc-i", max: 700 }) : ""}

  ${panel("M978 58 L1008 20 H1458 L1492 58 L1458 98 H1008 Z", "#c9cbe0", "#14101f")}
  ${t(1233, 78, 56, "CAMEO CARD", { anchor: "middle", fill: `url(#xs${n})`, max: 410 })}
  ${t(850, 166, 44, "LV.")}${t(920, 170, 80, level, { fill: "#ffd23f" })}
  ${t(1096, 168, 56, "⭐")}${t(1166, 162, 38, "RANK:")}${t(1294, 162, 38, rarity, { fill: "#ffd23f", max: 200 })}

  ${panel("M836 226 L860 202 H1466 L1490 226 V500 L1466 522 H860 L836 500 Z", "#8d8fa8")}
  ${bars.map(([icon, label, colour], i) => {
    const y = 214 + i * 73, v = values[i] || 0;
    return `${t(902, y + 58, 52, icon, { anchor: "middle" })}${t(960, y + 40, 29, label)}<rect x="960" y="${y + 50}" width="388" height="17" fill="#23202e"/><rect x="960" y="${y + 50}" width="${3.88 * v}" height="17" fill="${colour}"/>${t(1440, y + 58, 52, values[i] || "–", { anchor: "end" })}`;
  }).join("")}

  ${panel("M836 556 H1490 V752 L1472 766 H854 L836 752 Z", "#7b2cff")}
  ${panel("M836 532 H1062 L1040 568 H836 Z", "#7b2cff", "#3b1690")}${t(874, 560, 31, "ABILITIES")}
  ${list.map((name, i) => {
    const x = 932 + i * 159;
    return `<circle cx="${x}" cy="632" r="48" fill="#12081d" stroke="${rings[i]}" stroke-width="6"/>${t(x, 652, 52, (icons.find(([re]) => re.test(name)) || [0, "✴️"])[1], { anchor: "middle" })}${wrap(name, 14, 2).map((line, j) => t(x, 710 + j * 24, 22, line, { anchor: "middle", max: 150, cls: "xc-b" })).join("")}`;
  }).join("") || t(1163, 665, 26, "No abilities recorded yet", { anchor: "middle", cls: "xc-b" })}

  ${panel("M836 778 H1490 V896 L1470 912 H856 L836 896 Z", "#7b2cff")}
  ${panel("M836 758 H1062 L1040 790 H836 Z", "#7b2cff", "#3b1690")}${t(868, 784, 30, "BIO")}
  ${wrap(c.description || "No biography recorded yet.", 58, 3).map((line, i) => t(872, 824 + i * 31, 25, line, { max: 590, cls: "xc-b" })).join("")}

  ${panel("M46 966 L80 928 H610 L640 966 L610 1002 H80 Z", "#8d8fa8")}
  ${t(98, 978, 28, "AFFILIATION:", { fill: "#ffd23f" })}${t(290, 982, 46, "🔰")}${t(354, 978, 32, String(c.universe || "Unknown").toUpperCase(), { fill: "#ffd23f", max: 250 })}
  ${panel("M656 966 L690 928 H1064 L1096 966 L1064 1002 H690 Z", "#8d8fa8")}
  ${t(690, 978, 28, c.type ? "TYPE:" : "CLASS:")}${t(792, 981, 46, "🔮")}${t(858, 978, 32, type, { fill: "#d05cff", max: 200 })}
  ${t(1295, 974, 52, "BATTLE WORLD", { anchor: "middle", fill: "#ffc52e", max: 310 })}
  ${t(1295, 998, 20, "FIGHT • SURVIVE • CONQUER", { anchor: "middle", max: 300 })}
</svg></div>`;
}

// Tap the card to see it full screen, sideways on an upright phone.
document.addEventListener("click", (e) => {
  const zoomed = e.target.closest(".xc-zoom");
  if (zoomed) return zoomed.remove();
  const card = e.target.closest(".xc");
  if (!card) return;
  const view = document.createElement("div");
  view.className = "xc-zoom";
  view.append(card.cloneNode(true));
  document.body.append(view);
});

export function miniCard(c, id, esc) {
  c = capped(c);
  const [rank] = grade(c.stats);
  return `<div class="mini" data-accent data-id="${esc(id || "")}">
    <div class="mini-art">${c.imageUrl ? `<img src="${esc(c.imageUrl)}" alt="">` : `<b>${esc((c.name || "?")[0])}</b>`}<span>${rank}</span></div>
    <div class="mini-name">${esc(c.name || "Unnamed")}<small style="display:block;color:#ffd23f">${classify(c)}</small></div>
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
  const card = /^(img|image)$/i.test(e.target.tagName) && e.target.closest("[data-accent]");
  if (!card) return;
  try { card.style.setProperty("--accent", accentOf(e.target)); } catch { /* cross-site image: keep default */ }
}, true);
