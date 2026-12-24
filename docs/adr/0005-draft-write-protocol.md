# 0005. One module owns draft timetable writes

Status: accepted
Date: 2026-12-24

## Context
Nine callables changed the draft timetable, or deleted setup it depends on, and each assembled the same steps by hand: pick the year, read setup and lessons, respect the auto-fill lease (0003), take slot locks, check clashes, compare the preview token, write. No two did all of them. Retiming a period template could double-book a teacher, and a lesson could be saved for a teacher removed at the same moment. Options:
- A. Shared helpers that each callable calls in the right order. Flexible, but every caller still has to know the order and can still skip a step.
- B. One module that runs the whole protocol. A callable only parses its request and decides what changes.

## Decision
B, in `functions/src/lib/draftTimetable.ts`, with three entry points:
- `changeDraft` makes a change in one transaction. The callable passes a function from setup and lessons to the lessons, setup changes and summary. It can run more than once, so it has no side effects. Extra reads and side effects go in `onSave`, which runs after every check.
- `holdDraft` is for changes too big for one transaction (`applyAutoFill`). It takes the lease before it reads, and writes in chunks.
- `readDraft` is one consistent read that refuses while the lease is held (`publishYear`).

Rules that hold for every `changeDraft`:
- A change is refused when it creates a clash that was not there before. A clash that already exists does not block other work.
- A change that names the lessons it touches reads only those and what they could clash with, and locks their (day, teacher) and (day, class) slots. Any other change locks the whole year. One-lesson changes read the year lock, so the two kinds never pass each other.
- The preview token covers the summary, the changes and the clashes. `setClassTeachers` and `saveTemplate` accept a save without a token, so tabs opened before this change keep working.

## Consequences
- A new callable that changes the draft gets the lease, locks, clash check and stale check by calling `changeDraft`. Do not write to `entries` anywhere else.
- `functions/test/draftTimetable.test.ts` covers the protocol once. Callable tests cover only their own decisions.
- Every one-lesson save and delete now reads the setup inside its transaction. Saves to different slots still run side by side.
- Setup deletes are refused while an auto-fill is being saved.
- Relief stays outside this module (0002).
