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

## Where it stands (23 Dec 2026, late evening)

- Round two steps R1 to R9 are done, tested and committed on `flamboyant`. Nothing is pushed.
- No builder is running and no worktree is left. Preview servers are stopped.
- The plan is empty. What is left needs Sheldon's call and is listed in `QUESTIONS.md`:
  Q4 (database), Q5 (badge art), Q10 (edit and delete an event, save and load state as
  JSON, a light theme), and whether he agrees with the picks already built (Q1, Q8).
- Not verified, and why, in `QUESTIONS.md` Q11: Ollama with a real model (not installed),
  the CI workflow on GitHub (needs a push), the Docker image (Docker Desktop not running).
  The jar built the Dockerfile's way was run and serves page, art and API.
- Builders: the Agent tool's worktree starts from `main`; every brief must tell the builder
  to `git merge --ff-only flamboyant` in its own worktree first. Take a builder's commit
  with `git cherry-pick`, run the tests yourself, then remove its worktree and branch.
- Never use `git add -A` while a worktree exists outside `.gitignore` (it is ignored now).
