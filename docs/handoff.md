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

## Where it stopped (23 Dec 2026, evening, usage limit)

- Round two steps R1 to R6 are done, tested and committed on `flamboyant`. Nothing is pushed.
- No builder is running and no worktree is left. Preview servers are stopped.
- Next, in this order: a final pass in the browser over everything together (member and
  admin, desktop and phone), then new proposals in `QUESTIONS.md`. Ideas not yet written
  there: admin can add an event, and the 200-entry activity cap is shared by both events.
- Not verified: Ollama with a real model, the CI workflow on GitHub, the Docker image.
