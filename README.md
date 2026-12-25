# CTF Team Hub

Jira for CTFs: a hub for a team playing a capture the flag event. It has a board of challenges, shows who is on what and how many hours went into it, suggests a plan and has an assistant that answers questions about the event. All data is invented demo data and there is no login. It is a side project to learn Angular, Spring Boot and cloud deployment by making something I would use myself. Inspired by [CTFNote](https://github.com/TFNS/CTFNote); this is my own smaller take, written from scratch.

`backend/` is a REST API in Java 25 with Spring Boot 4. `frontend/` is Angular 22 with TypeScript.

## Run it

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
```

`npm run contrast` (in `frontend/`) computes the ratios for the color pairs listed in `frontend/scripts/contrast.mjs`, so a new color in a stylesheet needs a line there.

**Frontend tests and the cache.** Vitest's file cache is off (`fsModuleCache: false` in `frontend/vitest-base.config.mts`, loaded through `runnerConfig` in `angular.json`) and must stay off. Vitest keys that cache on the source file on disk, while Angular runs the bundle it builds in memory: after a change in `app.ts`, the tests kept running the old code and passed. This holds for `npx ng test` and `npm test` alike. A `node_modules/.vitest-cache` folder left from before is ignored and can be deleted. On a branch without this setting, delete that folder before every test run.

`./mvnw test` also runs the AI eval set with the rule-based assistant (see [tests/ai_eval/README.md](tests/ai_eval/README.md)). GitHub Actions runs lint, tests and the frontend build on every push and pull request.

### Smoke test of a running hub

Start the hub first, then run one of these from the repository root (in Git Bash on Windows):

```sh
sh scripts/smoke.sh                          # the dev backend on http://localhost:8081
sh scripts/smoke.sh http://localhost:8090    # the Docker image, including the page
```

It creates its own event named `smoke test <time>` and a player named `smoke player <time>`, writes nothing outside those two and removes both at the end, also when a check fails or you stop it. It needs `curl`.

### Docker

One image holds both parts: Spring Boot serves the API and the built Angular app. It is a multi-stage build and runs as a non-root user.

```sh
docker build -t ctf-team-hub .
docker run --rm -p 8090:8080 ctf-team-hub   # open http://localhost:8090
# keep the data over a restart: a named volume and the state file in it
docker run --rm -p 8090:8080 -v ctfhub-data:/data -e HUB_STATE_FILE=/data/hub-state.json ctf-team-hub
# in Git Bash on Windows, put MSYS_NO_PATHCONV=1 in front, or /data is rewritten to a Windows path
```

## Settings

All are optional environment variables. For a local run you can also copy `.env.example` to `.env` (never committed), in the repository root or in `backend/`.

| Variable | What it does | Default |
|---|---|---|
| `PORT` | port of the backend; the Docker image sets 8080 | `8081` |
| `HUB_STATE_FILE` | JSON file that keeps the data over a restart; empty is off | empty |
| `ASSISTANT_ADAPTER` | `rule-based` or `ollama` | `rule-based` |
| `OLLAMA_URL` | where Ollama runs | `http://localhost:11434` |
| `OLLAMA_MODEL` | model the assistant asks | `llama3.2` |
| `OLLAMA_TIMEOUT_SECONDS` | how long to wait for an answer | `60` |

The page in development always forwards to port 8081. If you change `PORT`, change `frontend/proxy.conf.json` too.

## What it can do

**The board**
- Two demo events: one that is running now and one that is over. Every challenge is a card that is open, in progress, stuck or solved, with category, points, assignee, hours spent, an optional link and first blood.
- Team score, a countdown to the start or end, and a pinned message for the team.
- Filter by name, category, assignee, "only mine" or "hide solved"; sort by points or points per hour. Remembered per event.
- The board reloads every 10 seconds (not while you are in a field) and says so when the backend is away.
- The page opens on the event that is running, else the next one to start, else the last one that ended.

**Working on a challenge**
- Pick "I am" to get **My work**: your cards, suggestions for you and what you solved.
- A work timer per card, kept on the server, so the team sees who is working on what and for how long. Anyone can stop it; stopping adds the time to the hours spent, in one step on the server, so a lost answer or a second try never counts it twice. Solving a challenge counts its running timer too, also when the page of the one who solves it does not show the timer yet. For a timer over 8 hours the page asks first. `t` starts or stops it on the focused card.
- A note per card, with who changed it last. The page asks before you overwrite a teammate's newer note.
- The last change to a card can be undone for 15 seconds.
- A history per card: what happened to that challenge, everything the log still has of it (it keeps the newest 200 changes of an event).
- A getting started card, a light theme, a skip link to the board and keyboard shortcuts, listed under `?`.

**Under the board** (each panel folds away)
- Needs attention: long stuck challenges, overloaded players, forgotten work timers (over 4 hours), valuable open challenges and unfinished work near the end.
- Suggested plan: who could take which open challenge, and what nobody has time for.
- Capacity per player, a burn-up chart with a forecast, a leaderboard with XP, levels and badges, and an activity feed that marks what is new since your last visit in this browser.
- After an event ends: a summary per category and per player, estimates against reality, a Markdown download and a write-up starter with a section per solved challenge and its note.
- A read-only wall view for a second screen at `?view=wall` (add `&event=<id>` for one event): score, countdown, the four columns, the latest changes, who is working now (running timers) and the top three. It always fits one screen: a full column ends in "+ N more", and on a board of more than 30 challenges the open ones that do not fit are counted per category.

**Admin mode** (a switch at the top of the page)
- Add, edit and delete challenges, also up to 50 at once, one `name, category, points, estimate hours, link` per line (the link is optional).
- Add, edit and delete events, pin a message.
- Add, rename and remove players, and set their available hours. Removing a player unassigns their unfinished challenges and stops their timers; solves keep the name and the points.
- Save the whole state to a file and load it back.

**Assistant**
- Answers questions about the current event, such as "who still has capacity?" or "which crypto challenges are stuck?" or "what is everybody doing right now?" (from the running work timers), and what happened: "what happened on Padding Oracle?", "who worked on Baby RSA?", "what did Maya do today?", "what happened in the last 2 hours?" or "what did I miss?" (from the activity log; times are in UTC). It shows which data each answer is based on. It only reads.
- Rule-based by default: free, the same answer for the same data, and it knows a fixed set of question types.
- Optional: a local model through [Ollama](https://ollama.com). Run `ollama pull llama3.2` and set `ASSISTANT_ADAPTER=ollama`. When Ollama does not answer, the rule-based assistant does and the panel says so. No paid API is used.

**State file**
- Without `HUB_STATE_FILE` every start gives fresh demo data. With it (for example `hub-state.json`, forward slashes also on Windows), the hub loads the file at start and writes it after every change. A file that cannot be read is left alone, and saving stays off until it is repaired or removed and the hub is restarted.
- The file is replaced in one step, so a crash or a full disk does not leave half a file. The version before the last save is kept as `<name>.bak`; to go back to it, stop the hub and copy it over the file. When the hub starts with a `.bak` but without the file, it renames the backup to `<name>.bak-<time>` so it is not overwritten. At start it also removes the temporary files (`<name>.<number>.tmp`) that a crash during a save left next to the file.
- `GET /api/state/status` shows whether saving works: `file` (a state file is set), `lastSaved` (last write since the start) and `lastError`. A failed write keeps the change in memory and is tried again every 30 seconds and at the next change, so look at this before you restart. While saving fails, the page shows a warning to everybody.

## API

Errors come back as a ProblemDetail whose `detail` says in plain English what to change: 400 for a wrong request, 404 for something that does not exist, 413 for a body over 1 MB. Endpoints marked "admin" are the ones admin mode uses; the server does not protect them.

| Method | Path | What |
|---|---|---|
| GET | `/api/events` | all events |
| GET | `/api/players` | the team |
| GET | `/api/events/{id}/challenges` | the board of one event |
| GET | `/api/events/{id}/capacity` | hours available, spent, planned and left, per player and for the team |
| GET | `/api/events/{id}/progress` | burn-up data: points solved per hour, total and per category |
| GET | `/api/events/{id}/game` | leaderboard with XP, levels and badges, and team milestones |
| GET | `/api/events/{id}/activity` | the newest 50 changes |
| GET | `/api/challenges/{id}/activity` | all changes of one challenge that the log still has |
| GET | `/api/events/{id}/attention` | what needs attention now |
| GET | `/api/events/{id}/plan` | suggested plan; changes nothing |
| POST | `/api/events/{id}/assistant` | ask a question (at most 500 characters, optional `asker`, and `timeZone` such as `Europe/Amsterdam` for the times in the answer; UTC when it is missing or unknown) |
| GET | `/api/events/{id}/notes` | notes per challenge id |
| GET | `/api/events/{id}/notes/details` | notes with who wrote each one and when |
| GET | `/api/events/{id}/pin` | the pinned message; 204 when there is none |
| PUT | `/api/events/{id}/pin` | pin a message (at most 280 characters, optional `author`); a blank text removes it and gives 204 |
| PATCH | `/api/challenges/{id}` | change only the fields in the body: `status`, `assignee` (`null` is nobody), `hoursSpent` or `addHours`, `firstBlood`; solving adds the time of a running timer and stops it |
| PUT | `/api/challenges/{id}` | the same with all four values at once: `status`, `assignee`, `hoursSpent`, `firstBlood` |
| GET | `/api/events/{id}/timers` | running work timers per challenge id |
| PUT | `/api/challenges/{id}/timer` | start the timer (a JSON body, `{}` will do; optional `player` and `startedAt`); a running one is kept and returned; a solved challenge is refused |
| DELETE | `/api/challenges/{id}/timer` | stop it and return it, 204 when none ran; adds no hours itself |
| DELETE | `/api/challenges/{id}/timer?count=true` | stop it and add its time to the hours in one step; returns the `challenge` and the hours `added` (0 when none ran, so a retry is harmless). Optional `solve=true` also solves the challenge, and `maxHours=8` refuses a timer that ran longer with 409 and its `elapsedHours`. A refused stop leaves the timer running |
| PUT | `/api/challenges/{id}/notes` | set or clear a note (at most 2000 characters, optional `author`) |
| POST | `/api/events` | admin: add an event of at most 7 days; 201 |
| PUT | `/api/events/{id}` | admin: change name and period |
| DELETE | `/api/events/{id}` | admin: delete an event and everything on it, except the last event; 204 |
| POST | `/api/events/{id}/challenges` | admin: add a challenge; 201 |
| POST | `/api/events/{id}/challenges/bulk` | admin: add 1 to 50 challenges, all or nothing; a refusal names the line; 201 |
| PUT | `/api/challenges/{id}/details` | admin: change name, category, points, estimate and link |
| DELETE | `/api/challenges/{id}` | admin: delete a challenge; 204 |
| PUT | `/api/players/{name}` | admin: set available hours (0 to 48) |
| POST | `/api/players` | admin: add a player (`name` of at most 40 characters, `availableHours`), at most 100; 201 |
| POST | `/api/players/{name}/rename` | admin: give a player another `name`, everywhere it is used; sentences already in the activity log stay as written, and the name of a removed player who is still in the history is refused |
| DELETE | `/api/players/{name}` | admin: remove a player, except the last one; unfinished challenges become unassigned (in progress goes back to open), timers stop without adding hours, and solves, notes and the log keep the name; returns `unassigned` and `timersStopped` |
| GET | `/api/state` | admin: the whole state as one JSON object |
| PUT | `/api/state` | admin: replace the whole state, all or nothing; 204 |
| GET | `/api/state/status` | whether the state file is set and saving works: `file`, `lastSaved`, `lastError` |
| GET | `/actuator/health` | whether the backend is up (Spring Boot Actuator) |

The board saves a card with the PATCH, so teammates who change different fields of one card at the same time do not undo each other; for the same field the last one wins.

A changing request can say who makes the change in the header `X-Hub-Player`: a player name as percent-encoded UTF-8 (`Ren%C3%A9`). The page sends the "I am" name. The activity log keeps it as `actor`; a name that is not on the team counts as unknown (`null`) and never fails the request. This is not a login: it is a label that anybody can set to any player.

## Keyboard shortcuts

| Key | What |
|---|---|
| `j` `k` | next or previous card |
| `o` `p` `x` `s` | set the focused card to open, in progress, stuck or solved |
| `m` | assign the focused card to me (pick "I am" first) |
| `b` | toggle first blood on a solved card |
| `t` | start or stop the timer of the focused card |
| `z` | undo the last change to a card |
| `/` | go to the assistant question box |
| `?` | show or hide the help, where shortcuts can also be switched off |
| `Esc` | close the help |

## Known limits

- No login. Admin mode is a view, not security: anyone who can reach the API can change or replace everything. Do not put this on a public server as it is.
- Security headers and input limits (including 1 MB per request) are in place; they do not replace a login, and there is no rate limit or HTTPS of its own.
- A state file above 1 MB cannot be loaded through the page or API (about twenty events with a full activity log); the file read at startup has no such limit.
- Data lives in memory unless the state file is set.
- Run one backend instance: each instance has its own data.
- The assistant is rule-based by default and only understands the question types it knows.
- The check before overwriting a note happens in the page; the API keeps the last write.
- An open page asks for changes every 10 seconds, the players and events included; it waits while the tab is hidden or a field has the focus.
- The API accepts a timer start up to 8 hours in the past, and it cannot tell whether that time was really worked.
- A timer under 36 seconds adds nothing. Removing a player or deleting a challenge drops its running timer without counting it.
- The question about a timer over 8 hours is asked by the page. A solve from a page that does not show the timer yet, or straight through the API, counts all of it.

Not built yet: importing events from CTFtime, claiming a challenge so two people do not work on the same one, a writeup per challenge, team accounts, and deployment to AWS and Kubernetes.
