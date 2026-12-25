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

- Round two steps R1 to R14 are done, tested and committed on `flamboyant`. 
- NEW GOAL (24 Dec): keep building until Sat 26 Dec 03:00 or "stop"; push EACH commit to
  `flamboyant` (allowed now); never merge to `main`, deploy, or spend money. No long test
  runs; GitHub CI is out of minutes, local checks decide.
- Round three R15 to R17 (Q13) is done, browser-checked and pushed. Round four R18 to R20
  (Q14) too. Round five R21 to R23 (Q15) too. Round six R24 to R26 (Q16) too. Round twenty-five R83 to R85 (Q36) too. Round twenty-six R86 to R89 (Q37) too. Round twenty-seven R90 to R92 (Q38) too. Rounds twenty-eight and twenty-nine R93 to R95 (Q39) too. Round thirty R96 (Q40) too. Round thirty-one R97 (Q41) too. Round thirty-two R98 (Q42) too. Round thirty-three R99 (Q43) too. Round seven R27 to R30 (Q17) too. Round eight R31 to R33 (Q18) too. Round nine R34 to R36 (Q19) too. Round ten R37 to R39 (Q20) too. Round eleven R40 to R42 (Q21) too. Round twelve R43 to R45 (Q22) too. Round thirteen R46 and R47 (Q23) too. Rounds fourteen to twenty-four, R48 to R82 (Q24 to Q35), are done and pushed; no builder is running. Open decisions for the owner are listed under Q26 and Q28 to Q35. Checks now also include `npm run contrast` from `frontend/`. The frontend test cache is switched off in `angular.json` since R70; a worktree that branched before that must delete `frontend/node_modules/.vitest-cache` before each run. Docker check with a state file: `-v <volume>:/data -e HUB_STATE_FILE=/data/hub-state.json`. If `mvnw test` seems to hang in a background shell, stop it and run it in the foreground. `sh scripts/smoke.sh [base-url]` checks a running hub (47 checks on the Docker image). After a frontend build change, re-check the page in the Docker image: the content security policy only bites there. The page tests' shared setup answers the pin request (interceptor `nothingPinned` in `app.spec.ts`).
  Docker from Git Bash: prefix `MSYS_NO_PATHCONV=1`, or a `/data` path becomes a Windows path.
  In the browser pane a scripted `focus()` does not fire the focus event; dispatch it yourself. Note: `preview_start backend` moves
  the browser tab to port 8081, so navigate back to 4200 afterwards. For builders:
  worktrees under `.claude/worktrees/`. Take each commit with `git cherry-pick`, run the tests, use it in the
  browser as member and admin, push, then remove the worktree and its branch.
- Older open calls for Sheldon are in `QUESTIONS.md`:
  Q4 (database), Q5 (badge art), Q11 (Docker, CI, Ollama), and whether he agrees with the picks already built (Q1, Q8).
- DISK: check free space on C: before any Docker work or download; it was full once.
  Docker Desktop is stopped.
- Docker image, Ollama with a real small model, and CI on GitHub are all checked (see
  `QUESTIONS.md` Q11). `flamboyant` is pushed (Sheldon's word, 24 Dec); CI is green.
  A later push needs his word again. Nothing is merged to `main`.
- Builders: the Agent tool's worktree starts from `main`; every brief must tell the builder
  to `git merge --ff-only flamboyant` in its own worktree first. Take a builder's commit
  with `git cherry-pick`, run the tests yourself, then remove its worktree and branch.
- Never use `git add -A` while a worktree exists outside `.gitignore` (it is ignored now).
