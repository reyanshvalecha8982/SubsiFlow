/* ==========================================================
   SubsiFlow - common.js
   Shared by every page: roles, login names, dates, toasts,
   confirm dialogs, error messages and the page shell (sidebar).
   ========================================================== */

import { el } from "./utils.js";

/* ---------- roles + login names ---------- */
export const ROLE_HOME = { admin: "admin.html", teacher: "teacher.html", student: "student.html" };

/** Usernames (no "@") are turned into this fake email domain for Firebase Authentication.
 *  IMPORTANT: if you already have users, set this to the domain you see next to their
 *  usernames in Firebase console > Authentication > Users. */
export const LOGIN_DOMAIN = "subsiflow.app";

export function toEmail(identifier) {
  const v = String(identifier || "").trim().toLowerCase();
  return v.includes("@") ? v : v + "@" + LOGIN_DOMAIN;
}

/* ---------- dates ---------- */
export function todayISO() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
export function formatLongDate(d = new Date()) {
  return d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
export function formatISODate(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}
/** Firestore Timestamp -> "17 Dec, 10:30". A just-written serverTimestamp is still null locally. */
export function formatTimestamp(ts) {
  if (!ts || typeof ts.toDate !== "function") return "just now";
  return ts.toDate().toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

/* ---------- messages ---------- */
const MESSAGES = {
  "auth/invalid-credential": "Wrong username/email or password.",
  "auth/wrong-password": "Wrong username/email or password.",
  "auth/user-not-found": "Wrong username/email or password.",
  "auth/invalid-email": "That email address looks invalid.",
  "auth/user-disabled": "This account has been disabled.",
  "auth/too-many-requests": "Too many attempts. Wait a few minutes and try again.",
  "auth/network-request-failed": "No internet connection.",
  "auth/email-already-in-use": "That username/email is already taken.",
  "auth/weak-password": "The password is too weak (use at least 8 characters).",
  "app/no-profile": "Your account isn't set up yet, or it has been deactivated. Contact the administrator.",
  "app/duplicate-id": "That Teacher ID is already in use.",
  "permission-denied": "You don't have permission to do that. Check that the Firestore rules are published.",
  "unavailable": "Can't reach the database. Check your internet connection.",
  "failed-precondition": "The database needs an index for this query. Open the browser console for a link to create it."
};

export function friendlyAuthError(err) {
  const code = (err && err.code) || "";
  if (MESSAGES[code]) return MESSAGES[code];
  if (code.startsWith("app/") && err.message) return err.message;
  return (err && err.message) || "Something went wrong. Please try again.";
}
export const describeError = friendlyAuthError;

/* ---------- toasts + confirm ---------- */
const TOAST_ICONS = {
  success: '<svg viewBox="0 0 24 24"><path class="draw" d="M5 12.5l4.2 4.2L19 7"/></svg>',
  error: '<svg viewBox="0 0 24 24"><path class="draw" d="M6 6l12 12M18 6L6 18"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5h.01"/></svg>'
};

export function showToast(message, type = "info") {
  let host = document.getElementById("toastHost");
  if (!host) {
    host = el("div", { id: "toastHost", class: "toast-host", "aria-live": "polite" });
    document.body.appendChild(host);
  }
  const icon = document.createElement("span");
  icon.className = "toast-icon";
  icon.innerHTML = TOAST_ICONS[type] || TOAST_ICONS.info;       // fixed, trusted markup (no user text)
  const toast = el("div", { class: "toast toast-" + type }, icon, el("span", { class: "toast-text" }, message), el("span", { class: "toast-bar" }));
  host.appendChild(toast);
  if (type === "success") requestAnimationFrame(() => { const r = icon.getBoundingClientRect(); sparkBurst(r.left + r.width / 2, r.top + r.height / 2); });
  setTimeout(() => { toast.classList.add("toast-out"); setTimeout(() => toast.remove(), 320); }, 3900);
}

export function confirmDialog(message, { confirmText = "Confirm", danger = false } = {}) {
  return new Promise(resolve => {
    const dlg = el("dialog", { class: "confirm-dialog" },
      el("p", {}, message),
      el("div", { class: "dialog-actions" },
        el("button", { type: "button", class: "btn btn-secondary", onclick: () => dlg.close("cancel") }, "Cancel"),
        el("button", { type: "button", class: "btn" + (danger ? " btn-danger" : ""), onclick: () => dlg.close("ok") }, confirmText)));
    dlg.addEventListener("close", () => { resolve(dlg.returnValue === "ok"); setTimeout(() => dlg.remove(), 340); });
    document.body.appendChild(dlg);
    dlg.showModal();
  });
}

/* ---------- page shell (sidebar, title, mobile menu) ---------- */
const NAV = {
  admin: [
    { key: "dashboard", href: "admin.html", label: "Dashboard" },
    { key: "substitutions", href: "substitutions.html", label: "Substitutions" },
    { key: "absences", href: "absences.html", label: "Absences" },
    { key: "timetable", href: "timetable.html", label: "Timetable" },
    { key: "teachers", href: "teachers.html", label: "Teachers" },
    { key: "classes", href: "classes.html", label: "Classes & subjects" },
    { key: "notifications", href: "notifications.html", label: "Notifications" },
    { key: "reports", href: "reports.html", label: "Import / Export" },
    { key: "appearance", href: "appearance.html", label: "Appearance" }
  ],
  teacher: [{ key: "schedule", href: "teacher.html", label: "My schedule" }, { key: "appearance", href: "appearance.html", label: "Appearance" }],
  student: [{ key: "class", href: "student.html", label: "My class" }, { key: "appearance", href: "appearance.html", label: "Appearance" }]
};

export function renderShell({ active, title, profile }) {
  const items = NAV[profile.role] || [];
  document.getElementById("sidebar").replaceChildren(
    el("div", { class: "brand" }, el("span", { class: "brand-mark" }, "S"), "SubsiFlow"),
    el("ul", { class: "nav" }, items.map(i => el("li", {}, el("a", { href: i.href, class: i.key === active ? "active" : "" }, i.label)))),
    el("div", { class: "sidebar-footer" }, profile.email || ""));
  document.getElementById("pageTitle").textContent = title;
  document.title = title + " · SubsiFlow";

  const bar = document.querySelector(".topbar-app");
  if (bar && !bar.querySelector(".topbar-pulse")) {            // animated heartbeat line in the empty middle of the top bar
    const pulse = document.createElement("div");
    pulse.className = "topbar-pulse";
    pulse.setAttribute("aria-hidden", "true");
    const d = "M0 20 H70 L82 20 L90 8 L100 34 L110 3 L118 24 L124 20 H260 L272 20 L280 8 L290 34 L300 3 L308 24 L314 20 H450 L462 20 L470 8 L480 34 L490 3 L498 24 L504 20 H600";
    pulse.innerHTML = `<svg viewBox="0 0 600 40" preserveAspectRatio="none"><path class="base" d="${d}"/><path class="trace" pathLength="600" d="${d}"/></svg>`;
    bar.querySelector(".topbar-left").after(pulse);
  }

  const close = () => document.body.classList.remove("sidebar-open");
  document.getElementById("menuToggle").addEventListener("click", () => document.body.classList.toggle("sidebar-open"));
  document.getElementById("backdrop").addEventListener("click", close);
  document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
}
export const renderAdminShell = renderShell;

/* ---------- count-up animation for .stat-value numbers ---------- */
const lastShown = new Map();
function animateCount(node) {
  if (node._counting || !/^\d{1,6}$/.test(node.textContent)) return;
  const target = Number(node.textContent);
  const key = (node.previousElementSibling && node.previousElementSibling.textContent) || node.id;
  const from = lastShown.get(key) ?? 0;
  lastShown.set(key, target);
  if (from === target || prefersReduced()) return;
  node._counting = true;
  const start = performance.now(), duration = 800;
  const step = now => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    node.textContent = String(Math.round(from + (target - from) * eased));
    if (t < 1) requestAnimationFrame(step); else node._counting = false;
  };
  requestAnimationFrame(step);
}
new MutationObserver(mutations => {
  const found = new Set();
  for (const m of mutations) {
    const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
    if (t && t.classList && t.classList.contains("stat-value")) found.add(t);
    m.addedNodes.forEach(n => {
      if (n.nodeType !== 1) return;
      if (n.matches(".stat-value")) found.add(n);
      n.querySelectorAll(".stat-value").forEach(x => found.add(x));
    });
  }
  found.forEach(animateCount);
}).observe(document.documentElement, { childList: true, subtree: true, characterData: true });


/* ---------- dark / light switch (remembered in this browser) ---------- */
const THEME_KEY = "subsiflow-theme";
const root = document.documentElement;
try { if (!root.dataset.theme) root.dataset.theme = localStorage.getItem(THEME_KEY) || "dark"; } catch { root.dataset.theme = root.dataset.theme || "dark"; }

export const currentTheme = () => (root.dataset.theme === "light" ? "light" : "dark");

export function setTheme(theme) {
  root.classList.add("theme-anim");                       // cross-fade colours for a moment
  setTimeout(() => root.classList.remove("theme-anim"), 500);
  root.dataset.theme = theme;
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* private mode: just don't remember it */ }
  document.dispatchEvent(new CustomEvent("themechange"));
  document.querySelectorAll(".theme-toggle").forEach(b => {
    b.setAttribute("aria-checked", String(theme === "dark"));
    b.title = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  });
}

function addThemeToggle() {
  if (document.querySelector(".theme-toggle")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "theme-toggle";
  btn.setAttribute("role", "switch");
  btn.setAttribute("aria-label", "Dark mode");
  btn.innerHTML =
    '<span class="theme-toggle__thumb">' +
    '<svg class="i-moon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>' +
    '<svg class="i-sun" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="4" fill="#fff"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>' +
    "</span>";
  btn.addEventListener("click", () => setTheme(currentTheme() === "dark" ? "light" : "dark"));

  const bar = document.querySelector(".topbar-user");
  if (bar) bar.prepend(btn);
  else { btn.classList.add("theme-toggle-float"); document.body.appendChild(btn); }
  btn.setAttribute("aria-checked", String(currentTheme() === "dark"));
  btn.title = currentTheme() === "dark" ? "Switch to light mode" : "Switch to dark mode";
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addThemeToggle); else addThemeToggle();

/* ---------- button ripple ---------- */
document.addEventListener("pointerdown", e => {
  const target = e.target.closest(".btn, .tt-slot");
  if (!target || target.disabled || prefersReduced()) return;
  const rect = target.getBoundingClientRect();
  const dot = document.createElement("span");
  dot.className = "ripple";
  dot.style.left = (e.clientX - rect.left) + "px";
  dot.style.top = (e.clientY - rect.top) + "px";
  target.appendChild(dot);
  dot.addEventListener("animationend", () => dot.remove());
});

/* ---------- fade the page out before moving to another page ---------- */
document.addEventListener("click", e => {
  const a = e.target.closest("a[href]");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.hasAttribute("download")) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || !url.pathname.endsWith(".html")) return;
  if (url.pathname === location.pathname && url.search === location.search) return;
  if (prefersReduced()) return;
  e.preventDefault();
  document.body.classList.add("leaving");
  root.classList.add("leaving");                       // triggers the curtain wipe
  setTimeout(() => location.assign(a.href), 340);
});
window.addEventListener("pageshow", () => { document.body.classList.remove("leaving"); root.classList.remove("leaving"); });


/* ---------- animated background: aurora lights, particles, comets, click rings, parallax ---------- */
function startBackground() {
  if (document.querySelector(".bg-fx")) return;
  const photo = document.createElement("div");          // the optional background image (see Appearance page)
  photo.className = "bg-photo";
  photo.setAttribute("aria-hidden", "true");
  document.body.prepend(photo);
  const fx = document.createElement("div");
  fx.className = "bg-fx";
  fx.setAttribute("aria-hidden", "true");
  const wave = d => `<path d="${d}"/>`;
  fx.innerHTML =
    '<span class="ribbon r1"></span><span class="ribbon r2"></span><span class="ribbon r3"></span>' +
    '<span class="blob b1"></span><span class="blob b2"></span><span class="blob b3"></span>' +
    '<span class="bokeh k1"></span><span class="bokeh k2"></span><span class="bokeh k3"></span><span class="bokeh k4"></span><span class="bokeh k5"></span><span class="bokeh k6"></span><span class="bokeh k7"></span>' +
    '<span class="shape s1"></span><span class="shape s2"></span><span class="shape s3"></span><span class="shape s4"></span><span class="shape s5"></span><span class="shape s6"></span>' +
    '<span class="beam m1"></span><span class="beam m2"></span><span class="beam m3"></span><span class="beam m4"></span>' +
    '<svg class="waves w-back" viewBox="0 0 2880 140" preserveAspectRatio="none">' + wave("M0 70 Q360 10 720 70 T1440 70 T2160 70 T2880 70 V140 H0Z") + '</svg>' +
    '<svg class="waves w-front" viewBox="0 0 2880 140" preserveAspectRatio="none">' + wave("M0 80 Q360 130 720 80 T1440 80 T2160 80 T2880 80 V140 H0Z") + '</svg>' +
    '<span class="radar"></span><span class="sonar"><i style="--n:0"></i><i style="--n:1"></i><i style="--n:2"></i></span>' +
    '<span class="vignette"></span><span class="grain"></span>' +
    '<span class="cursor-glow"></span><canvas></canvas>';
  document.body.prepend(fx);

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const off = () => reduced.matches || document.documentElement.dataset.fx === "off";
  if (reduced.matches) return;                       // keep the soft static lights only

  const canvas = fx.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  let w = 0, h = 0, dots = [], rgb = "34, 211, 238", mouse = null, raf = 0;
  const comets = [], rings = [], trail = [];
  let rain = [];
  const GLYPHS = "01\u30a2\u30a4\u30a6\u30a8\u30aa\u30ab\u30ad\u30af\u30b1\u30b3<>{}/=+";
  const glyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
  let nextComet = performance.now() + 2500;
  const LINK = 130, REACH = 160;

  const readColour = () => { rgb = getComputedStyle(document.documentElement).getPropertyValue("--particle-rgb").trim() || rgb; };
  const fit = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = Math.max(30, Math.min(100, Math.floor((w * h) / 17000)));
    while (dots.length < count) dots.push({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - .5) * .45, vy: (Math.random() - .5) * .45, r: 1 + Math.random() * 1.6, ph: Math.random() * 6.28 });
    dots.length = count;

    const cols = Math.max(4, Math.min(14, Math.floor(w / 110)));          // faint falling code
    rain = Array.from({ length: cols }, (_, i) => ({
      x: (i + .5) * (w / cols) + (Math.random() - .5) * 40, y: -Math.random() * h, v: 1 + Math.random() * 1.6,
      len: 10 + Math.floor(Math.random() * 10), g: Array.from({ length: 20 }, glyph)
    }));
    makeStars();
  };

  // three layers of stars at different depths; each drifts up forever and twinkles
  function makeStars() {
    fx.querySelectorAll(".stars").forEach(n => n.remove());
    [[70, 1, 110, 3.2], [38, 1.7, 160, 4.6], [16, 2.4, 230, 6]].forEach(([count, size, drift, twinkle]) => {
      const shadows = Array.from({ length: count }, () =>
        `${Math.floor(Math.random() * w)}px ${Math.floor(Math.random() * h)}px 0 0 currentColor`).join(",");
      const layer = document.createElement("div");
      layer.className = "stars";
      layer.style.setProperty("--size", size + "px");
      layer.style.setProperty("--drift", drift + "s");
      layer.style.setProperty("--tw", twinkle + "s");
      layer.innerHTML = "<i></i><i></i>";
      layer.querySelectorAll("i").forEach(t => { t.style.boxShadow = shadows; });
      fx.prepend(layer);
    });
  }

  const frame = now => {
    ctx.clearRect(0, 0, w, h);
    const hide = root.dataset.hide || "";
    const showP = !hide.includes("particles"), showC = !hide.includes("comets"), showR = !hide.includes("rain"), showI = !hide.includes("interactive");
    const live = showP ? dots : [];

    // faint falling code
    const light = root.dataset.theme === "light";
    const tone = light ? .9 : 1, boost = light ? 1.8 : 1;       // light mode needs stronger strokes to be seen
    ctx.font = "13px ui-monospace, Menlo, Consolas, monospace";
    for (const c of (showR ? rain : [])) {
      c.y += c.v;
      if (c.y - c.len * 16 > h) { c.y = -Math.random() * 200; c.v = 1 + Math.random() * 1.6; }
      for (let k = 0; k < c.len; k++) {
        const y = c.y - k * 16;
        if (y < -16 || y > h + 16) continue;
        if (Math.random() < .02) c.g[k] = glyph();
        ctx.fillStyle = `rgba(${rgb}, ${(k === 0 ? .55 : (1 - k / c.len) * .22) * tone})`;
        ctx.fillText(c.g[k], c.x, y);
      }
    }

    // particles
    for (const p of live) {
      p.x += p.vx; p.y += p.vy;
      if (mouse && showI) {
        const dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.hypot(dx, dy);
        if (d < 120 && d > 0) { p.x += (dx / d) * (120 - d) * .02; p.y += (dy / d) * (120 - d) * .02; }
      }
      if (p.x < -10) p.x = w + 10; else if (p.x > w + 10) p.x = -10;
      if (p.y < -10) p.y = h + 10; else if (p.y > h + 10) p.y = -10;
    }
    ctx.lineWidth = 1;
    for (let i = 0; i < live.length; i++) {
      const a = live[i];
      for (let j = i + 1; j < live.length; j++) {
        const b = live[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < LINK) { ctx.strokeStyle = `rgba(${rgb}, ${Math.min(1, (1 - d / LINK) * .32 * boost)})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
      if (mouse && showI) {
        const d = Math.hypot(a.x - mouse.x, a.y - mouse.y);
        if (d < REACH) { ctx.strokeStyle = `rgba(${rgb}, ${Math.min(1, (1 - d / REACH) * .5 * boost)})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke(); }
      }
      ctx.fillStyle = `rgba(${rgb}, ${Math.min(1, (.45 + .35 * Math.sin(now * .0016 + a.ph)) * boost)})`;      // twinkle
      ctx.beginPath(); ctx.arc(a.x, a.y, a.r * (light ? 1.35 : 1), 0, Math.PI * 2); ctx.fill();
    }

    // comets: one streaks across every few seconds
    if (showC && now > nextComet) {
      const dir = Math.random() < .5 ? -1 : 1;
      comets.push({ x: Math.random() * w, y: -20, vx: dir * (4 + Math.random() * 3), vy: 3 + Math.random() * 2.5 });
      nextComet = now + 4500 + Math.random() * 5500;
    }
    for (let i = comets.length - 1; i >= 0; i--) {
      const c = comets[i];
      c.x += c.vx; c.y += c.vy;
      const tx = c.x - c.vx * 22, ty = c.y - c.vy * 22;
      const g = ctx.createLinearGradient(c.x, c.y, tx, ty);
      g.addColorStop(0, `rgba(${rgb}, .95)`); g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.strokeStyle = g; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = `rgba(${rgb}, 1)`; ctx.beginPath(); ctx.arc(c.x, c.y, 2, 0, Math.PI * 2); ctx.fill();
      if (c.y > h + 40 || c.x < -60 || c.x > w + 60) comets.splice(i, 1);
    }

    // cursor trail
    for (let i = trail.length - 1; i >= 0; i--) {
      const q = trail[i];
      q.a -= .028; q.r *= .965;
      if (q.a <= 0) { trail.splice(i, 1); continue; }
      ctx.fillStyle = `rgba(${rgb}, ${q.a})`; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2); ctx.fill();
    }

    // click rings
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.r += 3.6; r.a -= .012;
      if (r.a <= 0) { rings.splice(i, 1); continue; }
      ctx.strokeStyle = `rgba(${rgb}, ${r.a})`; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.stroke();
    }
    raf = requestAnimationFrame(frame);
  };
  const run = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };

  fit(); readColour(); if (!off()) run();
  let t; window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(fit, 150); });
  window.addEventListener("pointermove", e => {
    mouse = { x: e.clientX, y: e.clientY };
    if (trail.length < 40 && !(root.dataset.hide || "").includes("interactive")) trail.push({ x: e.clientX, y: e.clientY, a: .5, r: 3.2 });
    fx.style.setProperty("--px", ((e.clientX / w) - .5) * 2);          // parallax for the lights
    fx.style.setProperty("--py", ((e.clientY / h) - .5) * 2);
    fx.style.setProperty("--cx", e.clientX + "px");                      // glow that follows the cursor
    fx.style.setProperty("--cy", e.clientY + "px");
  });
  window.addEventListener("pointerdown", e => { if (!(root.dataset.hide || "").includes("interactive")) rings.push({ x: e.clientX, y: e.clientY, r: 6, a: .55 }); });
  document.addEventListener("pointerleave", () => { mouse = null; });
  document.addEventListener("themechange", readColour);
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); else if (!off()) run(); });
  document.addEventListener("fxchange", () => { if (off()) { stop(); ctx.clearRect(0, 0, w, h); } else run(); });
  reduced.addEventListener("change", e => { if (e.matches) { stop(); ctx.clearRect(0, 0, w, h); } else if (!off()) run(); });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startBackground); else startBackground();

/* ---------- login page effects: typewriter tagline, card shake on error, fade-out on success ---------- */
const prefersReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches || root.dataset.fx === "off";

/** Fades the login page out, then resolves (so the caller can redirect). */
export function fadeOutPage(ms = 450) {
  if (prefersReduced()) return Promise.resolve();
  document.body.classList.add("signing-in");
  return new Promise(resolve => setTimeout(resolve, ms));
}

function initLoginFx() {
  const form = document.getElementById("loginForm");
  if (!form) return;

  // 1) typewriter tagline
  const line = document.querySelector(".login-card .subtitle");
  if (line && !prefersReduced()) {
    const text = line.textContent;
    line.replaceChildren();
    const full = document.createElement("span");          // screen readers get the whole sentence at once
    full.className = "sr-only"; full.textContent = text;
    const typed = document.createElement("span");
    typed.className = "typed typing"; typed.setAttribute("aria-hidden", "true");
    line.append(full, typed);
    let i = 0;
    setTimeout(function tick() {
      typed.textContent = text.slice(0, ++i);
      if (i < text.length) setTimeout(tick, 38); else typed.classList.remove("typing");
    }, 500);
  }

  // 2) shake the whole card whenever the error message appears
  const card = document.querySelector(".login-card");
  const err = document.getElementById("loginError");
  if (card && err) {
    new MutationObserver(() => {
      if (err.hidden || prefersReduced() || !card.animate) return;
      card.animate(
        [{ transform: "translateX(0)" }, { transform: "translateX(-10px)" }, { transform: "translateX(9px)" },
         { transform: "translateX(-7px)" }, { transform: "translateX(5px)" }, { transform: "translateX(0)" }],
        { duration: 450, easing: "ease-in-out" });
    }).observe(err, { attributes: true, attributeFilter: ["hidden"] });
  }
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initLoginFx); else initLoginFx();


/* ---------- extra interaction effects: spotlight + tilt, sidebar glider, grid wave, button spinner, sparks, scroll bar ---------- */
export function sparkBurst(x, y) {
  if (prefersReduced()) return;
  const colours = ["#22d3ee", "#8b5cf6", "#34d399", "#fbbf24"];
  for (let i = 0; i < 14; i++) {
    const s = document.createElement("span");
    s.className = "spark";
    s.style.left = x + "px"; s.style.top = y + "px"; s.style.background = colours[i % colours.length];
    document.body.appendChild(s);
    const ang = (Math.PI * 2 * i) / 14 + Math.random() * .4, dist = 40 + Math.random() * 50;
    s.animate(
      [{ transform: "translate(0, 0) scale(1)", opacity: 1 }, { transform: `translate(${Math.cos(ang) * dist}px, ${Math.sin(ang) * dist}px) scale(.2)`, opacity: 0 }],
      { duration: 650 + Math.random() * 250, easing: "cubic-bezier(.2, .8, .3, 1)" }
    ).onfinish = () => s.remove();
  }
}

function initGlider(nav) {
  if (nav.querySelector(".glider")) return;
  const glider = document.createElement("span");
  glider.className = "glider";
  nav.prepend(glider);
  const links = [...nav.querySelectorAll("a")];
  const place = a => {
    if (!a) { glider.style.opacity = "0"; return; }
    glider.style.opacity = "1";
    glider.style.height = a.offsetHeight + "px";
    glider.style.transform = `translateY(${a.getBoundingClientRect().top - nav.getBoundingClientRect().top}px)`;
  };
  const home = () => place(nav.querySelector("a.active"));
  glider.style.transition = "none"; home();
  requestAnimationFrame(() => { glider.style.transition = ""; });
  links.forEach(a => a.addEventListener("mouseenter", () => place(a)));
  nav.addEventListener("mouseleave", home);
  window.addEventListener("resize", home);
}

let gridWaved = false;
function waveGrid(table) {
  if (gridWaved || prefersReduced()) return;
  gridWaved = true;                                   // only the first time, not on every live update
  table.querySelectorAll("tbody tr").forEach((tr, r) => tr.querySelectorAll("td").forEach((td, c) => td.style.setProperty("--i", r + c)));
  table.classList.add("tt-wave");
}

function updateBusy(btn) {
  btn.toggleAttribute("data-busy", btn.disabled && /(\.\.\.|\u2026)\s*$/.test(btn.textContent.trim()));
}

function initFx() {
  if (prefersReduced()) return;

  // scroll progress bar
  const bar = document.createElement("div");
  bar.className = "scroll-bar";
  document.body.appendChild(bar);
  let ticking = false;
  const update = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.setProperty("--p", max > 0 ? window.scrollY / max : 0);
    ticking = false;
  };
  window.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  window.addEventListener("resize", update);
  update();

  // spotlight on cards + 3D tilt on stat cards (follows the pointer)
  let latest = null, queued = false;
  document.addEventListener("pointermove", e => {
    if (e.pointerType === "touch") return;
    latest = e;
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const card = latest.target.closest && latest.target.closest(".card, .stat-card");
      if (!card) return;
      const r = card.getBoundingClientRect(), x = latest.clientX - r.left, y = latest.clientY - r.top;
      card.style.setProperty("--mx", x + "px");
      card.style.setProperty("--my", y + "px");
      if (card.classList.contains("stat-card")) {
        card.style.setProperty("--ry", ((x / r.width) - .5) * 10 + "deg");
        card.style.setProperty("--rx", -((y / r.height) - .5) * 10 + "deg");
      }
    });
  });
  document.addEventListener("pointerout", e => {
    const c = e.target.closest && e.target.closest(".stat-card");
    if (c && !c.contains(e.relatedTarget)) { c.style.removeProperty("--rx"); c.style.removeProperty("--ry"); }
  });

  // things that appear later (sidebar, timetable grid) and buttons that say "Saving..."
  const scan = node => {
    if (node.nodeType !== 1) return;
    if (node.matches(".nav")) initGlider(node);
    node.querySelectorAll(".nav").forEach(initGlider);
    if (node.matches(".tt-grid")) waveGrid(node);
    node.querySelectorAll(".tt-grid").forEach(waveGrid);
  };
  new MutationObserver(list => {
    for (const m of list) {
      m.addedNodes.forEach(scan);
      const t = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      const btn = t && t.closest && t.closest(".btn");
      if (btn) updateBusy(btn);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  scan(document.body);
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initFx); else initFx();


/* ---------- Effects on/off switch (remembered in this browser) ---------- */
const FX_KEY = "subsiflow-fx";
try { root.dataset.fx = localStorage.getItem(FX_KEY) || root.dataset.fx || "on"; } catch { root.dataset.fx = root.dataset.fx || "on"; }

export function setEffects(on) {
  root.dataset.fx = on ? "on" : "off";
  try { localStorage.setItem(FX_KEY, root.dataset.fx); } catch { /* ignore */ }
  document.dispatchEvent(new CustomEvent("fxchange"));
  document.querySelectorAll(".fx-toggle").forEach(b => {
    b.setAttribute("aria-pressed", String(on));
    b.title = on ? "Turn animations off" : "Turn animations on";
  });
}

function addFxToggle() {
  if (document.querySelector(".fx-toggle")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "fx-toggle";
  btn.setAttribute("aria-label", "Animations");
  btn.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 3l1.9 5.6L18.5 10.5l-5.6 1.9L11 18l-1.9-5.6L3.5 10.5l5.6-1.9z"/>' +
    '<path d="M19 3v4M17 5h4M19 17v4M17 19h4"/><path class="slash" d="M3 3l18 18"/></svg>';
  btn.addEventListener("click", () => setEffects(root.dataset.fx === "off"));
  const theme = document.querySelector(".theme-toggle");
  if (theme) { if (theme.classList.contains("theme-toggle-float")) btn.classList.add("fx-toggle-float"); theme.before(btn); }
  else document.body.appendChild(btn);
  const on = root.dataset.fx !== "off";
  btn.setAttribute("aria-pressed", String(on));
  btn.title = on ? "Turn animations off" : "Turn animations on";
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addFxToggle); else addFxToggle();

/* ---------- more interaction effects: magnetic buttons, title scramble, login card tilt ---------- */
function scrambleTo(node, text) {
  return new Promise(resolve => {
    const glyphs = "!<>-_\\/[]{}=+*^?#";
    const total = 22;
    let frame = 0;
    node.setAttribute("aria-label", text);
    const tick = () => {
      frame++;
      const reveal = Math.floor((frame / total) * text.length);
      node.textContent = [...text].map((c, i) => (c === " " || i < reveal ? c : glyphs[Math.floor(Math.random() * glyphs.length)])).join("");
      if (frame < total) setTimeout(tick, 28); else { node.textContent = text; resolve(); }
    };
    tick();
  });
}

function initFx2() {
  if (prefersReduced()) return;

  // magnetic buttons: they lean slightly toward the cursor
  document.addEventListener("pointermove", e => {
    if (e.pointerType === "touch") return;
    const btn = e.target.closest && e.target.closest(".btn:not(:disabled)");
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    btn.style.setProperty("--tx", (e.clientX - (r.left + r.width / 2)) * .14 + "px");
    btn.style.setProperty("--ty", (e.clientY - (r.top + r.height / 2)) * .2 + "px");
  });
  document.addEventListener("pointerout", e => {
    const btn = e.target.closest && e.target.closest(".btn");
    if (btn && !btn.contains(e.relatedTarget)) { btn.style.removeProperty("--tx"); btn.style.removeProperty("--ty"); }
  });

  // page title "decodes" itself when the page opens
  const title = document.getElementById("pageTitle");
  if (title) {
    let busy = false;
    new MutationObserver(() => {
      const text = title.textContent;
      if (busy || !text) return;
      busy = true;
      scrambleTo(title, text).then(() => { busy = false; });
    }).observe(title, { childList: true });
  }

  // login card tilts with the pointer
  const card = document.querySelector(".login-card");
  if (card) {
    window.addEventListener("pointermove", e => {
      card.style.setProperty("--lry", ((e.clientX / window.innerWidth) - .5) * 9 + "deg");
      card.style.setProperty("--lrx", -((e.clientY / window.innerHeight) - .5) * 9 + "deg");
    });
    document.addEventListener("pointerleave", () => { card.style.removeProperty("--lry"); card.style.removeProperty("--lrx"); });
  }
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initFx2); else initFx2();


/* =========================================================
   APPEARANCE (saved per browser): colours, background image, effect layers, intensity, card glass
   ========================================================= */
const APPEAR_KEY = "subsiflow-appearance";

export const DEFAULT_APPEARANCE = {
  preset: "nova",
  c1: "#22d3ee", c2: "#8b5cf6", c3: "#ec4899",          // background glows / aurora
  a1: "#22d3ee", a2: "#8b5cf6",                         // accent pair (buttons, highlights, particles)
  baseDark: "#060a14", baseLight: "#eef3fb",            // page colour in each mode
  image: null, wall: null, dim: 55, blur: 0,            // background picture
  intensity: 100, cardOp: null,                         // effects strength, card transparency
  hide: []                                              // effect layers that are switched off
};

const WALLS = {
  mesh: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900'><defs><filter id='b' x='-50%' y='-50%' width='200%' height='200%'><feGaussianBlur stdDeviation='100'/></filter></defs><rect width='1600' height='900' fill='#0a1020'/><g filter='url(#b)'><circle cx='300' cy='200' r='330' fill='#22d3ee'/><circle cx='1320' cy='240' r='370' fill='#8b5cf6'/><circle cx='820' cy='800' r='390' fill='#ec4899'/></g></svg>",
  waves: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#0b1226'/><stop offset='1' stop-color='#1b1046'/></linearGradient></defs><rect width='1600' height='900' fill='url(#g)'/><path d='M0 520 Q400 380 800 520 T1600 520 V900 H0Z' fill='#22d3ee' fill-opacity='.16'/><path d='M0 620 Q400 500 800 620 T1600 620 V900 H0Z' fill='#8b5cf6' fill-opacity='.22'/><path d='M0 730 Q400 640 800 730 T1600 730 V900 H0Z' fill='#ec4899' fill-opacity='.2'/></svg>",
  dots: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900'><defs><pattern id='p' width='44' height='44' patternUnits='userSpaceOnUse'><circle cx='22' cy='22' r='2.2' fill='#67e8f9' fill-opacity='.55'/></pattern><radialGradient id='r' cx='.5' cy='.4' r='.8'><stop offset='0' stop-color='#17224a'/><stop offset='1' stop-color='#070b18'/></radialGradient></defs><rect width='1600' height='900' fill='url(#r)'/><rect width='1600' height='900' fill='url(#p)'/></svg>",
  rings: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 900'><rect width='1600' height='900' fill='#080c1a'/><g fill='none' stroke='#22d3ee' stroke-opacity='.22'><circle cx='800' cy='450' r='120'/><circle cx='800' cy='450' r='230'/><circle cx='800' cy='450' r='350'/><circle cx='800' cy='450' r='480'/><circle cx='800' cy='450' r='620'/></g><g fill='none' stroke='#8b5cf6' stroke-opacity='.25'><circle cx='250' cy='160' r='90'/><circle cx='250' cy='160' r='170'/><circle cx='1380' cy='760' r='110'/><circle cx='1380' cy='760' r='210'/></g></svg>"
};
export const WALL_NAMES = { mesh: "Mesh", waves: "Waves", dots: "Dots", rings: "Rings" };
export const wallpaperUrl = id => (WALLS[id] ? `url("data:image/svg+xml;utf8,${encodeURIComponent(WALLS[id])}")` : null);

const hexToRgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbToHex = c => "#" + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
/** amt > 0 mixes toward white, amt < 0 toward black */
const shade = (hex, amt) => rgbToHex(hexToRgb(hex).map(v => (amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
const MIX = (c, pct) => `color-mix(in srgb, ${c} ${pct}%, transparent)`;

const APPEAR_PROPS = ["--bg", "--bg-c1", "--bg-c2", "--aurora-a", "--aurora-b", "--aurora-c", "--teal-600", "--teal-700", "--teal-100", "--accent-text",
  "--violet", "--btn-a", "--btn-b", "--particle-rgb", "--spot", "--scan", "--glow", "--bg-photo", "--photo-op", "--photo-dim", "--photo-blur", "--fx-int", "--card-op"];

export function loadAppearance() {
  try { return { ...DEFAULT_APPEARANCE, ...JSON.parse(localStorage.getItem(APPEAR_KEY) || "{}") }; }
  catch { return { ...DEFAULT_APPEARANCE }; }
}

export function applyAppearance(cfg = loadAppearance()) {
  const st = root.style, D = DEFAULT_APPEARANCE, light = root.dataset.theme === "light";
  APPEAR_PROPS.forEach(p => st.removeProperty(p));
  root.dataset.hide = (cfg.hide || []).join(" ");

  if (["c1", "c2", "c3", "a1", "a2"].some(k => cfg[k] !== D[k])) {
    st.setProperty("--bg-c1", cfg.c1); st.setProperty("--bg-c2", cfg.c2);
    st.setProperty("--aurora-a", MIX(cfg.c1, 20)); st.setProperty("--aurora-b", MIX(cfg.c2, light ? 16 : 22)); st.setProperty("--aurora-c", MIX(cfg.c3, light ? 14 : 12));
    st.setProperty("--teal-600", light ? shade(cfg.a1, -.15) : cfg.a1);
    st.setProperty("--teal-700", light ? shade(cfg.a1, -.3) : shade(cfg.a1, .35));
    st.setProperty("--teal-100", MIX(cfg.a1, 13));
    st.setProperty("--accent-text", light ? shade(cfg.a1, -.35) : shade(cfg.a1, .55));
    st.setProperty("--violet", cfg.a2);
    st.setProperty("--btn-a", shade(cfg.a1, -.4)); st.setProperty("--btn-b", shade(cfg.a2, -.3));
    st.setProperty("--particle-rgb", hexToRgb(light ? shade(cfg.a1, -.25) : cfg.a1).join(", "));
    st.setProperty("--spot", MIX(cfg.a1, light ? 11 : 14)); st.setProperty("--scan", MIX(cfg.a1, 6));
    st.setProperty("--glow", light ? `0 6px 22px ${MIX(cfg.a1, 28)}` : `0 0 22px ${MIX(cfg.a1, 35)}`);
  }
  const baseKey = light ? "baseLight" : "baseDark";
  if (cfg[baseKey] !== D[baseKey]) st.setProperty("--bg", cfg[baseKey]);

  const img = cfg.image ? `url("${cfg.image}")` : (cfg.wall ? wallpaperUrl(cfg.wall) : null);
  if (img) {
    st.setProperty("--bg-photo", img); st.setProperty("--photo-op", "1");
    st.setProperty("--photo-dim", String((cfg.dim ?? 55) / 100)); st.setProperty("--photo-blur", (cfg.blur ?? 0) + "px");
  }
  if (cfg.intensity !== 100) st.setProperty("--fx-int", String(cfg.intensity / 100));
  if (cfg.cardOp != null) st.setProperty("--card-op", String(cfg.cardOp));
}

let saveTimer = 0, pendingCfg = null;
/** Applies at once; writes to the browser a moment later (so dragging a colour isn't slow). Rejects if storage is full. */
export function saveAppearance(cfg) {
  applyAppearance(cfg);
  pendingCfg = cfg;
  clearTimeout(saveTimer);
  return new Promise((resolve, reject) => {
    saveTimer = setTimeout(() => { try { localStorage.setItem(APPEAR_KEY, JSON.stringify(pendingCfg)); pendingCfg = null; resolve(); } catch (e) { reject(e); } }, 250);
  });
}
export function resetAppearance() {
  pendingCfg = null; clearTimeout(saveTimer);
  try { localStorage.removeItem(APPEAR_KEY); } catch { /* ignore */ }
  applyAppearance({ ...DEFAULT_APPEARANCE, hide: [] });
}
window.addEventListener("pagehide", () => { if (pendingCfg) { try { localStorage.setItem(APPEAR_KEY, JSON.stringify(pendingCfg)); } catch { /* ignore */ } } });
document.addEventListener("themechange", () => applyAppearance());   // light/dark use different base colours
applyAppearance();


/* ---------- live clock + greeting (dashboard panel) ---------- */
function initLive() {
  const clock = document.getElementById("liveClock");
  if (!clock) return;
  clock.replaceChildren(...["h", ":", "m", ":", "s"].map(t => {
    const span = document.createElement("span");
    if (t === ":") { span.className = "colon"; span.textContent = ":"; } else span.className = t;
    return span;
  }));
  const [h, , m, , sec] = clock.children;
  const greetEl = document.getElementById("liveSub");
  let lastSec = "";
  const update = () => {
    const now = new Date();
    const pad = n => String(n).padStart(2, "0");
    h.textContent = pad(now.getHours()); m.textContent = pad(now.getMinutes());
    const secText = pad(now.getSeconds());
    if (secText !== lastSec) {
      sec.textContent = secText; lastSec = secText;
      if (!prefersReduced()) { sec.classList.remove("tick"); void sec.offsetWidth; sec.classList.add("tick"); }
    }
    const hour = now.getHours();
    const part = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    const name = (document.getElementById("userName") || {}).textContent || "";
    if (greetEl) greetEl.textContent = part + (name ? ", " + name : "") + ". Everything is up to date.";
  };
  update();
  setInterval(update, 1000);
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initLive); else initLive();
