/* ==========================================================
   SubsiFlow - classes.js : classes and subjects (admin only)
   classes/{slug}  -> name, createdAt      (e.g. "8A")
   subjects/{slug} -> name, createdAt      (e.g. "Mathematics")
   The document ID is the slug of the name, so a name can only exist once.
   A class or subject that is used in the timetable cannot be deleted.
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderAdminShell, showToast, confirmDialog, describeError } from "./common.js";
import { el, slug } from "./utils.js";
import { db } from "./firebase-config.js";
import {
  collection, doc, getDoc, getDocs, setDoc, deleteDoc, query, where, limit, onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["admin"]);
renderAdminShell({ active: "classes", title: "Classes & subjects", profile });

const fail = err => { console.error(err); showToast(describeError(err), "error"); };
const $ = id => document.getElementById(id);
const squash = v => String(v).trim().replace(/\s+/g, " ");

function manage({ col, label, listId, formId, inputId, normalize, usedBy }) {
  const listEl = $(listId), form = $(formId), input = $(inputId);

  onSnapshot(collection(db, col), snap => {
    const items = snap.docs.map(d => ({ id: d.id, name: d.data().name || d.id }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    listEl.replaceChildren(...(items.length
      ? items.map(i => el("li", {}, el("span", {}, i.name),
          el("button", { type: "button", class: "btn btn-danger btn-sm", onclick: () => remove(i) }, "Delete")))
      : [el("li", { class: "empty-state" }, "No " + label + "s yet.")]));
  }, err => { fail(err); listEl.replaceChildren(el("li", { class: "empty-state" }, describeError(err))); });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const name = normalize(input.value);
    const id = slug(name);
    if (!id) { showToast("Enter a " + label + " name (letters or numbers).", "error"); return; }
    try {
      const ref = doc(db, col, id);
      if ((await getDoc(ref)).exists()) { showToast(name + " already exists.", "error"); return; }
      await setDoc(ref, { name, createdAt: serverTimestamp() });
      input.value = "";
      showToast(label[0].toUpperCase() + label.slice(1) + " added.", "success");
    } catch (err) { fail(err); }
  });

  async function remove(item) {
    try {
      const used = await getDocs(query(collection(db, "timetable"), where(usedBy, "==", usedBy === "classId" ? item.id : item.name), limit(1)));
      if (!used.empty) { showToast(item.name + " is used in the timetable. Remove those entries first.", "error"); return; }
      if (!await confirmDialog(`Delete ${label} "${item.name}"?`, { confirmText: "Delete", danger: true })) return;
      await deleteDoc(doc(db, col, item.id));
      showToast(label[0].toUpperCase() + label.slice(1) + " deleted.", "success");
    } catch (err) { fail(err); }
  }
}

manage({ col: "classes", label: "class", listId: "classList", formId: "classForm", inputId: "className",
  normalize: v => squash(v).toUpperCase(), usedBy: "classId" });
manage({ col: "subjects", label: "subject", listId: "subjectList", formId: "subjectForm", inputId: "subjectName",
  normalize: squash, usedBy: "subject" });
