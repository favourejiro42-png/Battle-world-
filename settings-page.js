import { sendPasswordResetEmail, updateProfile } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

const read = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
const SIZES = { Small: 0.92, Normal: 1, Large: 1.12 };

export function applyFontSize() {
  const page = document.getElementById("page");
  if (page) page.style.zoom = SIZES[read("bw-font", "Normal")] || 1;
}
applyFontSize();

const panel = (icon, title, rows) => `<section class="set-panel"><h3>${icon} ${title}</h3>${rows}</section>`;
const row = (icon, label, control) => `<div class="set-row"><span>${icon}</span><b>${label}</b>${control}</div>`;
const toggle = (key, fallback = "1") => `<input type="checkbox" class="set-switch" data-pref="${key}" ${read(key, fallback) === "1" ? "checked" : ""}>`;
const button = (id, text) => `<button type="button" class="set-btn" id="${id}">${text}</button>`;

export function settingsPage(user, photo, esc) {
  const byPassword = user?.providerData?.some((p) => p.providerId === "password");
  return `<div class="set-hero"><h1>SETTINGS &<span>ACCOUNT MANAGEMENT</span></h1><p>Control your account. Personalize your experience.</p></div>
  ${panel("👤", "Account Settings", `<div class="set-me"><img src="${esc(photo || "./assets/icon.jpg")}" alt=""><div><h4>${esc(user?.displayName || "Arena Explorer")}</h4><small>${esc(user?.email || "")}</small><br>${button("set-edit", "✎ Edit name")} ${button("set-photo", "Change photo")}</div></div>`)}
  ${panel("🛡️", "Security", row("🔒", "Change password", byPassword ? button("set-pass", "Email me a link") : "<small>Managed by Google</small>"))}
  ${panel("☰", "Preferences",
    row("▶️", "Battle animation", toggle("bw-anim")) + row("🔊", "Sound effects", toggle("bw-sfx")) + row("🎵", "Music", toggle("bw-music")) +
    row("Aa", "Font size", `<select id="set-font">${Object.keys(SIZES).map((s) => `<option${read("bw-font", "Normal") === s ? " selected" : ""}>${s}</option>`).join("")}</select>`))}
  ${panel("🗂️", "Data", row("🧹", "Clear cache", button("set-clear", "Clear")))}
  ${panel("ℹ️", "About Battle World", row("🔄", `Version <span id="set-version"></span>`, button("set-update", "Check for updates")))}
  <button class="btn danger block" id="sign-out">SIGN OUT</button>`;
}

export function bindSettings({ user, go, toast, modal, closeModal }) {
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  document.querySelectorAll("[data-pref]").forEach((box) => box.onchange = () => {
    write(box.dataset.pref, box.checked ? "1" : "0");
    if (box.dataset.pref === "bw-music") document.dispatchEvent(new Event("bw-music"));
  });
  const font = document.getElementById("set-font");
  if (font) font.onchange = () => { write("bw-font", font.value); applyFontSize(); };
  on("set-photo", () => go("profile"));
  on("set-edit", () => {
    modal(`<h3>Edit name</h3><div class="form-field"><input id="set-name" maxlength="30"></div><button class="btn gold block" id="set-save">SAVE</button><button class="btn ghost block" id="set-cancel">CANCEL</button>`);
    document.getElementById("set-name").value = user.displayName || "";
    on("set-cancel", closeModal);
    on("set-save", async () => {
      const name = document.getElementById("set-name").value.trim();
      if (!name) return toast("Enter a name.");
      try { await updateProfile(user, { displayName: name }); closeModal(); go("settings"); toast("Name saved."); }
      catch { toast("Could not save your name."); }
    });
  });
  on("set-pass", async () => {
    try { await sendPasswordResetEmail(user.auth, user.email); toast("Check your email for the password link."); }
    catch { toast("Could not send the email. Try again later."); }
  });
  on("set-clear", async () => {
    try { await Promise.all((await caches.keys()).map((k) => caches.delete(k))); location.reload(); }
    catch { toast("Could not clear the cache."); }
  });
  on("set-update", async () => {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      await reg.update();
      if (reg.installing || reg.waiting) { toast("Update found. Restarting…"); setTimeout(() => location.reload(), 1500); }
      else toast("You have the latest version.");
    } catch { toast("Could not check for updates."); }
  });
  globalThis.caches?.keys().then((keys) => {
    const found = keys.find((k) => k.startsWith("battle-world-")), el = document.getElementById("set-version");
    if (found && el) el.textContent = found.replace("battle-world-", "");
  });
}
