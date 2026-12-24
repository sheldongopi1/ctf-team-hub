# CTF Team Hub

Jira for CTFs. A side project I'm building for fun, to learn Angular, Spring Boot and cloud deployment by making something I'd use myself.

Every challenge in a CTF is a ticket on a board: open, in progress, stuck or solved, with its category, points, who is on it and the hours spent. Each CTF event has its own board, with a capacity panel that shows per player the hours spent, the work still planned and the hours left, and warns when someone is overloaded. A burn-up chart shows the points solved over time against the points available, for the whole event or one category. The team score updates as tickets move to solved. Work in progress.

Data lives in memory and is filled with invented demo data at startup, so every restart gives a fresh board. The demo event is always placed around the current time.

| Part | Stack |
|---|---|
| `backend/` | Java 25, Spring Boot 4 (REST API) |
| `frontend/` | Angular 22, TypeScript |

Planned:
- Importing events from CTFtime.
- Claiming a ticket, so two people don't work on the same challenge.
- Notes and a writeup per ticket, kept after the competition.
- Team accounts.
- Deployment to AWS and Kubernetes.

Inspired by [CTFNote](https://github.com/TFNS/CTFNote), the collaborative tool many CTF teams use. This is my own smaller take on the idea, written from scratch.

## Run locally

Needs Java 25, Node.js 24.15 or newer.

```sh
# API on http://localhost:8081
cd backend
./mvnw spring-boot:run

# Frontend on http://localhost:4200, forwards /api to the backend
cd frontend
npm install
npm start
```

The backend uses port 8081, so it can run next to other projects on 8080. Change it with the `PORT` environment variable.

## Run with Docker

One image holds both parts: Spring Boot serves the API and the built Angular app. It is a multi-stage build and runs as a non-root user.

```sh
docker build -t ctf-team-hub .
docker run --rm -p 8090:8080 ctf-team-hub   # open http://localhost:8090
# keep the data over a restart: a named volume and the state file in it
docker run --rm -p 8090:8080 -v ctfhub-data:/data -e HUB_STATE_FILE=/data/hub-state.json ctf-team-hub
# in Git Bash on Windows, put MSYS_NO_PATHCONV=1 in front, or /data is rewritten to a Windows path
```

## API

| Method | Path | What |
|---|---|---|
| GET | `/api/events` | all events |
| GET | `/api/players` | the team |
| GET | `/api/events/{id}/challenges` | the board of one event |
| GET | `/api/events/{id}/capacity` | hours per player and for the team: available, spent, planned, remaining, overloaded |
| GET | `/api/events/{id}/progress` | burn-up data: points solved per hour, in total and per category, and the points available |
| POST | `/api/events/{id}/assistant` | ask the assistant a question; answers with text, the data it used and the adapter |
| PUT | `/api/challenges/{id}` | change status, assignee, hours spent and first blood |
| GET | `/api/events/{id}/game` | leaderboard with XP, levels and badges, and the team milestones |
| GET | `/api/events/{id}/activity` | the newest 50 changes on the board: who did what, and when |
| GET | `/api/events/{id}/attention` | what needs attention now: long stuck challenges, overloaded players, valuable open challenges and unfinished work near the end |
| GET | `/api/events/{id}/plan` | suggestion of who could take which open challenge, and what nobody has time for; changes nothing |
| GET | `/api/events/{id}/notes` | the notes of the challenges of one event, per challenge id |
| GET | `/api/events/{id}/notes/details` | the same notes with who wrote each one last and when |
| PUT | `/api/challenges/{id}/notes` | set or clear the note of a challenge (at most 2000 characters, optional `author`) |
| GET | `/api/events/{id}/pin` | the message pinned for the team, with who and when; 204 when there is none |
| PUT | `/api/events/{id}/pin` | pin a message (at most 280 characters, optional `author`); a blank text removes it. A button in admin mode |
| GET | `/api/state` | admin: the whole state as one JSON object, to save as a file |
| PUT | `/api/state` | admin: replace the whole state with a saved one (all or nothing) |
| POST | `/api/events` | admin: add an event (name, start, end; at most 7 days) |
| PUT | `/api/events/{id}` | admin: change the name and period of an event |
| DELETE | `/api/events/{id}` | admin: delete an event with its challenges, notes and log (not the last one) |
| POST | `/api/events/{id}/challenges` | admin: add a challenge (name, category, points, estimate, optional http(s) link) |
| POST | `/api/events/{id}/challenges/bulk` | admin: add 1 to 50 challenges at once; all or nothing, the refusal names the line. In the page: one `name, category, points, estimate hours, link` per line, the link optional |
| PUT | `/api/challenges/{id}/details` | admin: change name, category, points, estimate and link |
| DELETE | `/api/challenges/{id}` | admin: delete a challenge |
| PUT | `/api/players/{name}` | admin: set a player's available hours |

Admin mode is a switch in the page, not security: there are no accounts, so anyone who can reach the API can call the admin endpoints. Do not put this on a public server as it is.

## Assistant

The chat panel answers questions about the current event, such as "who still has capacity?", "which crypto challenges are stuck?" or "what should we pick next?". Under every answer it shows which data the answer is based on.

- **Rule-based (default):** free and always gives the same answer for the same data. It recognises a small set of question types.
- **Ollama (optional):** a free model on your own PC. Install [Ollama](https://ollama.com), run `ollama pull llama3.2`, copy `.env.example` to `.env` and set `ASSISTANT_ADAPTER=ollama`. When Ollama is not running, the rule-based assistant answers and the panel says so.
- **Keep the data over a restart (optional):** set `HUB_STATE_FILE=hub-state.json` in `.env`. The hub loads that JSON file at start and writes it after every change. Without it, each start begins with fresh demo data. A file that cannot be read is left alone and saving stays off until it is repaired or removed.
- **Wrong requests:** every error answer is a ProblemDetail whose `detail` says in plain English what to change, for example `Event 99 does not exist.` (404) or `Hours spent must be a number from 0 to 1000.` (400).

Both adapters can only read hub data through five read-only functions (`getChallenges`, `getCapacity`, `getProgress`, `getGame`, `getActivity`). No paid API is used.

The eval set in `tests/ai_eval` checks the answers against fixed facts; see `tests/ai_eval/README.md`.

## Keyboard shortcuts

Press `?` on the board for the list. `j` and `k` move between cards, `o` `p` `x` `s` set the status of the focused card, `m` assigns it to you (pick "I am" first), `b` toggles first blood and `/` jumps to the assistant.

## Lint and tests

```sh
cd backend && ./mvnw test
cd frontend && npm run lint          # Prettier check; npm run format fixes it
cd frontend && npx ng test --watch=false
```

`./mvnw test` also runs the AI eval set with the rule-based assistant. GitHub Actions runs all of this on every push (`.github/workflows/ci.yml`).
