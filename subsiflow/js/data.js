/* ==========================================================
   SubsiFlow - data.js
   Firestore operations that must stay consistent. Every important
   assignment runs in a TRANSACTION, using "lock" documents so that
   double-booking is refused (the Security Rules make sure only admins
   can write these documents):

   timetable/{day}_{period}_{classId}      one entry per class slot
   teacherSlots/{teacherId}_{day}_{period} one regular class per teacher slot
   absences/{teacherId}_{date}             one absence per teacher per day
   substitutions/{date}_{period}_{classId} one substitution per class slot
   subLocks/{teacherId}_{date}_{period}    one substitution per teacher slot

   Lines marked "FIX" are changes made after code review.
   ========================================================== */

import { db } from "./firebase-config.js";
import {
  collection, doc, getDoc, getDocs, deleteDoc, query, where,
  runTransaction, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { appError, timetableId, teacherSlotId, absenceId, subLockId } from "./utils.js";

export const DEFAULT_SETTINGS = {
  schoolName: "My School",
  periodsPerDay: 8,
  workingDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
};

export async function loadSettings() {
  try {
    const snap = await getDoc(doc(db, "settings", "general"));
    return { ...DEFAULT_SETTINGS, ...(snap.exists() ? snap.data() : {}) };
  } catch (err) {
    console.error("Could not load settings, using defaults", err);
    return { ...DEFAULT_SETTINGS };
  }
}

/** Firestore rejects undefined values, so an admin with no display name is stored as "Admin". */
const who = name => name || "Admin";

/* ---------- notifications ---------- */
function notify(tx, n) {
  tx.set(doc(collection(db, "notifications")), { ...n, createdAt: serverTimestamp() });
}
const slotText = s => `${s.className}, period ${s.period}, ${s.subject}, ${s.date}`;
const slotFields = s => ({
  date: s.date, day: s.day, period: s.period, classId: s.classId, className: s.className, subject: s.subject,
  absentTeacherId: s.absentTeacherId, absentTeacherName: s.absentTeacherName, absenceId: s.absenceId
});

/* ---------- timetable ---------- */
/** Creates or edits a timetable entry. `old` is the entry being edited (or null). */
export async function saveTimetableEntry(old, e) {
  const newId = timetableId(e.day, e.period, e.classId);
  const newLockId = teacherSlotId(e.teacherId, e.day, e.period);
  const entryRef = doc(db, "timetable", newId);
  const lockRef = doc(db, "teacherSlots", newLockId);
  const oldRef = old ? doc(db, "timetable", timetableId(old.day, old.period, old.classId)) : null;

  await runTransaction(db, async tx => {
    const entrySnap = await tx.get(entryRef);
    const lockSnap = await tx.get(lockRef);
    // FIX: read the entry being edited from the database instead of trusting the copy held by the browser,
    // so we always release the lock that entry really owns.
    const oldSnap = oldRef ? await tx.get(oldRef) : null;
    const prev = oldSnap && oldSnap.exists() ? oldSnap.data() : null;
    const oldId = prev ? oldRef.id : null;
    const oldLockId = prev ? teacherSlotId(prev.teacherId, prev.day, prev.period) : null;

    if (entrySnap.exists() && newId !== oldId) {
      const x = entrySnap.data();
      throw appError("app/class-busy", `${e.className} already has ${x.subject} (${x.teacherName}) on ${e.day}, period ${e.period}.`);
    }
    if (lockSnap.exists() && newLockId !== oldLockId) {
      throw appError("app/teacher-busy", `${e.teacherName} already teaches ${lockSnap.data().className} on ${e.day}, period ${e.period}.`);
    }

    if (prev && oldId !== newId) tx.delete(oldRef);
    if (prev && oldLockId !== newLockId) tx.delete(doc(db, "teacherSlots", oldLockId));

    tx.set(entryRef, {
      day: e.day, period: e.period, classId: e.classId, className: e.className, subject: e.subject,
      teacherId: e.teacherId, teacherName: e.teacherName,
      createdAt: entrySnap.exists() ? (entrySnap.data().createdAt ?? serverTimestamp()) : serverTimestamp(), // FIX: never undefined
      updatedAt: serverTimestamp()
    });
    tx.set(lockRef, { teacherId: e.teacherId, day: e.day, period: e.period, classId: e.classId, className: e.className, entryId: newId });
  });
}

/** FIX: deleted inside a transaction using the stored entry, so the right teacher lock is released. */
export async function deleteTimetableEntry(e) {
  const ref = doc(db, "timetable", timetableId(e.day, e.period, e.classId));
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const cur = snap.data();
    tx.delete(ref);
    tx.delete(doc(db, "teacherSlots", teacherSlotId(cur.teacherId, cur.day, cur.period)));
  });
}

/* ---------- absences ---------- */
/** Creates or updates the absence for this teacher+date. Returns { id, created }. */
export async function saveAbsence(a, adminName) {
  const id = absenceId(a.teacherId, a.date);
  const ref = doc(db, "absences", id);
  let created = false;

  await runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    created = !snap.exists();
    tx.set(ref, {
      teacherId: a.teacherId, teacherName: a.teacherName, date: a.date,
      type: a.type, periods: a.type === "full" ? [] : a.periods, reason: a.reason || "",
      createdBy: snap.exists() ? snap.data().createdBy || who(adminName) : who(adminName),
      createdAt: snap.exists() ? (snap.data().createdAt ?? serverTimestamp()) : serverTimestamp(), // FIX: never undefined
      updatedAt: serverTimestamp()
    });
  });

  // Periods that are no longer covered by the absence lose their substitution.
  if (a.type !== "full") {
    const subs = await getDocs(query(collection(db, "substitutions"), where("absenceId", "==", id)));
    for (const d of subs.docs) {
      if (!a.periods.includes(d.data().period)) await cancelSubstitution({ id: d.id }, adminName, true);
    }
  }

  // FIX: a teacher who is now absent can no longer cover other classes in those periods.
  const covers = await getDocs(query(collection(db, "substitutions"),
    where("substituteTeacherId", "==", a.teacherId), where("date", "==", a.date)));
  for (const d of covers.docs) {
    const s = d.data();
    if (s.status !== "approved" && s.status !== "pending") continue;
    if (a.type === "full" || a.periods.includes(s.period)) {
      await cancelSubstitution({ id: d.id }, adminName, s.status !== "approved");
    }
  }
  return { id, created };
}

/** Deletes an absence and every substitution that depended on it. */
export async function deleteAbsence(a, adminName) {
  const id = absenceId(a.teacherId, a.date);
  const subs = await getDocs(query(collection(db, "substitutions"), where("absenceId", "==", id)));
  for (const d of subs.docs) await cancelSubstitution({ id: d.id }, adminName, true);
  await deleteDoc(doc(db, "absences", id));
}

/* ---------- substitutions ---------- */
/** Approves (or changes) the substitute for a slot. All checks run inside one transaction. */
export async function assignSubstitute(slot, teacher, adminName) {
  const subRef = doc(db, "substitutions", slot.key);
  const lockRef = doc(db, "subLocks", subLockId(teacher.teacherId, slot.date, slot.period));
  const ownRef = doc(db, "teacherSlots", teacherSlotId(teacher.teacherId, slot.day, slot.period));
  const absRef = doc(db, "absences", absenceId(teacher.teacherId, slot.date));
  const absentRef = doc(db, "absences", slot.absenceId);
  const entryRef = doc(db, "timetable", timetableId(slot.day, slot.period, slot.classId));

  await runTransaction(db, async tx => {
    const subSnap = await tx.get(subRef);
    const lockSnap = await tx.get(lockRef);
    const ownSnap = await tx.get(ownRef);
    const absSnap = await tx.get(absRef);
    const absentSnap = await tx.get(absentRef);
    const entrySnap = await tx.get(entryRef);
    const prev = subSnap.exists() ? subSnap.data() : null;

    // FIX: the slot must still exist (absence and timetable entry), otherwise we would create an orphan.
    if (!absentSnap.exists() || !entrySnap.exists()) {
      throw appError("app/stale", "This absence or class period has changed. Refresh the page and try again.");
    }
    if (prev && prev.status === "approved" && prev.substituteTeacherId === teacher.teacherId) {
      throw appError("app/already", teacher.fullName + " is already assigned to this period.");
    }
    if (lockSnap.exists() && lockSnap.data().subId !== slot.key) {
      throw appError("app/teacher-busy", `${teacher.fullName} is already covering another class in period ${slot.period}.`);
    }
    if (ownSnap.exists()) {
      throw appError("app/teacher-busy", `${teacher.fullName} has a regular class in period ${slot.period}.`);
    }
    if (absSnap.exists()) {
      const abs = absSnap.data();
      if (abs.type === "full" || (abs.periods || []).includes(slot.period)) {
        throw appError("app/teacher-absent", `${teacher.fullName} is absent in period ${slot.period}.`);
      }
    }

    const changed = !!prev && prev.status === "approved";
    if (changed) {
      tx.delete(doc(db, "subLocks", subLockId(prev.substituteTeacherId, slot.date, slot.period)));
      notify(tx, { type: "cancel", audience: "teacher", recipientId: prev.substituteTeacherId,
        title: "Substitution cancelled", message: slotText(slot) });
    }

    tx.set(lockRef, { teacherId: teacher.teacherId, date: slot.date, period: slot.period, subId: slot.key });
    tx.set(subRef, {
      ...slotFields(slot),
      substituteTeacherId: teacher.teacherId, substituteTeacherName: teacher.fullName,
      status: "approved", rejectedTeachers: prev ? prev.rejectedTeachers || [] : [],
      decidedBy: who(adminName), decidedAt: serverTimestamp(),
      createdAt: prev ? (prev.createdAt ?? serverTimestamp()) : serverTimestamp(), updatedAt: serverTimestamp() // FIX: never undefined
    });

    notify(tx, { type: changed ? "change" : "assignment", audience: "teacher", recipientId: teacher.teacherId,
      title: changed ? "Substitution changed" : "New substitution", message: `${slotText(slot)} (covering ${slot.absentTeacherName})` });
    notify(tx, { type: changed ? "change" : "assignment", audience: "class", classId: slot.classId, className: slot.className,
      title: "Substitution", message: `${slotText(slot)}: ${teacher.fullName} will take the class (${slot.absentTeacherName} is absent).` });
  });
}

/** Rejects a pending suggestion; that teacher will not be suggested again for this slot. */
export async function rejectSubstitution(subId, adminName) {
  const ref = doc(db, "substitutions", subId);
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists() || snap.data().status !== "pending") throw appError("app/not-pending", "This suggestion is no longer pending.");
    const cur = snap.data();
    tx.update(ref, {
      status: "rejected",
      rejectedTeachers: [...new Set([...(cur.rejectedTeachers || []), cur.substituteTeacherId])],
      decidedBy: who(adminName), decidedAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
  });
}

/**
 * Cancels an approved substitution (frees the teacher and notifies everyone).
 * With remove=true the substitution record is deleted instead of marked cancelled.
 */
export async function cancelSubstitution(sub, adminName, remove = false) {
  const ref = doc(db, "substitutions", sub.id);
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const cur = snap.data();
    if (cur.status === "approved") {
      tx.delete(doc(db, "subLocks", subLockId(cur.substituteTeacherId, cur.date, cur.period)));
      notify(tx, { type: "cancel", audience: "teacher", recipientId: cur.substituteTeacherId,
        title: "Substitution cancelled", message: slotText(cur) });
      notify(tx, { type: "cancel", audience: "class", classId: cur.classId, className: cur.className,
        title: "Substitution cancelled", message: `${slotText(cur)}: ${cur.substituteTeacherName} will no longer take this period.` });
    } else if (!remove) {
      throw appError("app/not-approved", "Only approved substitutions can be cancelled.");
    }
    if (remove) tx.delete(ref);
    else tx.update(ref, { status: "cancelled", decidedBy: who(adminName), decidedAt: serverTimestamp(), updatedAt: serverTimestamp() });
  });
}

/** Saves automatic suggestions as "pending" (never overwrites approved/pending slots). */
export async function writeSuggestions(results) {
  let saved = 0;
  for (const { slot, pick } of results) {
    if (!pick) continue;
    const ref = doc(db, "substitutions", slot.key);
    // FIX: count after the transaction finishes (the callback can run more than once).
    const wrote = await runTransaction(db, async tx => {
      const snap = await tx.get(ref);
      const prev = snap.exists() ? snap.data() : null;
      if (prev && (prev.status === "approved" || prev.status === "pending")) return false;
      tx.set(ref, {
        ...slotFields(slot),
        substituteTeacherId: pick.teacherId, substituteTeacherName: pick.fullName,
        status: "pending", rejectedTeachers: prev ? prev.rejectedTeachers || [] : [],
        createdAt: serverTimestamp(), updatedAt: serverTimestamp()
      });
      return true;
    });
    if (wrote) saved++;
  }
  return saved;
}
