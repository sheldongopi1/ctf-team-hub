# Handover

For a fresh chat, or for me after a summary. Read `PLAN-flamboyant.md` and `QUESTIONS.md` too.

## Rules in force

- Master prompt (KISS, YAGNI, no costs, no new framework or database, secrets in `.env`).
- Goal from 23 Dec 2026: keep building on `flamboyant` until Sat 26 Dec 03:00 or "stop".
  Commit per finished step, in Dutch, Sheldon as only author, no AI lines.
  Never without Sheldon's word: push, merge to main, deploy, anything public or paid.
- Workflow guide: `C:/Users/Galap/.claude/workflow-guide.md`.
- Done for a feature: backend tests green, used in the browser as team member and admin,
  on desktop and phone width.

## How to check

- Backend: `cd backend && ./mvnw -q -B test`
- Frontend: `cd frontend && npm run lint && npx ng test --watch=false && npx ng build`
- Run: `.claude/launch.json` has `backend` (8081) and `frontend` (4200).

## State

See the table at the bottom of `PLAN-flamboyant.md`; it is the single list of what is done,
running and next.
