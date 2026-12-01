/* ==========================================================
   SubsiFlow - classes.js : classes and subjects (admin only)
   classes/{slug}  -> name, createdAt     e.g. classes/8a  {name:"8A"}
   subjects/{slug} -> name, createdAt     e.g. subjects/maths {name:"Maths"}
   The slug is the document ID, so duplicates are impossible.
   A name that is still used (timetable, teachers, students) cannot be deleted.
   ========================================================== */

import { requireRole } from "./auth.js";
import { renderAdminShell, showToast, confirmDialog, describeError } from "./common.js";
import { el, slug, appError } from "./utils.js";
import { db } from "./firebase-config.js";
import {
  collection, doc, onSnapshot, runTransaction, deleteDoc, getDocs, query, where, limit, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const { profile } = await requireRole(["admin"]);
renderAdminShell({ active: "classes", title: "Classes & Subjects", profile });

const used = async q => !(await getDocs(query(...q, limit(1)))).empty;

function manager({ col, singular, formId, inputId, listId, normalize, usedBy }) {
  const form = document.getElementById(formId);
  const input = document.getElementById(inputId);
  const list = document.getElementById(listId);

  onSnapshot(collection(db, col), snap => {
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    list.replaceChildren();
    if (items.length === 0) list.appendChild(el("li", { class: "empty-state" }, "No " + singular + "s yet."));
    items.forEach(item => list.appendChild(el("li", {},
      el("span", {}, item.name),
      el("button", { type: "button", class: "btn btn-danger btn-sm", onclick: () => remove(item) }, "Delete"))));
  }, err => { console.error(err); showToast(describeError(err), "error"); });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const name = normalize(input.value);
    const id = slug(name);
    if (!id) { showToast("Enter a " + singular + " name using letters or numbers.", "error"); return; }
    try {
      const ref = doc(db, col, id);
      await runTransaction(db, async tx => {
        if ((await tx.get(ref)).exists()) throw appError("app/exists", `"${name}" already exists.`);
        tx.set(ref, { name, createdAt: serverTimestamp() });
      });
      input.value = "";
      showToast(`${name} added.`, "success");
    } catch (err) { showToast(describeError(err), "error"); }
  });

  async function remove(item) {
    try {
      const reason = await usedBy(item);
      if (reason) { showToast(`Cannot delete ${item.name}: ${reason}`, "error"); return; }
      if (!(await confirmDialog(`Delete ${singular} "${item.name}"?`, { confirmText: "Delete", danger: true }))) return;
      await deleteDoc(doc(db, col, item.id));
      showToast("Deleted.", "success");
    } catch (err) { showToast(describeError(err), "error"); }
  }
}

manager({
  col: "classes", singular: "class", formId: "classForm", inputId: "classInput", listId: "classList",
  normalize: v => v.trim().replace(/\s+/g, " ").toUpperCase(),
  usedBy: async item => {
    if (await used([collection(db, "timetable"), where("classId", "==", item.id)])) return "it is used in the timetable.";
    if (await used([collection(db, "students"), where("classId", "==", item.id)])) return "students are enrolled in it.";
    if (await used([collection(db, "teachers"), where("classes", "array-contains", item.name)])) return "it is assigned to a teacher.";
    return null;
  }
});

manager({
  col: "subjects", singular: "subject", formId: "subjectForm", inputId: "subjectInput", listId: "subjectList",
  normalize: v => v.trim().replace(/\s+/g, " "),
  usedBy: async item => {
    if (await used([collection(db, "timetable"), where("subject", "==", item.name)])) return "it is used in the timetable.";
    if (await used([collection(db, "teachers"), where("subjects", "array-contains", item.name)])) return "a teacher teaches it.";
    return null;
  }
});
