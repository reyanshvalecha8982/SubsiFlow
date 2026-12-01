/* ==========================================================
   SubsiFlow - suggest.js
   The automatic substitute algorithm. Pure functions (no Firebase),
   unit tested in tests/suggest.test.mjs.

   A teacher is a candidate for a slot only if ALL are true:
     - not the absent teacher
     - not absent themselves on that date/period
     - has no regular class at that day/period
     - has no other substitution assigned at that date/period
     - was not rejected for this slot
   Ranking: teaches the subject, then teaches the class,
   then lowest substitution load that day, then name.
   ========================================================== */

import { dayOf, substitutionId, absenceId } from "./utils.js";

/** Periods that need cover on `date`, built from that date's absences + the timetable. */
export function slotsNeedingCover({ date, absences, timetable }) {
  const day = dayOf(date);
  const slots = [];
  for (const a of absences) {
    if (a.date !== date) continue;
    for (const e of timetable) {
      if (e.teacherId !== a.teacherId || e.day !== day) continue;
      if (a.type !== "full" && !(a.periods || []).includes(e.period)) continue;
      slots.push({
        key: substitutionId(date, e.period, e.classId),
        date, day, period: e.period, classId: e.classId, className: e.className, subject: e.subject,
        absentTeacherId: a.teacherId, absentTeacherName: a.teacherName,
        absenceId: a.id || absenceId(a.teacherId, date)
      });
    }
  }
  return slots.sort((x, y) => x.period - y.period || x.className.localeCompare(y.className));
}

/**
 * Free teachers for one slot, best first.
 * ctx: { teachers, timetable, absences, assigned: [{key, teacherId, date, period}], rejected: [teacherId] }
 */
export function findCandidates(slot, ctx) {
  const { teachers, timetable, absences, assigned = [], rejected = [] } = ctx;
  const subject = String(slot.subject).toLowerCase();
  const className = String(slot.className).toLowerCase();
  const out = [];

  for (const t of teachers) {
    if (t.teacherId === slot.absentTeacherId) continue;
    if (rejected.includes(t.teacherId)) continue;

    const absence = absences.find(a => a.teacherId === t.teacherId && a.date === slot.date);
    if (absence && (absence.type === "full" || (absence.periods || []).includes(slot.period))) continue;

    if (timetable.some(e => e.teacherId === t.teacherId && e.day === slot.day && e.period === slot.period)) continue;

    const others = assigned.filter(s => s.teacherId === t.teacherId && s.date === slot.date && s.key !== slot.key);
    if (others.some(s => s.period === slot.period)) continue;

    out.push({
      teacherId: t.teacherId,
      fullName: t.fullName,
      subjectMatch: (t.subjects || []).some(s => String(s).toLowerCase() === subject),
      classMatch: (t.classes || []).some(c => String(c).toLowerCase() === className),
      load: others.length
    });
  }

  return out.sort((a, b) =>
    Number(b.subjectMatch) - Number(a.subjectMatch) ||
    Number(b.classMatch) - Number(a.classMatch) ||
    a.load - b.load ||
    a.fullName.localeCompare(b.fullName));
}

/**
 * Greedy suggestions for many slots at once. Each pick counts as assigned
 * for the next slot, so nobody is suggested twice in the same period.
 * ctx adds: rejectedBySlot { [slotKey]: [teacherId] }
 */
export function suggestAll(slots, ctx) {
  const assigned = [...(ctx.assigned || [])];
  return slots.map(slot => {
    const candidates = findCandidates(slot, { ...ctx, assigned, rejected: (ctx.rejectedBySlot || {})[slot.key] || [] });
    const pick = candidates[0] || null;
    if (pick) assigned.push({ key: slot.key, teacherId: pick.teacherId, date: slot.date, period: slot.period });
    return { slot, pick, candidates };
  });
}
