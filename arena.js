// Music, and the volcano arena shown while the AI judges a fight.
const track = (src) => Object.assign(new Audio(src), { loop: true, preload: "none", volume: 0.55 });
const home = track("./assets/home.m4a");
// Each arena: picture, music, particle style. The ice arena has no track of its own yet.
export const ARENAS = {
  "Volcano": ["volcano", "inferno", "ember"],
  "Frozen citadel": ["ice", "void", "snow"],
  "Celestial ruins": ["celestial", "celestial", "spark"],
  "Void realm": ["void", "void", "stars"],
  "Neon city": ["neon", "neon", "rain"]
};
const tracks = Object.fromEntries(["inferno", "celestial", "void", "neon", "zen"].map((n) => [n, track(`./assets/${n}.m4a`)]));
let current = home, muted = false;
try { muted = localStorage.getItem("bw-muted") === "1"; } catch {}

function sync() {
  for (const t of [home, ...Object.values(tracks)]) if (t !== current || muted || document.hidden) t.pause();
  if (!muted && !document.hidden && current.paused) current.play().catch(() => {});
}
// Phones only allow sound after a tap.
document.addEventListener("click", sync);
document.addEventListener("visibilitychange", sync);
const mute = document.createElement("button");
mute.type = "button"; mute.className = "mute-btn"; mute.setAttribute("aria-label", "Music on or off");
mute.textContent = muted ? "🔇" : "🔊";
mute.onclick = () => {
  muted = !muted; mute.textContent = muted ? "🔇" : "🔊";
  try { localStorage.setItem("bw-muted", muted ? "1" : "0"); localStorage.setItem("bw-music", muted ? "0" : "1"); } catch {}
  sync();
};
document.body.append(mute);

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// Background music: the home theme unless a screen asks for another.
let base = home;
export function setTheme(name) { base = tracks[name] || home; current = base; sync(); }
const pref = (key) => { try { return localStorage.getItem(key) !== "0"; } catch { return true; } };
// The Music switch in Settings and the speaker button share one setting.
document.addEventListener("bw-music", () => { muted = !pref("bw-music"); try { localStorage.setItem("bw-muted", muted ? "1" : "0"); } catch {} mute.textContent = muted ? "🔇" : "🔊"; sync(); });
function boom() {
  try {
    const ctx = new AudioContext(), osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = "sawtooth"; osc.frequency.setValueAtTime(160, ctx.currentTime); osc.frequency.exponentialRampToValueAtTime(30, ctx.currentTime + 0.8);
    gain.gain.setValueAtTime(0.5, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.9);
    osc.connect(gain).connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.9);
    osc.onended = () => ctx.close();
  } catch {}
}

export async function arenaClash(cardsHtml, names, work, arena, theme) {
  if (!pref("bw-anim")) return work;
  const [picture, music, fx] = ARENAS[arena] || ARENAS.Volcano;
  const el = document.createElement("div");
  el.className = `arena fx-${fx}`;
  el.innerHTML = `<div class="arena-stage" style="background-image:url(./assets/${picture}.jpg)">${"<i></i>".repeat(24)}
    <div class="arena-fight"><div class="arena-card left">${cardsHtml[0]}</div>
    <div class="arena-orb"><img src="./assets/orb.jpg" alt=""></div>
    <div class="arena-card right">${cardsHtml[1]}</div></div>
    <div class="arena-result" aria-live="polite">THE CLASH…</div></div>`;
  el.querySelectorAll("i").forEach((p) => { p.style.left = `${Math.random() * 100}%`; p.style.animationDelay = `${-Math.random() * 5}s`; });
  document.body.append(el);
  el.append(mute);
  current = tracks[theme || music]; if (current !== base) current.currentTime = 0; sync();
  const leave = () => { document.body.append(mute); el.remove(); current = base; sync(); };
  try {
    const [result] = await Promise.all([work, wait(6000)]);
    const verdict = String(result.verdict || "");
    const winner = /A wins/i.test(verdict) ? 0 : /B wins/i.test(verdict) ? 1 : -1;
    el.classList.add("burst", winner === 0 ? "left-wins" : winner === 1 ? "right-wins" : "no-winner");
    if (pref("bw-sfx")) boom();
    await wait(1600);
    const box = el.querySelector(".arena-result");
    box.textContent = winner < 0 ? (verdict || "No winner").toUpperCase() : `🏆 ${names[winner]} WINS`;
    const go = Object.assign(document.createElement("button"), { type: "button", className: "btn gold", textContent: "SEE THE BREAKDOWN" });
    box.append(go);
    await new Promise((done) => (go.onclick = done));
    leave();
    return result;
  } catch (error) {
    leave();
    throw error;
  }
}
