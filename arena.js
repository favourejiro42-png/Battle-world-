// Music, and the volcano arena shown while the AI judges a fight.
const track = (src) => Object.assign(new Audio(src), { loop: true, preload: "none", volume: 0.55 });
const home = track("./assets/home.m4a"), inferno = track("./assets/inferno.m4a");
let current = home, muted = false;
try { muted = localStorage.getItem("bw-muted") === "1"; } catch {}

function sync() {
  for (const t of [home, inferno]) if (t !== current || muted || document.hidden) t.pause();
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
  try { localStorage.setItem("bw-muted", muted ? "1" : "0"); } catch {}
};
document.body.append(mute);

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export async function arenaClash(cardsHtml, names, work) {
  const el = document.createElement("div");
  el.className = "arena";
  el.innerHTML = `<div class="arena-stage">${"<i></i>".repeat(24)}
    <div class="arena-fight"><div class="arena-card left">${cardsHtml[0]}</div>
    <div class="arena-orb"><img src="./assets/orb.jpg" alt=""></div>
    <div class="arena-card right">${cardsHtml[1]}</div></div>
    <div class="arena-result" aria-live="polite">THE CLASH…</div></div>`;
  el.querySelectorAll("i").forEach((p) => { p.style.left = `${Math.random() * 100}%`; p.style.animationDelay = `${-Math.random() * 5}s`; });
  document.body.append(el);
  current = inferno; inferno.currentTime = 0; sync();
  const leave = () => { el.remove(); current = home; sync(); };
  try {
    const [result] = await Promise.all([work, wait(6000)]);
    const verdict = String(result.verdict || "");
    const winner = /A wins/i.test(verdict) ? 0 : /B wins/i.test(verdict) ? 1 : -1;
    el.classList.add("burst", winner === 0 ? "left-wins" : winner === 1 ? "right-wins" : "no-winner");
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
