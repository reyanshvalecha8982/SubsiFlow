/* ==========================================================
   SubsiFlow - utils.js
   Pure helpers with no Firebase imports (so they can be unit tested):
   days, IDs, DOM builder, tables, CSV.
   ========================================================== */

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const DAY_NAMES = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };

/** "2026-11-26" -> "Thu" */
export function dayOf(dateISO) {
  const [y, m, d] = String(dateISO).split("-").map(Number);
  return DAYS[(new Date(y, m - 1, d).getDay() + 6) % 7];
}

/** "Monday", "mon", "MON" -> "Mon"; anything else -> null */
export function normalizeDay(value) {
  const s = String(value || "").trim().slice(0, 3).toLowerCase();
  return DAYS.find(d => d.toLowerCase() === s) || null;
}

export function slug(text) {
  return String(text || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function tsMillis(ts) { return ts && typeof ts.toMillis === "function" ? ts.toMillis() : 0; }

/** Error with a code that friendlyAuthError() shows as-is. */
export function appError(code, message) { return Object.assign(new Error(message), { code }); }

/* ---------- Document IDs (these enforce uniqueness) ---------- */
export const timetableId = (day, period, classId) => day + "_" + period + "_" + classId;
export const teacherSlotId = (teacherId, day, period) => teacherId + "_" + day + "_" + period;
export const absenceId = (teacherId, date) => teacherId + "_" + date;
export const substitutionId = (date, period, classId) => date + "_" + period + "_" + classId;
export const subLockId = (teacherId, date, period) => teacherId + "_" + date + "_" + period;

/* ---------- DOM helpers (always use textContent, never innerHTML) ---------- */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  const add = child => {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) child.forEach(add);
    else node.append(child instanceof Node ? child : String(child));
  };
  children.forEach(add);
  return node;
}

/** Builds a scrollable data table. rows = array of arrays (string | number | Node). */
export function table(headers, rows, emptyText = "Nothing to show.") {
  const wrap = el("div", { class: "table-wrap" });
  if (rows.length === 0) { wrap.appendChild(el("p", { class: "empty-state" }, emptyText)); return wrap; }
  wrap.appendChild(el("table", { class: "data-table" },
    el("thead", {}, el("tr", {}, headers.map(h => el("th", {}, h)))),
    el("tbody", {}, rows.map(r => el("tr", {}, r.map(c => el("td", {}, c === null || c === undefined || c === "" ? "-" : c)))))
  ));
  return wrap;
}

export function badge(text, kind = "") { return el("span", { class: "badge" + (kind ? " badge-" + kind : "") }, text); }

/* ---------- CSV ---------- */
export function toCSV(rows) {
  const cell = v => {
    let s = v === null || v === undefined ? "" : String(v);
    if (/^[=@]/.test(s)) s = "'" + s; // stops spreadsheet formula injection
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return rows.map(r => r.map(cell).join(",")).join("\r\n");
}

export function parseCSV(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  text = String(text).replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = ""; rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ""));
}

/** Downloads rows as a UTF-8 CSV (with BOM so Excel shows accents correctly). */
export function downloadCSV(filename, rows) {
  const blob = new Blob(["\uFEFF" + toCSV(rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
