# Plan: CTF Team Hub, "Flamboyant" edition

Status: **approved on 2026-12-23**, with the recommended answer to every open question. Branch: `flamboyant`.

| Step | State |
|---|---|
| 1. Event board | done |
| 2. Capacity | done |
| 3. Progress over time | done |
| 4. AI assistant | done |
| 5. AI eval set and CI | done |
| 6. Visual polish | done |

Not verified yet: the Ollama adapter against a real model (Ollama is not installed on this PC), the CI workflow on GitHub (nothing was pushed) and the Docker image (Docker was not running).

Changes to the plan made in step 1:
- The update endpoint is `PUT /api/challenges/{id}` with all editable fields, not `PATCH`. Reason: a null assignee then clearly means "nobody".
- Status and assignee are changed with dropdowns, not buttons. Reason: a native dropdown is keyboard accessible and takes less room on a card.
- The demo event is placed around the current time instead of on fixed dates, so new solves fall inside the event. Tests use a fixed clock.
- (Step 2) Planned hours are the work left on unsolved challenges (estimate minus hours spent, never below zero), and a player is overloaded when planned is more than the hours left (available minus spent). Reason: comparing the full estimate with the full availability would miss someone who already used most of their hours.
- (Step 3) The burn-up series has one sample per full hour plus one at "now", so a fresh solve shows up at once and the line never runs into the future.
- From step 3 on the steps run without a stop in between, as Sheldon asked on 2026-12-23.
- (Step 4) The read-only API records which functions an adapter called, so the sources shown in the UI are a fact and not a claim by the adapter.
- (Step 5) The eval runner is a JUnit test with one dynamic test per question. CI calls Maven as `sh ./mvnw`, because `mvnw` is not marked executable in git.
- (Step 6) Single-key shortcuts can be switched off in the help dialog, and the theme is dark only.
- The "I am" dropdown moves to step 6, where the "assign to me" shortcut needs it.

## 1. What exists now

| Part | What is there |
|---|---|
| Backend | Java 25, Spring Boot 4.1.1 (webmvc, validation, actuator), Maven wrapper. One record `Challenge(name, category, points, status, assignee)` and one endpoint `GET /api/challenges` that returns six hard-coded challenges. |
| Frontend | Angular 22 (standalone, signals), TypeScript 6, Vitest. One `App` component: three columns (open, in progress, solved) and a team score. Plain CSS, light theme. |
| Data | **No database and no write actions.** Everything is a fixed list in `ChallengeController`. There are no events, no players, no hours and no timestamps. |
| Run | `backend: ./mvnw spring-boot:run` (port 8081), `frontend: npm start` (port 4200, proxies `/api`). One Docker image holds both. |
| Tests | Backend: 2 tests (context loads, one controller test). Frontend: 1 component test. All pass today. |
| Build | `./mvnw package` and `npx ng build`. Both pass today. |
| Lint | **None.** Prettier is installed but has no script, and `prettier --check` currently fails on 9 files. |
| CI | **None.** There is no `.github/workflows`. |
| Secrets | `.env` is already in `.gitignore` and `.dockerignore`. There is no `.env.example` yet. |

### Important difference with the master prompt
The master prompt describes the internship stack (React, Python engine). This repo is **Angular + Spring Boot**. I keep this stack, as the prompt asks. In practice:

- The "Python data engine" becomes plain Java service classes in the backend.
- The read-only functions get Java names: `getChallenges`, `getCapacity`, `getProgress`.
- The eval "script" becomes a JUnit test plus a Maven command, so no second language is needed.

None of the six features is impossible in this stack, so I do not need to add anything new.

## 2. How each feature fits

### Foundation (part of step 1)
The features need data that does not exist yet, so step 1 starts with the model:

- `CtfEvent(id, name, start, end)`
- `Player(name, availableHours)`
- `Challenge` gains: `id`, `eventId`, status `STUCK`, `estimateHours`, `hoursSpent`, `solvedAt`, `firstBlood`.
- An `EventStore` class that keeps everything **in memory**, filled with invented demo data at startup. Reason: the rules say no new database, and an in-memory store behind one class is the smallest thing that allows write actions. A real database can replace that one class later.

### 1. Event board
- Backend: `GET /api/events`, `GET /api/events/{id}/challenges`, `PATCH /api/challenges/{id}` (status, assignee, hours spent). Validation with the existing validation starter.
- Frontend: event picker, a fourth column "Stuck", and per card: category, points, assignee, hours spent, with buttons to change status and assignee.
- Reason for buttons and not drag and drop: buttons work with a keyboard out of the box and need no library.

### 2. Capacity
- Backend: `CapacityService` computes per player: available hours, planned hours (sum of estimates of their unsolved challenges), spent hours, remaining hours, and an `overloaded` flag. Team totals are the sum. `GET /api/events/{id}/capacity`.
- Frontend: a capacity panel with one bar per player and a warning label (text and icon, not only color) when planned is more than available.
- Reason for computing in the backend: the assistant needs the same numbers, so one source prevents two different answers.

### 3. Progress over time
- Backend: `ProgressService` builds a burn-up series from `solvedAt`: cumulative points per hour of the event, in total and per category, plus the total points available as the target line. `GET /api/events/{id}/progress`.
- Frontend: a hand-written SVG line chart component with a category toggle and a data table as text alternative.
- Reason for hand-written SVG: one line chart does not justify a chart library (YAGNI, no new dependency).

### 4. AI assistant (free)
- Backend, package `assistant`:
  - `interface Assistant { Answer ask(long eventId, String question); }`
  - `Answer(text, sources, adapter)` where `sources` lists which read-only functions were used.
  - `HubReadApi` with only `getChallenges`, `getCapacity`, `getProgress`. Both adapters get only this object, so they cannot write or run SQL.
  - `RuleBasedAssistant` (default): keyword matching for a small set of question types (who has capacity, who is overloaded, stuck per category, open per category, what to pick next, score and progress, who works on what). Unknown questions get an honest "I can answer these kinds of questions" reply.
  - `OllamaAssistant` (optional): calls the local Ollama HTTP API with the JDK `HttpClient`, sends the hub data as context, and falls back to the rule-based adapter when Ollama does not answer.
  - `POST /api/events/{id}/assistant`.
- Frontend: a chat panel; under each answer a line "Based on: getCapacity, getChallenges" and which adapter answered.
- Config: `OLLAMA_URL`, `OLLAMA_MODEL`, `ASSISTANT_ADAPTER` in `.env`, loaded with Spring's `spring.config.import=optional:file:.env[.properties]`. Add `.env.example`. Reason: Spring can read the file itself, so no dotenv package is needed.
- A paid adapter later only needs a third class that implements `Assistant`.

### 5. AI eval set
- `tests/ai_eval/questions.json`: about 20 questions, each with `mustContain` (and where useful `mustNotContain`) facts, against a fixed eval event so the answers never change.
- `tests/ai_eval/README.md`: how to run and how to read the report.
- Runner: a JUnit test in the backend that reads the JSON and prints pass or fail per question.
  - Rule-based: runs in the normal `./mvnw test`, so it runs in CI.
  - Ollama: `./mvnw test -Dai.eval.adapter=ollama`, by hand.
- CI: add `.github/workflows/ci.yml` (backend tests, frontend format check, tests and build). GitHub Actions is free for a public repo.
- Reason for JUnit and not a Python script: it reuses the existing test tooling and needs no second runtime.

### 6. Visual polish
- Dark theme with CSS variables, one color per category, checked for WCAG AA contrast. Category is always also shown as text.
- Short CSS animation when a card moves to solved, a small CSS-only confetti burst for first blood.
- Keyboard shortcuts: move between cards, change status, assign to me, open the assistant, `?` for a help overlay.
- Visible focus states, and `prefers-reduced-motion` switches all animation off.
- Reason for CSS only: no animation library is needed for two small effects.

## 3. Proposed order

I keep the order of the master prompt: **1 → 2 → 3 → 4 → 5 → 6**, one step at a time, stopping after each.

1. **Event board** first, because it creates the data model and write actions that everything else reads.
2. **Capacity** next, because it needs hours and assignees from step 1.
3. **Progress**, because it needs `solvedAt` from step 1.
4. **Assistant** after 1 to 3, because its three read-only functions are exactly the outputs of those steps.
5. **Eval set** right after the assistant, while the question types are fresh. CI is added here.
6. **Polish** last, so the styling is done once on a stable UI and not redone after each feature.

One small addition to step 1: a `lint` script (`prettier --check`) and a one-time format run, so "run lint" means something from the start.

## 4. Risks

| Risk | What I do about it |
|---|---|
| In-memory data is lost on restart. | Accepted for a practice project; demo data is reseeded. The store sits behind one class. |
| Burn-up needs solve times spread over an event. | The demo event gets invented `solvedAt` values, with fixed dates so tests are stable. |
| Rule-based matching is brittle for free wording. | Keep the question set small, answer honestly when a question is not recognized, and let the eval set guard it. |
| Ollama is not installed on this PC. | I test the adapter against a fake HTTP server. A real run needs you to install Ollama (free) and run the eval by hand. |
| Local model answers are not deterministic. | That is why only the rule-based adapter must pass in CI. |
| Prettier fails on 9 files today, probably Windows line endings. | Fix once in step 1 with a `.gitattributes` or `endOfLine` setting, as a separate small change. |
| Angular 22 and Spring Boot 4 are very new. | I check the installed versions' APIs instead of assuming older ones. |
| `App` component grows too big. | Split into small standalone components (board, capacity, chart, chat) as each feature arrives. No router and no state library. |
| README mentions CTFNote and a CTFtime import. | Out of scope here. I use only your code and invented demo data. |

## 5. Open questions

Each has my recommendation; say "ok" to accept them all.

1. **Persistence:** in-memory with demo data (recommended), or do you want a database now? A database would be a new dependency and needs your approval.
2. **Assignee:** one player per challenge (recommended, keeps capacity maths simple), or several?
3. **Time spent:** typed in as hours per challenge (recommended), or a start/stop timer?
4. **Planned capacity:** each challenge gets an `estimateHours` field and planned = sum of estimates of a player's unsolved challenges. Agree?
5. **First blood:** the hub has no data about other teams, so I propose a "first blood" checkbox when you mark a challenge solved. Agree?
6. **CI:** add GitHub Actions in step 5 (recommended), or already in step 1?
7. **"Me":** there are no accounts, so "assign to me" needs a simple "I am: [player]" dropdown stored in the browser. Agree? Real accounts stay out of scope.
8. **Language:** UI and code stay in English, `LEARNING.md` in Dutch. Agree?

## Extra after the six steps: art and game layer (23 December 2026)

Not in the master prompt; asked for afterwards.

- **Art:** nine PNG files in `frontend/public/art` (category icons, first-blood sprite, logo, empty column). Decoration only, empty alt text.
- **Game layer:** `game/GameService` works out XP, levels, a leaderboard, four badges and four team milestones from the board. Nothing extra is stored. Endpoint: `GET /api/events/{id}/game`.
- **Deviation from the master prompt:** the assistant got a fourth read-only function, `getGame`, next to the three the prompt names. It only reads, like the others.
- **Rules:** XP = points of solved challenges + 100 per first blood; a level every 200 XP; hours logged give no XP. Milestones at 25, 50, 75 and 100% of the event's points.
- **Frontend:** leaderboard panel, level chip in the capacity panel, milestone marks on the burn-up chart, toasts and CSS animations for level-up, badge, rank change and milestone. All switch off with reduced motion.
- **Eval:** five game questions added, 27 in total.
- **Known limits:** "Speedrunner" trusts the hours a player logs; milestones use solve order, so reopening a challenge can un-reach one; celebrations only show for changes made in this browser tab.

## Round two (from 23 December 2026, goal until Sat 26 Dec 03:00)

Each step is done when: backend tests green, frontend lint, tests and build green, used in
the browser as team member and as admin on desktop and phone width, committed.

| # | Step | Files (main ones) | Status |
|---|---|---|---|
| R1 | Pass on phone width: no sideways scroll, 44 px touch targets, dialog fits | `styles.css`, `app.css`, `capacity-panel.css` | done |
| R2 | Admin mode (Q1): add, edit, delete challenges; set a player's hours | `backend/.../event/*`, new `admin-panel.*`, `app.*` | done |
| R3 | Activity log (Q2): feed panel, Unstuck badge, assistant question | new `backend/.../activity/*`, `game/*`, new `activity-panel.*` | done |
| R4 | Auto refresh (Q3): poll every 10 s while visible, not while typing | `app.ts` | done |
| R5 | Pass: loading states, art in empty states | `app.*`, `activity-panel.*` | done (loading text for board and panels) |
| R6 | Board filter (search, category, only mine) and event countdown (Q6, Q7) | new `board-filter.*`, `event-countdown.*`, `app.*` | done |
| R7 | Pass by using it: board above the panels, error message sticks in view and can be dismissed | `app.*` | done |
| R8 | Admin adds an event; activity cap per event; empty state for the progress chart (Q9) | `backend/.../event/*`, `admin-panel.*`, `burnup-chart.*`, `app.*` | done |
| R9 | Notes per challenge (Q10): text on the card, saved when leaving the field | `backend/.../event/*`, `challenge/Note*`, `challenge-card.*`, `app.*` | done |
| R10 | Light theme with a switch in the header (Q10) | `styles.css`, `app.*` | done |
| R11 | Admin edits and deletes an event (Q10) | `backend/.../event/*`, `admin-panel.*`, `app.*` | done |
| R12 | Save and load the whole state as a JSON file (Q10) | `backend/.../event/HubState*`, `EventStore`, `admin-panel.*`, `app.*` | done |
| R13 | Sort the cards in a column: board order, points, points per hour (Q12) | `board-filter.*`, `app.*` | done |
| R14 | Summary panel for a finished event (Q12) | `event-summary.*`, `app.*` | done |

## Round three (new goal of 24 Dec: keep going until Sat 26 Dec 03:00, push each commit)

| Step | What | Files | State |
|---|---|---|---|
| R15 | Assistant answers about notes and how the event went (Q13) | `backend/.../assistant/**`, `tests/ai_eval/questions.json` | done |
| R16 | State kept in a file across restarts, off by default (Q13) | `EventStore`, new `StateFile`, `application.properties`, `.env.example` | done |
| R17 | Work timer on a card that adds to the hours spent (Q13) | `challenge-card.*`, new `work-timer.*` | done |
| R18 | "Needs attention" panel with its own endpoint (Q14) | new `attention` package, `attention-panel.*`, `app.*`, `hub.service.ts` | done |
| R19 | Clear answers to wrong requests on every endpoint (Q14) | `EventController`, `EventStore` validation, `ApiErrors`, `ApiErrorsTest` | done |
| R20 | Summary download as Markdown; guard on a timer over 8 h (Q14) | `event-summary.*`, `challenge-card.*`, `work-timer.*` | done |
| R21 | Strict JSON; range checks on a loaded state (Q15) | Jackson config, `EventStore.importState`, tests | done |
| R22 | Page recovers when the backend comes back (Q15) | `app.*` | done |
| R23 | Assistant panel: examples, clear, keep the log (Q15) | `assistant-panel.*` | done |
| R24 | Suggested plan: who takes which open challenge (Q16) | new `plan` package, `plan-panel.*`, `app.*`, `hub.service.ts` | done |
| R25 | Forecast on the progress chart (Q16) | `burnup-chart.*`, `burnup-forecast.*` | done |
| R26 | A note shows who changed it last and when (Q16) | `challenge/Note*`, `EventStore` notes, `HubState`, `challenge-card.*`, `app.*` | done |
| R27 | Collapsible panels and a jump bar (Q17) | new `panel-section.*`, `panel-nav.*`, `app.html` | done |
| R28 | Assistant answers from the plan and the attention list (Q17) | `assistant/**`, `tests/ai_eval/questions.json` | done |
| R29 | Activity log covers every board change, with a filter (Q17) | `activity/**`, `EventStore` logging, `activity-panel.*` | done |
| R30 | Docker image with a writable volume for the state file (Q17) | `Dockerfile`, `README.md` | done |
| R31 | "My work" panel for the player at "I am" (Q18) | new `my-work-panel.*`, `app.*` | done |
| R32 | Add several challenges at once (Q18) | `EventController`, `EventStore`, `admin-panel.*`, new `bulk-challenges.*` | done |
| R33 | Undo the last change to a card (Q18) | new `undo-bar.*`, `app.*` | done |
| R34 | A panel that fails to load says so itself (Q19) | `app.*`, `panel-section.*`, new `panel-failure.*` | done |
| R35 | Summary: estimates against reality, per player, per category (Q19) | `event-summary.*` | done |
| R36 | Board filter by assignee and hide solved, remembered (Q19) | `board-filter.*`, `app.*` | done |
| R37 | Pinned team message per event (Q20) | `event/**`, new `pinned-message.*`, `admin-panel.*` | done |
| R38 | "Getting started" card on a first visit, two text fixes (Q20) | new `getting-started.*`, `app.*` | done |
| R39 | Assistant answers about one player and about estimates (Q20) | `assistant/**`, `tests/ai_eval/` | done |
| R40 | Assistant knows who is asking (Q21) | `assistant/**`, `assistant-panel.*` | done |
| R41 | Page survives a browser that refuses storage (Q21) | new `browser-storage.*`, storage users | done |
| R42 | Challenge can carry a link (Q21) | `challenge/**`, `EventStore`, `challenge-card.*`, `admin-panel.*` | done |
| R43 | Read-only wall view at `?view=wall` (Q22) | new `wall-view.*`, `main.ts` | done |
| R44 | Visible notices and four small fixes (Q22) | new `page-notice.*`, `app.*`, `admin-panel.*` | done |
| R45 | README rewritten from the code (Q22) | `README.md` | done |
| R46 | Security headers, content security policy, input limits (Q23) | new `SecurityFilter`, `angular.json` | done |
| R47 | Accessibility pass over the whole page (Q23) | templates, new `accessibility.spec.ts` | done |
| R48 | Running timers on the server, visible to the team (Q24) | `EventStore`, `work-timer.*`, `challenge-card.*` | done |
| R49 | Page stylesheet diet, header as its own landmark, skip link (Q24) | `app.html`, `app.css`, `styles.css` | done |
| R50 | Smoke script for a running hub (Q24) | new `scripts/smoke.sh` | done |
| R51 | Activity shows what is new since your last visit (Q25) | `activity-panel.*`, new `activity-seen.ts` | done |
| R52 | Write-up starter download from the event summary (Q25) | `event-summary.*`, new `writeup.ts` | done |
| R53 | Solve counts the server's timer; page opens on the running event (Q26) | `app.ts`, new `pick-event.ts` | done |
| R54 | Assistant and attention list know running timers (Q26) | `assistant/**`, `attention/**` | done |
| R55 | Wall shows who is working now (Q26) | `wall-view.*` | done |
| R56 | State file: flushed writes, one backup, status endpoint (Q27) | `StateFile`, new `StateStatus` | done |
| R57 | Timer: no lost time on a failed save, `t` shortcut (Q27) | `app.ts`, `shortcuts.ts` | done |
| R58 | Honest empty states and long names in every panel (Q27) | panel components | done |
| R59 | Admin can add, rename and remove players (Q28) | `EventStore`, `admin-panel.*`, `app.ts` | done |
| R60 | Page warns when changes are not saved; empty board sentence (Q28) | new `save-status.*`, `app.html` | done |
| R61 | Review of timers, players and state file: five defects fixed (Q29) | `EventStore`, `PlayerName` | done |
| R62 | README checked against the code (Q29) | `README.md` | done |
| R63 | Other tabs follow player changes; compact save warning (Q29) | `app.ts`, `save-status.*` | done |
| R64 | Review of the page's state handling: eighteen defects fixed (Q30) | `app.ts` | done |
| R65 | Backend loose ends: save retry, temp files, stricter load (Q30) | `StateFile`, `EventStore` | done |
| R66 | History on the card (Q30) | new `card-history.*` | done |
| R67 | Full history per challenge on open (Q30) | `EventController`, `card-history.*` | done |
| R68 | A card save sends only what changed (Q31) | `ChallengePatch`, `app.ts` | done |
| R69 | Assistant says what happened (Q31) | `assistant/**` | done |
| R70 | Frontend test cache off: no false green (Q31) | `angular.json` | done |
| R71 | Log records who made a change; assistant in local time (Q32) | `Activity`, `ActorHeader`, `actor-interceptor.ts` | done |
| R72 | Open page follows the event list (Q32) | `app.ts` | done |
| R73 | Review of the components: fourteen defects fixed (Q32) | `admin-panel.*` and others | done |
| R74 | Second backend review: negative zero hours, assistant names (Q33) | `Challenge`, `RuleBasedAssistant` | done |
| R75 | Failed note kept; deleted event without error flash; empty hub (Q33) | `app.ts`, `app.html` | done |
| R76 | Wall view stays one screen on a full board (Q33) | `wall-view.*` | done |
| R77 | Timer stop counts on the server, exactly once (Q34) | `EventStore`, `StoppedTimer`, `app.ts` | done |
| R78 | Small fixes: card hint, Caps Lock, blank names, years, rate (Q34) | `challenge-card.*`, `shortcuts.ts`, `admin-panel.*` | done |
| R79 | Colour contrast measured by script and adjusted (Q34) | `scripts/contrast.mjs`, `styles.css` | done |
| R80 | Challenge, event and pin edits do not overwrite a teammate (Q35) | `ChallengePatch`, `EventController`, `app.ts` | done |
| R81 | Compact cards for a big board (Q35) | `challenge-card*`, `board-filter*` | done |
| R82 | README checked against the code again (Q35) | `README.md` | done |
| R83 | A removed player's timers are counted; no "Overloaded by 0 h"; no state-file write when nothing changed (Q36) | `EventStore`, `StateFile`, `Capacity`, `PlanService` | done |
| R84 | `scripts/big-board.sh` fills a running hub with a 54-challenge event; a new badge also says "New" (Q36) | `scripts/big-board.sh`, `leaderboard-panel.*` | done |
| R85 | Second review of the page: eight interaction defects fixed (Q36) | `app.ts`, `challenge-card.ts` | done |
| R86 | Smoke script covers the newest endpoints: 83 checks (Q37) | `scripts/smoke.sh` | done |
| R87 | Third backend review and two follow-ups: one write per patch, `maxHours=NaN` refused, removed state file comes back, mixed patch logs new points (Q37) | `EventStore`, `StateFile`, timer controller | done |
| R88 | Suggested plan collapses long lists to five rows (Q37) | `plan-panel.*` | done |
| R89 | A deleted challenge disappears at once with a clear notice; removal confirmation counts fresh (Q37) | `app.ts`, `hub.service.ts` | done |
| R90 | README checked against the code after two rounds (Q38) | `README.md` | done |
| R91 | Assistant cuts long lists at ten; review with about 500 phrasings fixed wrong routing; eval 88 (Q38) | `RuleBasedAssistant`, `tests/ai_eval` | done |
| R92 | Review of the day's page changes: eight more defects fixed (Q38) | `app.ts` | done |
| R93 | Focus goes to the notices when your card disappears; two notices say more after an event switch (Q39) | `app.ts` | done |
| R94 | Assistant: `cut` flag on answers, "today" and "yesterday" for solves, eval 91; "List them all" button, full list unfolded (Q39) | `assistant/**`, `assistant-panel.*` | done |
| R95 | A challenge keeps the flag the team found: field with copy button, in the write-up, never on the wall or in assistant answers; smoke 90 checks (Q39) | `Challenge`, `ChallengePatch`, `EventStore`, `challenge-card.*`, `writeup.ts`, `scripts/*` | done |
| R96 | Flag reviewed: no flag news on the wall, a half-typed flag survives a column change, Copy takes what the field shows (Q40) | `wall-view.ts`, `challenge-card.*`, `app.ts` | done |
| R97 | A flag is one line; half-typed flag review fixes; a flag save names the flag it expects and a conflict asks "Keep theirs" or "Save mine" (Q41) | `ChallengePatch`, `EventStore`, `challenge-card.*`, `app.ts` | done |
| R98 | Ended event: progress counts late-marked solves, Summary names running timers, Capacity shows time spent only; assistant answers "Are we on track?" (Q42) | `ProgressService`, `event-summary.*`, `capacity-panel.*`, `RuleBasedAssistant` | done |
| R99 | Before the start and after the end: "My work", plan, attention and the assistant say the event is not running; smoke script 107 checks (Q43) | `my-work-panel.*`, `plan-panel.*`, `attention-panel.*`, `RuleBasedAssistant`, `scripts/smoke.sh` | done |

Done for a step: backend tests pass, used in the browser as member and as admin, committed in
Dutch and pushed to `flamboyant`. No long test runs; GitHub CI is out of minutes.

Builders: R2 and R3 both change `EventStore` and `EventController`, so they run one after
the other, not at the same time. Frontend-only work (R4, R5) can run next to a backend step.
