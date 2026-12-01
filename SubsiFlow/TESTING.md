# SubsiFlow - manual test checklist
Tick each item after the matching feature works against your Firebase project.

## Setup
- [ ] `index.html?check` shows "OK: Connected".
- [ ] Rules published; admin profile exists (role admin, active true).

## Login and roles (Phase 3)
- [ ] Wrong password -> clear error. Admin lands on admin.html, teacher on teacher.html, student on student.html.
- [ ] A teacher opening admin.html is redirected to teacher.html; logged-out users go to login.html.
- [ ] Setting a user's `active` to false blocks login.

## Data management (Phases 5-7)
- [ ] Classes/Subjects: duplicates refused; deleting a name that is in use is refused.
- [ ] Teachers: add (stays signed in as admin), duplicate ID refused, duplicate login refused, edit, delete, search/filter.
- [ ] Students: add with class, edit class, delete.
- [ ] Timetable: add/edit/delete; same teacher in two classes at one period REFUSED; two entries for one class slot REFUSED.
- [ ] Weekly grid for a class and for a teacher; filters by class/teacher/subject/day.

## Absences and substitutions (Phases 8-10)
- [ ] Record full-day and period absence; replace/edit/delete.
- [ ] Substitutions: Generate suggestions -> only free teachers, subject match first, nobody twice in a period.
- [ ] Approve works; approving the same teacher for a second class in that period is REFUSED.
- [ ] Reject -> that teacher is not suggested again for that period. Change and Cancel work.
- [ ] Deleting an absence removes its substitutions and sends cancel notices.

## Dashboards and notices (Phases 11-13)
- [ ] Teacher: today's schedule, free periods, weekly grid, duties, history, notifications update live.
- [ ] Student: sees only own class substitutions (try another class: nothing), announcements, class notices.
- [ ] Admin announcement to everyone / teachers / students / one class / one teacher reaches only the right people.

## Import / export (Phase 14)
- [ ] Export teachers, timetable, absences, substitutions.
- [ ] Import timetable CSV: bad rows reported with line numbers, double-booking rows rejected.

## Security (Phase 15)
- [ ] A teacher/student cannot read other people's data (browser console `getDocs` on `teachers` fails).
- [ ] A student cannot write anything.
