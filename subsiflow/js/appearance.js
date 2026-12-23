/* ==========================================================
   SubsiFlow - appearance.js : change how the app looks (every role)
   Themes, colours, background image / wallpapers, effect layers,
   intensity and card transparency. Changes show instantly on this page
   and are remembered in this browser only (localStorage).
   ========================================================== */

import { requireRole } from "./auth.js";
import {
  renderShell, showToast, loadAppearance, saveAppearance, resetAppearance,
  DEFAULT_APPEARANCE, WALL_NAMES, wallpaperUrl
} from "./common.js";
import { el } from "./utils.js";

const { profile } = await requireRole(["admin", "teacher", "student"]);
renderShell({ active: "appearance", title: "Appearance", profile });

const $ = id => document.getElementById(id);
const cfg = loadAppearance();

const PRESETS = [
  { id: "nova",     name: "Nova",      c1: "#22d3ee", c2: "#8b5cf6", c3: "#ec4899", a1: "#22d3ee", a2: "#8b5cf6", baseDark: "#060a14", baseLight: "#eef3fb" },
  { id: "space",    name: "Deep Space", c1: "#6366f1", c2: "#a855f7", c3: "#38bdf8", a1: "#818cf8", a2: "#c084fc", baseDark: "#04040f", baseLight: "#eceefb" },
  { id: "ocean",    name: "Ocean",     c1: "#0ea5e9", c2: "#14b8a6", c3: "#3b82f6", a1: "#38bdf8", a2: "#2dd4bf", baseDark: "#04111c", baseLight: "#e9f6fb" },
  { id: "sunset",   name: "Sunset",    c1: "#f97316", c2: "#ec4899", c3: "#facc15", a1: "#fb923c", a2: "#f472b6", baseDark: "#150a10", baseLight: "#fff3ec" },
  { id: "forest",   name: "Forest",    c1: "#22c55e", c2: "#14b8a6", c3: "#a3e635", a1: "#4ade80", a2: "#2dd4bf", baseDark: "#050f0a", baseLight: "#eefaf1" },
  { id: "rose",     name: "Rose",      c1: "#f43f5e", c2: "#a855f7", c3: "#fb7185", a1: "#fb7185", a2: "#c084fc", baseDark: "#14060c", baseLight: "#fff0f3" },
  { id: "gold",     name: "Gold",      c1: "#f59e0b", c2: "#eab308", c3: "#fb923c", a1: "#fbbf24", a2: "#f59e0b", baseDark: "#100c03", baseLight: "#fff8e6" },
  { id: "graphite", name: "Graphite",  c1: "#94a3b8", c2: "#64748b", c3: "#cbd5e1", a1: "#cbd5e1", a2: "#94a3b8", baseDark: "#0b0d10", baseLight: "#f1f3f6" }
];
const COLOURS = [
  ["c1", "Glow 1"], ["c2", "Glow 2"], ["c3", "Glow 3"], ["a1", "Accent"], ["a2", "Accent 2"],
  ["baseDark", "Dark base"], ["baseLight", "Light base"]
];
const LAYERS = [
  ["lights", "Aurora lights"], ["ribbons", "Northern-lights ribbons"], ["stars", "Stars"], ["bubbles", "Bubbles"],
  ["shapes", "Floating shapes"], ["waves", "Waves"], ["radar", "Radar and sonar"], ["beams", "Light beams"],
  ["particles", "Particle network"], ["comets", "Comets"], ["rain", "Falling code"],
  ["interactive", "Cursor trail and click rings"], ["cursor", "Cursor glow"],
  ["grid", "Grid"], ["scan", "Scanline"], ["grain", "Film grain"], ["vignette", "Vignette"]
];

/* ---------- saving ---------- */
function persist() {
  saveAppearance(cfg).catch(() => showToast("The change is visible, but this browser's storage is full so it can't be remembered. Try a smaller image.", "error"));
}
function change(patch, custom = true) {
  Object.assign(cfg, patch);
  if (custom) cfg.preset = "custom";
  persist();
  sync();
}

/* ---------- build the controls ---------- */
const tileBg = p => `linear-gradient(135deg, ${p.baseDark}, color-mix(in srgb, ${p.c1} 45%, ${p.baseDark}) 55%, color-mix(in srgb, ${p.c2} 60%, ${p.baseDark}))`;

$("presetGrid").replaceChildren(...PRESETS.map(p => el("button", {
  type: "button", class: "preset", style: "background:" + tileBg(p), "data-id": p.id, "aria-pressed": "false",
  onclick: () => change({ preset: p.id, c1: p.c1, c2: p.c2, c3: p.c3, a1: p.a1, a2: p.a2, baseDark: p.baseDark, baseLight: p.baseLight }, false)
}, el("span", { class: "dots" }, [p.c1, p.c2, p.c3].map(c => el("i", { style: "background:" + c }))), el("span", {}, p.name))));

$("colorGrid").replaceChildren(...COLOURS.map(([key, label]) => el("label", { class: "swatch" },
  el("input", { type: "color", id: "col-" + key, value: cfg[key], oninput: e => change({ [key]: e.target.value }) }),
  el("span", {}, label))));

$("wallGrid").replaceChildren(
  el("button", { type: "button", class: "wall none", "data-id": "", "aria-pressed": "false", onclick: () => change({ wall: null, image: null }, false) }, el("span", {}, "None")),
  ...Object.entries(WALL_NAMES).map(([id, name]) => el("button", {
    type: "button", class: "wall", "data-id": id, "aria-pressed": "false",
    style: `background-image:${wallpaperUrl(id)}`, onclick: () => change({ wall: id, image: null }, false)
  }, el("span", {}, name))));

$("layerGrid").replaceChildren(...LAYERS.map(([id, label]) => el("label", { class: "switch" },
  el("span", {}, label),
  el("input", { type: "checkbox", "data-layer": id, onchange: e => {
    const hide = new Set(cfg.hide || []);
    if (e.target.checked) hide.delete(id); else hide.add(id);
    change({ hide: [...hide] }, false);
  } }))));

/* ---------- own picture ---------- */
async function shrink(file) {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file.");
  const bitmap = await createImageBitmap(file);
  let max = 1600, quality = .82;
  for (let i = 0; i < 4; i++) {
    const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * k); canvas.height = Math.round(bitmap.height * k);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/jpeg", quality);
    if (url.length < 1500000) return url;
    max *= .75; quality -= .1;
  }
  throw new Error("That image is too large. Try a smaller one.");
}
$("imgFile").addEventListener("change", async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try { change({ image: await shrink(file), wall: null }, false); showToast("Background image set.", "success"); }
  catch (err) { showToast(err.message || "Couldn't read that image.", "error"); }
});
$("imgClear").addEventListener("click", () => change({ image: null, wall: null }, false));

/* ---------- sliders ---------- */
const slider = (id, key, unit = "") => $(id).addEventListener("input", e => change({ [key]: Number(e.target.value) }, false));
slider("dim", "dim"); slider("blur", "blur"); slider("intensity", "intensity"); slider("cardOp", "cardOp");

/* ---------- surprise me + reset ---------- */
const hsl = (h, s, l) => {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return "#" + [f(0), f(8), f(4)].map(v => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
};
$("randomBtn").addEventListener("click", () => {
  const h = Math.random() * 360, h2 = (h + 50 + Math.random() * 110) % 360, h3 = (h + 170 + Math.random() * 60) % 360;
  change({ c1: hsl(h, 82, 55), c2: hsl(h2, 78, 58), c3: hsl(h3, 80, 60), a1: hsl(h, 85, 62), a2: hsl(h2, 80, 64),
           baseDark: hsl(h, 55, 5), baseLight: hsl(h, 70, 95), preset: "custom" }, false);
});
$("resetBtn").addEventListener("click", () => {
  resetAppearance();
  Object.assign(cfg, structuredClone(DEFAULT_APPEARANCE));
  sync();
  showToast("Appearance reset to the default.", "success");
});

/* ---------- keep the controls in step with the settings ---------- */
function sync() {
  document.querySelectorAll(".preset").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.id === cfg.preset)));
  COLOURS.forEach(([key]) => { $("col-" + key).value = cfg[key]; });
  document.querySelectorAll(".wall").forEach(b => b.setAttribute("aria-pressed", String(!cfg.image && (b.dataset.id || null) === (cfg.wall || null))));
  document.querySelectorAll("[data-layer]").forEach(c => { c.checked = !(cfg.hide || []).includes(c.dataset.layer); });
  const preview = $("imgPreview");
  preview.hidden = !cfg.image;
  if (cfg.image) preview.src = cfg.image;
  $("imgClear").hidden = !(cfg.image || cfg.wall);

  const cardDefault = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--card-op-def")) || 62;
  const values = { dim: [cfg.dim, "%"], blur: [cfg.blur, "px"], intensity: [cfg.intensity, "%"], cardOp: [cfg.cardOp ?? cardDefault, "%"] };
  for (const [id, [value, unit]] of Object.entries(values)) { $(id).value = value; $(id + "Out").textContent = value + unit; }
  const hasPicture = Boolean(cfg.image || cfg.wall);
  $("dim").disabled = $("blur").disabled = !hasPicture;
}
document.addEventListener("themechange", () => setTimeout(sync, 0));
sync();
