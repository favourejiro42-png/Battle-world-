export const MATCH_OPTIONS = {
  arena: ["🏟️ Arena", ["Cosmic Arena", "Ruined city", "Dense forest", "Volcano", "Deep space", "Underwater", "Frozen wasteland", "Small cage"]],
  distance: ["📏 Starting distance", ["10 metres", "Face to face", "100 metres", "Hidden from each other"]],
  preparation: ["🧰 Preparation", ["None", "1 hour each", "1 week each"]],
  knowledge: ["🧠 Knowledge", ["Neither knows the other", "Both know each other", "Only reputations"]],
  mindset: ["🔥 Mindset", ["In character", "Bloodlusted", "Holding back", "Cold and tactical"]],
  winBy: ["🏆 Win by", ["Knockout or surrender", "Knockout only", "Ring out or knockout", "To the death"]],
  powers: ["⚡ Powers", ["All powers", "No transformations", "No weapons", "Hand to hand only"]]
};

export function optionsHtml(values = {}, keys = Object.keys(MATCH_OPTIONS), locked = false) {
  return keys.map((key) => {
    const [label, list] = MATCH_OPTIONS[key];
    return `<div class="form-field"><label>${label}</label><select data-opt="${key}" ${locked ? "disabled" : ""}>${list.map((v) => `<option${values[key] === v ? " selected" : ""}>${v}</option>`).join("")}</select></div>`;
  }).join("");
}

export const readOptions = (root) => Object.fromEntries([...root.querySelectorAll("[data-opt]")].map((s) => [s.dataset.opt, s.value]));
