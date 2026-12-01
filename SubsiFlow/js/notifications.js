/* ==========================================================
   SubsiFlow - notifications.js : announcements (admin only)
   notifications/{autoId} -> type, audience, title, message, createdAt, createdBy
     audience "all" | "teachers" | "students"
              "class"   (+ classId, className)  -> students of that class
              "teacher" (+ recipientId, recipientName) -> one teacher
   Substitution notifications are created automatically by data.js.
   Teachers/students read only what their role allows (firestore.rules).
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderAdminShell, showToast, confirmDialog, describeError, formatTimestamp } from "./common.js";
import { el, table, badge, tsMillis } from "./utils.js";
import { db } from "./firebase-config.js";
import { collection, addDoc, deleteDoc, doc, onSnapshot, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["admin"]);
renderAdminShell({ active: "notifications", title: "Notifications", profile });

const $ = id => document.getElementById(id);
let classes = [], teachers = [], notes = [];
const fail = err => { console.error(err); showToast(describeError(err), "error"); };

onSnapshot(collection(db, "classes"), s => { classes = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })); syncTarget(); }, fail);
onSnapshot(collection(db, "teachers"), s => { teachers = s.docs.map(d => d.data()).sort((a, b) => (a.fullName || "").localeCompare(b.fullName || "")); syncTarget(); }, fail);
onSnapshot(collection(db, "notifications"), s => { notes = s.docs.map(d => ({ id: d.id, ...d.data() })); render(); },
  err => { fail(err); $("listBox").replaceChildren(el("p", { class: "empty-state" }, describeError(err))); });

function syncTarget() {
  const a = $("audience").value;
  $("targetField").hidden = !(a === "class" || a === "teacher");
  const keep = $("target").value;
  $("target").replaceChildren(...(a === "class" ? classes.map(c => new Option(c.name, c.id))
    : a === "teacher" ? teachers.map(t => new Option(`${t.fullName} (${t.teacherId})`, t.teacherId)) : []));
  if (keep) $("target").value = keep;
}
$("audience").addEventListener("change", syncTarget);

function audienceLabel(n) {
  return n.audience === "all" ? "Everyone" : n.audience === "teachers" ? "All teachers" : n.audience === "students" ? "All students"
    : n.audience === "class" ? "Class " + (n.className || n.classId) : "Teacher " + (n.recipientName || n.recipientId);
}
const kind = t => t === "cancel" ? "danger" : t === "announcement" ? "" : "warning";

function render() {
  const rows = [...notes].sort((a, b) => tsMillis(b.createdAt) - tsMillis(a.createdAt)).map(n => [
    formatTimestamp(n.createdAt), badge(n.type, kind(n.type)), audienceLabel(n), n.title,
    el("span", { class: "note-body" }, n.message),
    el("button", { type: "button", class: "btn btn-danger btn-sm", onclick: () => remove(n) }, "Delete")
  ]);
  $("listBox").replaceChildren(table(["Sent", "Type", "To", "Title", "Message", ""], rows, "No notifications yet."));
}

async function remove(n) {
  if (!(await confirmDialog("Delete this notification? It disappears for everyone.", { confirmText: "Delete", danger: true }))) return;
  try { await deleteDoc(doc(db, "notifications", n.id)); showToast("Deleted.", "success"); } catch (err) { fail(err); }
}

const formError = $("formError");
const showFormError = m => { formError.textContent = m; formError.hidden = false; };

$("noteForm").addEventListener("submit", async event => {
  event.preventDefault();
  formError.hidden = true;
  const audience = $("audience").value;
  const title = $("title").value.trim();
  const message = $("message").value.trim();
  if (title.length < 3) return showFormError("Enter a title (at least 3 characters).");
  if (!message) return showFormError("Enter a message.");

  const data = { type: "announcement", audience, title, message, createdBy: profile.displayName || profile.email || "Admin", createdAt: serverTimestamp() };
  if (audience === "class") {
    const c = classes.find(x => x.id === $("target").value);
    if (!c) return showFormError("Choose a class.");
    data.classId = c.id; data.className = c.name;
  }
  if (audience === "teacher") {
    const t = teachers.find(x => x.teacherId === $("target").value);
    if (!t) return showFormError("Choose a teacher.");
    data.recipientId = t.teacherId; data.recipientName = t.fullName;
  }

  $("sendBtn").disabled = true;
  try {
    await addDoc(collection(db, "notifications"), data);
    $("title").value = ""; $("message").value = "";
    showToast("Announcement sent.", "success");
  } catch (err) { console.error(err); showFormError(describeError(err)); }
  finally { $("sendBtn").disabled = false; }
});
