# CTF Team Hub

Jira for CTFs: a hub for a team playing a capture the flag event. It has a board of challenges, shows who is on what and how many hours went into it, suggests a plan and has an assistant that answers questions about the event. All data is invented demo data and there is no login. It is a side project to learn Angular, Spring Boot and cloud deployment by making something I would use myself. Inspired by [CTFNote](https://github.com/TFNS/CTFNote); this is my own smaller take, written from scratch.

`backend/` is a REST API in Java 25 with Spring Boot 4. `frontend/` is Angular 22 with TypeScript. `scripts/` has the smoke test and `tests/ai_eval/` the question set for the assistant.

## Run it

### Locally

You need Java 25 and Node.js 24.15 or newer (Node 25 is not supported). Start the two parts in separate terminals.

```sh
# API on http://localhost:8081
cd backend
./mvnw spring-boot:run
```

```sh
# page on http://localhost:4200, forwards /api to the backend
cd frontend
npm install
npm start
```

In Windows cmd or PowerShell use `.\mvnw.cmd`.

### With Docker

One image holds both parts: Spring Boot serves the API and the built Angular app. It is a multi-stage build and runs as a non-root user.

```sh
docker build -t ctf-team-hub .
docker run --rm -p 8090:8080 ctf-team-hub   # open http://localhost:8090
# keep the data over a restart: a named volume and the state file in it
docker run --rm -p 8090:8080 -v ctfhub-data:/data -e HUB_STATE_FILE=/data/hub-state.json ctf-team-hub
# in Git Bash on Windows, put MSYS_NO_PATHCONV=1 in front, or /data is rewritten to a Windows path
```

## Features

The demo data has four players and two events: one that is running now and one that is over. The page opens on the event that is running, else the next one to start, else the last one that ended.

### As a team member

- Every challenge is a card that is open, in progress, stuck or solved, with category (web, crypto, pwn, reversing, forensics or misc), points, assignee, hours spent and an optional link. A solved card can be marked as first blood.
- Above the board: the team score, a countdown to the start or end, and the pinned message.
- Filter by name, category, assignee, "only mine" or "hide solved"; sort by points or points per hour. The browser tab remembers this per event.
- Pick your name under "I am" to get **My work**: your cards, suggestions for you and what you solved.
- A work timer per card, kept on the server, so the team sees who is working on what and for how long. Anyone can stop it. Stopping adds the time to the hours spent in one step on the server, so a lost answer or a second try never counts it twice. Solving a challenge counts its running timer too. For a timer over 8 hours the page asks first.
- A note per card, with who changed it last. The page asks before you overwrite a teammate's newer note. A note that could not be saved stays in the field, and leaving the field tries again.
- Compact cards: two lines per challenge, on by itself above 20 challenges; click the card, or press Enter, Space or `e`, for the controls.
- If you act on a card that a teammate has deleted in the meantime, the card goes away and a notice says so.
- Another tab in the same browser follows your "I am" choice.
- The last change to a card can be undone for 15 seconds.
- A history per card: everything the activity log still has about that challenge (the log keeps the newest 200 changes of an event).
- A flag field per card with a copy button, for the flag the team found. The wall view and the assistant never show it; the activity log only says who saved it. A flag you are typing stays in the field when the card moves to another column, and a save that would replace a teammate's flag asks first.
- A getting started card, a light theme, a skip link to the board and keyboard shortcuts.

Under the board, in panels that fold away:

- Needs attention, while the event runs: long stuck challenges, overloaded players, forgotten work timers (over 4 hours), valuable open challenges and unfinished work near the end.
- Suggested plan, while the event runs: who could take which open challenge, and what nobody has time for. Each of those two lists shows five rows, with a "Show all N" button for the rest.
- Capacity per player, a burn-up chart with a forecast, a leaderboard and an activity feed that marks what is new since your last visit in this browser. XP comes from solved points plus 100 for a first blood, with a level every 200 XP, badges and team milestones at 25, 50, 75 and 100% of the points. A badge that was just earned shows the word "New" for a moment.
- After an event ends: a summary per category and per player, estimates against reality, a Markdown download and a write-up starter with a section per solved challenge, its note and its flag.
- The assistant (see [How the assistant works](#how-the-assistant-works)). A list of more than ten items is cut, with a "List them all" button; "today" and "yesterday" work in questions about solves.

### Admin mode

A switch at the top of the page. It is a view, not security.

- Add, edit and delete challenges, also up to 50 at once, one `name, category, points, estimate hours, link` per line (the link is optional).
- Add, edit and delete events, and pin a message.
- Add, rename and remove players, and set their available hours. Removing a player unassigns their unfinished challenges, stops their timers and adds that time to the hours; solves keep the name and the points.
- Save the whole state to a file and load it back.

### Wall view

A read-only view for a second screen at `?view=wall`: score, countdown, pinned message, the four columns, the latest changes, who is working now (running timers) and the top three of the leaderboard. It refreshes every 10 seconds and is made to fit one screen without scrolling: a column that is too full ends in "+ N more", and on a board of more than 30 challenges an open column that does not fit shows counts per category instead. It shows the running event, else the first one; add `&event=<id>` to choose.

### Keyboard shortcuts

They do nothing while you type in a field.

| Key | What |
|---|---|
| `j` `k` | next or previous card |
| `o` `p` `x` `s` | set the focused card to open, in progress, stuck or solved |
| `m` | assign the focused card to me (pick "I am" first) |
| `b` | toggle first blood on a solved card |
| `t` | start or stop the timer of the focused card |
| `e` | open or close the focused compact card |
| `z` | undo the last change to a card |
| `/` | go to the assistant question box |
| `?` | show or hide the help, where shortcuts can also be switched off |
| `Esc` | close the help |

## Checks

### Tests, lint and build

```sh
cd backend
./mvnw test
./mvnw -q -B -DskipTests package
```

```sh
cd frontend
npm run lint                  # Prettier check; npm run format fixes it
npx ng test --watch=false
npm run build
npm run contrast              # color contrast
```

`./mvnw test` also runs the AI eval set with the rule-based assistant (see [tests/ai_eval/README.md](tests/ai_eval/README.md)). GitHub Actions runs the backend tests and the frontend lint, tests and build on every push and pull request.

`npm run contrast` computes the ratios for the color pairs listed in `frontend/scripts/contrast.mjs`, so a new color in a stylesheet needs a line there.

**Frontend tests and the cache.** Vitest's file cache is off (`fsModuleCache: false` in `frontend/vitest-base.config.mts`, loaded through `runnerConfig` in `angular.json`) and must stay off. Vitest keys that cache on the source file on disk, while Angular runs the bundle it builds in memory: after a change in `app.ts`, the tests kept running the old code and passed. This holds for `npx ng test` and `npm test` alike. A `node_modules/.vitest-cache` folder left from before is ignored and can be deleted. On a branch without this setting, delete that folder before every test run.

### Smoke test of a running hub

Start the hub first, then run one of these from the repository root (in Git Bash on Windows):

```sh
sh scripts/smoke.sh                          # the dev backend on http://localhost:8081
sh scripts/smoke.sh http://localhost:8090    # the Docker image, including the page
```

It creates its own event named `smoke test <time>` and two players whose names start with `smoke player <time>`, writes nothing outside those and removes them at the end, also when a check fails or you stop it. It needs `curl`. The dev backend serves no page, so the page checks are skipped there.

`sh scripts/big-board.sh [base-url]` adds a running event with 54 invented challenges, half played by your players, to check the pages with a full board.
Its solves and log entries are all dated now, because the API sets those times itself.
`sh scripts/big-board.sh --remove [base-url]` deletes that event again.

## API

Errors come back as a ProblemDetail whose `detail` says in plain English what to change: 400 for a wrong request, 404 for something that does not exist, 409 for a refused timer stop, pinned message or flag, 413 for a body over 1 MB. Endpoints marked "admin" are the ones admin mode uses; the server does not protect them.

| Method | Path | What |
|---|---|---|
| GET | `/api/events` | all events |
| GET | `/api/players` | the team |
| GET | `/api/events/{id}/challenges` | the board of one event |
| GET | `/api/events/{id}/capacity` | hours available, spent, planned and left, per player and for the team |
| GET | `/api/events/{id}/progress` | burn-up data: points solved so far at each hour, total and per category |
| GET | `/api/events/{id}/game` | leaderboard with XP, levels and badges, and team milestones |
| GET | `/api/events/{id}/activity` | the newest 50 changes |
| GET | `/api/challenges/{id}/activity` | all changes of one challenge that the log still has |
| GET | `/api/events/{id}/attention` | what needs attention now |
| GET | `/api/events/{id}/plan` | suggested plan; changes nothing |
| POST | `/api/events/{id}/assistant` | ask a `question` (at most 500 characters); optional `asker` (a player) and `timeZone` such as `Europe/Amsterdam` for the times in the answer, UTC when it is missing or unknown |
| GET | `/api/events/{id}/notes` | notes per challenge id |
| GET | `/api/events/{id}/notes/details` | notes with who wrote each one and when |
| GET | `/api/events/{id}/pin` | the pinned message; 204 when there is none |
| PUT | `/api/events/{id}/pin` | pin a message: `text` (at most 280 characters), optional `author`; a blank text removes it and gives 204. Optional `expected`: the `updatedAt` of the pin you last saw (`null` for none); when another one is there now, nothing changes and the answer is 409 with that `pin` |
| PATCH | `/api/challenges/{id}` | change only the fields in the body: `status`, `assignee` (`null` is nobody), `hoursSpent` or `addHours`, `firstBlood`, and for admins `name`, `category`, `points`, `estimateHours`, `link` (`null` clears it), and `flag` (the flag the team found, at most 200 characters; `null` or empty clears it). An empty body or an unknown field is refused. With `flag`, optional `expectedFlag`: the flag you last saw (`null` for none); when another one is there now and it is not the flag you send, nothing changes and the answer is 409 with that `flag` |
| PUT | `/api/challenges/{id}` | the same with all four values at once: `status`, `assignee`, `hoursSpent`, `firstBlood` |
| GET | `/api/events/{id}/timers` | running work timers per challenge id |
| PUT | `/api/challenges/{id}/timer` | start the timer (a JSON body, `{}` will do; optional `player` and `startedAt`; a `startedAt` more than 8 hours ago or in the future becomes now); a running one is kept and returned; a solved challenge is refused |
| DELETE | `/api/challenges/{id}/timer` | stop it and return it, 204 when none ran; adds no hours. With `?count=true` it adds the time to the hours in the same step and returns the `challenge` and the hours `added` (0 when none ran, so a retry is harmless); then `solve=true` also solves the challenge, and `maxHours=8` refuses a longer timer with 409 and its `elapsedHours`, leaving it running. A `maxHours` that is not a number gives 400. A count that breaks a card rule, such as solving a card with no assignee, gives 400 and the timer keeps running |
| PUT | `/api/challenges/{id}/notes` | set or clear a note: `text` (at most 2000 characters), optional `author` |
| POST | `/api/events` | admin: add an event: `name` (at most 60 characters), `start`, `end`, at most 7 days long; 201 |
| PATCH | `/api/events/{id}` | admin: change only the fields in the body: `name`, `start`, `end`. An empty body or an unknown field is refused |
| PUT | `/api/events/{id}` | admin: the same with all three values at once |
| DELETE | `/api/events/{id}` | admin: delete an event and everything on it, except the last event; 204 |
| POST | `/api/events/{id}/challenges` | admin: add a challenge: `name` (at most 80 characters), `category`, `points` (1 to 1000), `estimateHours` (above 0, at most 48), optional `link` (http or https, at most 300 characters); 201 |
| POST | `/api/events/{id}/challenges/bulk` | admin: add a list of 1 to 50 challenges, all or nothing; a name that is already in the event or twice in the list is refused; a refusal names the line; 201 |
| PUT | `/api/challenges/{id}/details` | admin: change name, category, points, estimate and link, all at once |
| DELETE | `/api/challenges/{id}` | admin: delete a challenge; 204 |
| PUT | `/api/players/{name}` | admin: set `availableHours` (0 to 48) |
| POST | `/api/players` | admin: add a player: `name` (at most 40 characters, no slashes) and `availableHours`; at most 100 players; 201 |
| POST | `/api/players/{name}/rename` | admin: give a player another `name`, everywhere it is used; sentences already in the activity log stay as written, and the name of a removed player who is still in the history is refused |
| DELETE | `/api/players/{name}` | admin: remove a player, except the last one; unfinished challenges become unassigned (in progress goes back to open), their timers stop with the time added to the hours (at most 1000), and solves, notes and the log keep the name; returns `unassigned` and `timersStopped` |
| GET | `/api/state` | admin: the whole state as one JSON object |
| PUT | `/api/state` | admin: replace the whole state, all or nothing; 204 |
| GET | `/api/state/status` | whether the state file is set and saving works: `file`, `lastSaved`, `lastError` |
| GET | `/actuator/health` | whether the backend is up (Spring Boot Actuator) |

Rules for a card, whichever way it is changed: an open one has no assignee, in progress and solved need one, and first blood only stays on a solved one. A PATCH that names an assignee on an open card, without a status, moves it to in progress. Solving adds the time of a running timer and stops it.

The board saves a card with the PATCH, so teammates who change different fields of one card at the same time do not undo each other; for the same field the last one wins.

A changing request can say who makes the change in the header `X-Hub-Player`: a player name as percent-encoded UTF-8 (`Ren%C3%A9`). The page sends the "I am" name. The activity log keeps it as `actor`; a name that is not on the team counts as unknown (`null`) and never fails the request. This is not a login: it is a label that anybody can set to any player.

## Configuration

All settings are optional environment variables. For a local run you can also copy `.env.example` to `.env` (never committed), in the repository root or in `backend/`.

| Variable | What it does | Default |
|---|---|---|
| `PORT` | port of the backend; the Docker image sets 8080 | `8081` |
| `HUB_STATE_FILE` | JSON file that keeps the data over a restart; empty is off | empty |
| `ASSISTANT_ADAPTER` | `rule-based` or `ollama` | `rule-based` |
| `OLLAMA_URL` | where Ollama runs | `http://localhost:11434` |
| `OLLAMA_MODEL` | model the assistant asks | `llama3.2` |
| `OLLAMA_TIMEOUT_SECONDS` | how long to wait for an answer | `60` |

The page in development always forwards to port 8081. If you change `PORT`, change `frontend/proxy.conf.json` too.

### The state file

- Without `HUB_STATE_FILE` every start gives fresh demo data. With it (for example `hub-state.json`, forward slashes also on Windows), the hub loads the file at start and writes it after every change. A save that changes nothing does not write it. If the file is removed while the hub runs, the next save writes it again. A file that cannot be read is left alone, and saving stays off until it is repaired or removed and the hub is restarted.
- The file is replaced in one step, so a crash or a full disk does not leave half a file. The version before the last save is kept as `<name>.bak`; to go back to it, stop the hub and copy it over the file. When the hub starts with a `.bak` but without the file, it renames the backup to `<name>.bak-<time>` so it is not overwritten. At start it also removes the temporary files (`<name>.<number>.tmp`) that a crash during a save left next to the file.
- `GET /api/state/status` shows whether saving works: `file` (a state file is set), `lastSaved` (when the file was last actually written; empty after a restart until something changes) and `lastError`. A failed write keeps the change in memory and is tried again every 30 seconds and at the next change, so look at this before you restart. While saving fails, the page shows a warning to everybody.

## Known limits

- The page sends only the changed fields of a card, a challenge or an event; when two people change the same field, the last one wins without a warning.
- No login. Admin mode is a view, not security: anyone who can reach the API can change or replace everything. Do not put this on a public server as it is.
- Security headers and input limits (including 1 MB per request) are in place; they do not replace a login, and there is no rate limit or HTTPS of its own.
- Data lives in memory unless the state file is set.
- A saved flag is stored as plain text like everything else and is shown to everyone who can open the hub.
- A state file above 1 MB cannot be loaded through the page or API (about twenty events with a full activity log); the file read at startup has no such limit.
- Run one backend instance: each instance has its own data.
- An open page asks for changes every 10 seconds, the players and events included; it waits while the tab is hidden or a field has the focus.
- The check before overwriting a note happens in the page; the API keeps the last write.
- Undo puts back the old values of what your change touched, so hours a teammate changed in those 15 seconds are overwritten.
- A timer cannot start more than 8 hours in the past through the timer endpoint. Within those 8 hours, the API cannot tell whether the time was really worked.
- Solve times cannot be set when you change a card: the hub dates a solve itself. Only loading a saved state brings in other times.
- Saving a challenge's details without changing anything still logs "was edited".
- A timer under 36 seconds adds nothing. Removing a player counts their running timers, capped at 1000 hours; deleting a challenge or an event drops its running timers.
- The question about a timer over 8 hours is asked by the page. A solve from a page that does not show the timer yet, or straight through the API, counts all of it.
- The assistant is rule-based by default and only understands the question types it knows.

Not built yet: importing events from CTFtime, locking a challenge to one person (anyone can change the assignee), writing and keeping writeups in the hub, team accounts, and deployment to AWS and Kubernetes.

## How the assistant works

It answers questions about the event you are looking at, and it only reads. Under each answer it shows which data the answer is based on and which adapter gave it. Some examples:

- "Who still has capacity?", "Which crypto challenges are stuck?", "What should we pick next?"
- "What should I do next?" (pick "I am" first)
- "Are we on track?" (the same straight-line forecast as the Progress panel)
- "What is everybody doing right now?" (from the running work timers)
- "What happened on Padding Oracle?", "Who worked on Baby RSA?", "What did Maya do today?", "What happened in the last 2 hours?", "What did I miss?" (from the activity log; the page sends your time zone, so times are yours)

The default adapter is rule-based: free, it recognises a fixed set of question types by their words, and a question it does not know gets a list of examples.

Optional: a local model through [Ollama](https://ollama.com). Run `ollama pull llama3.2` and set `ASSISTANT_ADAPTER=ollama`. The model gets the hub data as JSON together with the question. When Ollama does not answer, the rule-based assistant does and the panel says so. In Docker, `localhost` is the container itself, so set `OLLAMA_URL` to an address the container can reach. No paid API is used. The one measured run used a smaller model and did poorly; see [tests/ai_eval/README.md](tests/ai_eval/README.md).
