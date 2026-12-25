# Questions

Open questions for Sheldon. I do not wait for an answer: each has my pick, and I only act on
a pick when it is cheap to undo. Change the pick here or tell me, and I follow that.

## Open

### Q1. What is "an admin" in this app?

The goal says: use each feature "as a team member and as an admin". The hub has no accounts
and no roles, and the master prompt says no auth rewrite without approval.

- **A (my pick):** an "Admin mode" switch in the page, stored in the browser like "I am".
  With it on you can add, edit and delete challenges and set a player's available hours.
  It is a view, not security: anyone can switch it on.
- **B:** real accounts with a login and roles.
- **C:** no admin at all; challenges stay demo data.

**Case against my pick:** a switch looks like protection but is none, so it would be wrong
on a public server. It is fine for a local practice project, and the page says so.
**Cheap to undo:** yes, it is one panel and a few endpoints. Status: built (R2). Say so if you want B or C instead.

### Q2. Should the hub remember who did what, and when?

Now it only keeps the current state of a challenge.

- **A (my pick):** keep an in-memory activity log (status changes, with time and player).
  It gives an activity feed and an "Unstuck" badge.
- I dropped one idea: basing Speedrunner on clock time between "started" and "solved".
  Clock time is not work time (a card can sit in progress overnight), so it would be less
  fair than the logged hours, not more. Speedrunner still uses logged hours.
- **B:** leave it; the board is enough.

**Case against:** more state to keep right, and it is lost on restart like everything else.
**Cheap to undo:** yes. Status: built (R3).

### Q3. Should other open tabs update by themselves?

Now a teammate's change only shows after a reload.

- **A (my pick):** refresh the board every 10 seconds while the tab is visible. Simple, no
  new dependency.
- **B:** server push (SSE or WebSocket). Instant, but more moving parts.
- **C:** leave it.

**Case against:** polling is wasteful with many users and can overwrite a field while you
type; I pause it while a field has focus.
**Cheap to undo:** yes. Status: built (R4), a teammate's solve now also plays the celebration.

### Q4. Data is lost on every restart. Add a database?

- **A (my pick):** not now. The master prompt says no new database without approval.
- **B:** H2 file database with Spring Data, so events survive a restart.

**Case against my pick:** admin edits (Q1) disappear on restart, which is confusing.
**Cheap to undo:** B is not, so I will not build it without your word.

### Q5. Badge icons and a level-up sprite

No new art is needed: all nine files are used and they read well in the light theme too.
First Blood has an icon; the other four badges are text chips. If you want to make more,
these are the files, all 128 x 128 with a transparent background, in the same style:
`badge-speedrunner.png`, `badge-specialist.png`, `badge-all-rounder.png`,
`badge-unstuck.png`, and optionally `level-up.png` for the level-up toast.
My pick: the four badges, skip `level-up.png`. Case against: text chips work fine, and
every icon has to read on a dark and a light surface. They are not wired yet; put the files
in `frontend/public/art/` and I will use them on the leaderboard and in the toasts.

### Q6. Filter on the board

With 12 or more challenges the board gets long, most of all on a phone.

- **A (my pick):** a filter row above the board: search on name, category, and "only mine".
  It is not saved, so a reload shows everything again.
- **B:** no filter.

**Case against:** one more row of controls on a busy page.
**Cheap to undo:** yes, frontend only. Status: built (R6).

### Q7. Countdown to the end of the event

- **A (my pick):** a small label next to the dates: "Ends in 13 h 25 min", red in the last hour.
- **B:** only the dates, as before.

**Case against:** a clock can add stress.
**Cheap to undo:** yes, one small component. Status: built (R6).

### Q8. Board first, or numbers first?

The page had grown to five panels above the board, a long scroll on a phone.

- **A (my pick):** the board directly under the header, the panels below it.
- **B:** panels first, as it was.
- **C:** panels that fold away.

**Case against:** capacity and progress are the planning part, the reason for this project,
and they are now further down. If you demo this for your internship, B or C may suit better.
**Cheap to undo:** yes, it is the order of two blocks in `app.html`. Status: built (R7).

### Q9. Can an admin add an event?

- **A (my pick):** yes, with a name, start and end (at most 7 days). The page switches to the
  new event so the admin can add challenges right away.
- **B:** events stay demo data.

**Case against:** there is no way to edit or delete an event yet, so a typo stays until the
backend restarts. I left edit and delete out until you want them.
**Cheap to undo:** yes. Status: built (R8).

### Q10. What next? (all four built, cheap to undo; say which to drop)

- **Edit and delete an event:** built (R11). Deleting takes the challenges, notes and log
  with it after a confirm; the last event cannot be deleted. Case against: there is no undo,
  and moving the period of an event with solves can leave solves outside the progress line
  (solve times are not moved along). I left that as it is; say so if you want a rule for it.
- **Save and load the whole state as a JSON file:** built (R12). The admin panel downloads
  one file and loads it back; a refused file changes nothing. Case against: it is a manual
  step, so a crash still loses what was not saved, and loading replaces what teammates did
  since the save. It answers part of Q4 without a database.
- **Notes per challenge** (what was tried, where the files are): built (R9), because it was
  cheap to undo and the most useful for a real team. Case against: without accounts a note
  has no author, and two people editing the same note overwrite each other (last one wins).
- **Light theme:** built (R10), dark stays the default. Case against: the master prompt
  asked for dark, and every new color now has to be picked twice. It is one block in
  `styles.css` and one switch, so it is cheap to remove.

### Q11. The three checks: Docker, Ollama and CI (all done)

I checked what this PC allows on 23 Dec 2026. What I could verify: the jar built the way
the `Dockerfile` builds it (frontend copied into `resources/static`) starts and serves the
page, the art, the API, the health check and the assistant; every step of the CI workflow
passes when run by hand; `npm ci` accepts the lock file; `mvnw` is stored with LF endings.

- **Docker image:** verified on 23 Dec 2026. I started Docker Desktop, built the image
  (`ctf-team-hub:local`, 521 MB) and ran it: page, art, API, health check and assistant all
  answer on one port, and the process runs as the user `app`, not root. The image is still
  on this PC; `docker rmi ctf-team-hub:local` removes it.
- **Ollama with a real model:** verified on 24 Dec 2026, with Ollama in a Docker container
  and the small model `llama3.2:1b` on the CPU. What works: the hub sends the data, shows the
  model's answer with `ollama (llama3.2:1b)` as the adapter, falls back to rule-based when
  the model is too slow (one question passed the 180 s limit) and when Ollama is not running.
  What does not: this small model answers wrong. It said nobody has capacity (three players
  do) and called Heap of Trouble a crypto challenge (it is PWN). Answers took 73 to 92 s.
  My pick: keep rule-based as the default, as it is, and treat Ollama as a demo of the
  adapter. Case against: a bigger model on a GPU may answer well; I did not test one.
  (An earlier attempt on 23 Dec filled drive C:, which was almost full then; I stopped it.)
  Cleanup: Docker still holds `ollama/ollama`, the Maven and Node images and
  `ctf-team-hub:local`; `docker system prune -a` removes all unused images.
- **CI on GitHub:** green on 24 Dec 2026. Sheldon said "push"; I pushed `flamboyant` and the
  first run passed, both the backend and the frontend job. Nothing is merged to `main`.

### Q12. Next features (24 Dec 2026)

- **Sort the cards in a column:** built (R13). Board order, most points, or most points per
  estimated hour. It is not saved, like the filter. Case against: one more control in a row
  that is already full on a phone. Cheap to undo: one select and one function.
- **A rule that an event's period must include its solves:** tried and NOT taken. A builder
  built it; it broke two existing tests that move a demo event, and it has a hole: a
  challenge can be solved after its event ended, and then no period change would be allowed
  at all. My pick: leave it, and accept that moving a period can cut solves off the progress
  line. Case against leaving it: the chart can then disagree with the score.
- **Run the assistant eval set against Ollama:** done on 24 Dec 2026; the switch for it was
  already in the eval test. `llama3.2:1b` on the CPU passed 2 of 29 (rule-based: 29 of 29).
  Twelve questions passed the 120 s limit and fell back, fifteen were answered wrong. The
  table is in `tests/ai_eval/README.md`. My pick: keep rule-based as the default and say in
  your internship story that the eval set is what showed this. Case against reading much
  into it: one run, the smallest model, no GPU; a bigger model may score far better.
- **A summary of a finished event:** built (R14). Once an event has ended, a Summary panel
  shows points and solves, a row per category, and per player the solves, points and hours
  against the estimate. It is counted in the browser from the board, so there is no new
  endpoint. Case against: it repeats part of the leaderboard and the progress panel, and a
  challenge solved by somebody who was later unassigned is not counted for a player.
  Cheap to undo: one component and one line in `app.html`.

### Q13. Round three: what to build next (24 Dec 2026, new goal)

The new goal says: take my pick, note it, keep going, and push each commit to `flamboyant`.
CI on GitHub is out of minutes, so the local checks decide. Three builders run on these:

- **The assistant answers about notes and about how the event went** (R15, built). Pick:
  build, because the notes are the newest data and the assistant cannot see them yet.
  Case against: more rules to keep in step with the board.
- **The state survives a restart** (R16, built): with `HUB_STATE_FILE` set, the hub loads
  that JSON file at start and writes it after each change. Off by default. Pick: build this
  and not a database (Q4), because it reuses save and load and adds no dependency.
  Case against: one file, so no history and no two hubs on the same file.
- **A work timer on a card** (R17, built): start and stop, and the time is added to the
  hours spent. Kept in the browser, so other players do not see a running timer. Pick: build,
  because Speedrunner and the capacity bars depend on hours people forget to log.
  Case against: a timer left running overnight logs nonsense hours.

Two things I changed after the builders: a state file that cannot be read is no longer
overwritten at the next change (saving stays off until it is repaired), and setting a card
to solved counts a running timer instead of throwing the time away.
Known limits: if saving the hours fails after Stop, the timed hours are lost; a note question
triggers on the word "note", so a challenge with that word in its name would confuse it.

### Q14. Round four (24 Dec 2026)

- **A "Needs attention" panel** (R18, built): long-stuck challenges, overloaded players,
  the best open challenges nobody took, and work still in progress near the end. Pick: build,
  because it turns the numbers into what to do next, which is the point of a planning board.
  Case against: one more panel on a page that is already long.
- **Clear answers to wrong requests** (R19, built): an audit of every endpoint for unknown
  ids, missing fields and out-of-range numbers. Pick: build, it is the "error states" pass.
  Case against: new limits could refuse something that was accepted before.
- **Download the summary as Markdown, and a question when a timer ran over 8 hours** (R20,
  built). Pick: build both, small. Case against the guard: a real 9-hour session gets a
  question it does not need.

Round four is built, browser-checked and pushed. What I changed after the builders: the
keyboard shortcut for solved now counts a running timer too (it skipped the card), and the
attention endpoint names an unknown event like the others. Left open by the audit, and
picked up in round five: `"points": 1.7` is stored as 1 and `"category": 1` as CRYPTO, and a
loaded state file is not checked for ranges.

### Q15. Round five (24 Dec 2026)

- **Strict JSON and range checks on a loaded state** (R21, built). Pick: build; it closes
  what the audit found. Case against: a saved file from before could be refused, so the
  checks must accept everything the hub itself can produce.
- **The page recovers by itself when the backend comes back** (R22, built): a retry and a
  clear offline state instead of a stale board with an error. Pick: build.
  Case against: more state in the page component, which is already the largest file.
- **Assistant panel: more example questions, clear the log, keep it on a reload** (R23,
  built). Pick: build, small. Case against: a kept log can show answers that are out of date.

Round five is built, browser-checked and pushed. Three calls for you, each with my pick:

- **Two messages when the backend first goes away.** The offline banner shows, and the old
  dismissable "Could not load the board" shows once next to it, because an existing test
  pins that message. My pick: keep both for now; say the word and I drop the old message
  while the banner shows (that changes one test expectation, so it is your call).
- **Source names in the assistant panel stay technical** (`getChallenges`, `getNotes`), now
  as separate chips. A test pins those names, and they match the master prompt ("which
  functions the answer was based on"). My pick: keep. Case against: "the board" reads easier.
- **A loaded state is now refused when a value is out of range,** also for an unknown
  assignee or "in progress" without an assignee. Everything the hub can produce itself still
  loads (tested). The state file read at startup is still lenient about number types, on
  purpose, so an older file keeps loading.

Found by using it: the dev server answers 502 when the backend is away, so the offline banner
never showed in development. A gateway answer now counts as offline too.

### Q16. Round six (24 Dec 2026)

- **A suggested plan** (R24, built): who should take which open challenge, from points per
  hour and the time people have left, with the reason in a sentence and an Assign button.
  Pick: build; it is the planning half of a planning board, and close to your internship
  topic. Case against: a greedy rule is not the best plan, and people may trust it too much.
- **A forecast on the progress chart** (R25, built): where the team ends at this pace.
  Pick: build. Case against: early in an event the pace says little.
- **A note shows who changed it last and when** (R26, built), with a question before you
  overwrite somebody else's newer text. Pick: build; it was a known limit. Old saved state
  files must keep loading. Case against: without a login the author is only what "I am" says.

Round six is built, browser-checked and pushed. What to know:

- **The plan counts work somebody already has.** My brief used "hours left", and the builder
  pointed out that accepting two suggestions could overbook a player. The rule now uses free
  hours (hours left minus their own unsolved work). On the demo event: Lattice Lunch to
  Sheldon (6 h free), Crackme 1 to Maya (5.5 h free), Stack Smash left over.
- **The overwrite question for notes is checked in the browser only.** Two saves in the same
  second still overwrite, and a note a teammate cleared is not detected. My pick: accept; a
  version check in the backend is the next step if it ever matters.
- **A saved state gets an optional `noteDetails` map.** Version stays 1; older files load with
  no author and no time.

### Q17. Round seven (24 Dec 2026)

- **Collapsible panels with a jump bar** (R27, built): nine panels under the board is a
  long scroll. Pick: build, everything expanded by default. Case against: one more thing to
  click, and a collapsed panel can hide something that needs attention.
- **The assistant answers from the plan and the attention list** (R28, built). Pick: build,
  so the assistant knows what the panels know. Case against: more rules to keep in order.
- **The activity log covers every board change, with a filter** (R29, built); hours are
  not logged, on purpose, or the timer would flood it. Pick: build.
  Case against: a busy log pushes the solves out of sight, hence the filter.
- **Docker image keeps its data** (R30, built and checked): a writable `/data` volume for the state file.

Round seven is built, browser-checked and pushed. What to know:

- **I changed one existing test expectation, and you should know which.** "shows what needs
  attention as the first panel" checked that the first element under the board was the
  attention panel itself. With the collapsible wrapper the first element is the section
  around it, so the test now checks that the first section is `panel-attention` and contains
  the attention panel. It tests the same thing (attention comes first), no weaker. If you
  disagree, the wrapper is the thing to drop.
- **Activity sentences keep their old wording** ("X started Y", not my "X started on Y"),
  because saved state files and the eval set depend on the old texts. New: unassigned, note
  changed, note cleared. Editing an event and changing player hours are not logged.
- **A note entry shows in the activity panel at the next refresh** (within 10 seconds), not at
  once. Cheap to change later.
- **A busy log can push out an old "unstuck" entry** (cap of 200 per event), and with it that
  badge. My pick: accept for now; counting badges apart from the log is the real fix.
- The eval set has 42 questions now; all pass with the rule-based assistant.

### Q18. Round eight (24 Dec 2026)

- **A "My work" panel** (R31, built) for the player picked at "I am": what is on their
  plate, their free hours, what the plan suggests for them. Pick: build; the page is
  team-wide and a player wants their own slice first. Case against: it repeats other panels.
- **Add several challenges at once** (R32, built): an admin pastes one challenge per line.
  All or nothing, with the line number in a refusal. Pick: build; typing twenty challenges
  one by one at the start of a CTF is the slowest part of using the hub.
  Case against: a second way to do the same thing, with its own parser to maintain.
- **Undo the last change to a card** (R33, built): a bar with Undo for 15 seconds, and the
  key `z`. Pick: build; every change is saved at once, so a slip needs a way back.
  Case against: it undoes only the last change, and only card changes.

Round eight is built, browser-checked and pushed. What to know:

- **Duplicate names are refused only in the bulk form**, ignoring letter case. The single
  "Add a challenge" form still allows a second "Baby RSA". My pick: leave it; say so if the
  single form should refuse too.
- **Undo covers the last card change only** (status, assignee, hours, first blood), not notes
  or admin edits. Undoing a solve does not restart a work timer that was running.
- **The undo bar sticks to the bottom of the screen** and can sit over a control for up to
  15 seconds while you scroll; Dismiss removes it.
- **Card changes are now announced to screen readers** (before, only solves and first bloods).
- **"My work" clears the board filter** when you click a challenge that the filter hides.

### Q19. Round nine (24 Dec 2026)

- **A panel that fails to load says so itself** (R34, built) with "Try again", and the
  other panels stay. Pick: build; the goal asks for error states, and one failing request
  should not blank the page. Case against: more state in `app.ts`.
- **The summary shows estimates against reality, and numbers per player and category**
  (R35, built). Pick: build; it is what a team wants to learn after a CTF.
  Case against: per-player numbers can feel like a ranking; the leaderboard already is one.
- **Board filter by assignee and "hide solved", remembered per event** (R36, built).
  Pick: build. Case against: more controls in a bar that is already full on a phone.

Round nine is built, browser-checked and pushed. What to know:

- **Summary, per-player hours** cover everything a player was assigned, solved or not, so
  stuck time lowers points per hour. The Markdown download keeps its old "Per player" table
  (solved-only hours) and adds "Player figures" below it, so the two can differ.
- **Summary with nothing solved:** the per-player table is hidden on the page (an existing
  test expects one table there) but is in the download.
- **"Only mine" counts as off while "I am" is not set.** Before, that emptied the board.
- **The filter line says "of 1 challenges"** for an event with one challenge. Not fixed.
- **Notes that fail to load still use the page-wide message** "Is the backend running?",
  which is the wrong wording for a server error. My pick: give it its own text next round.
- **"My work" has no failure message of its own;** the capacity or plan panel carries it.
- **Two panels failing at once:** a screen reader probably hears only the last sentence.

### Q20. Round ten (24 Dec 2026)

- **A pinned team message per event** (R37, built), set by an admin: the flag format, where
  to submit. Pick: build; every CTF has one line everybody must see.
  Case against: one more thing in the saved state, and one more request per refresh.
- **A "Getting started" card on a first visit** (R38, built), dismissible, with the steps
  that matter and their state. Pick: build; the page has grown and explains nothing.
  Case against: it takes room above the board until dismissed.
- **The assistant answers about one player and about estimates** (R39, built).
  Pick: build, only where today's answer is wrong or vague. Case against: more rules to keep
  in order; the eval set guards that.

Round ten is built, browser-checked and pushed. What to know:

- **I accepted a change to the setup of the page tests, and you should know which.** The
  pinned message adds a request on every page load. The page tests are strict about
  unexpected requests, so their shared setup now answers that one request with "nothing
  pinned". No assertion changed, but the existing tests no longer see the pin request; new
  tests without that setup cover it. If you disagree, the alternative is listing the request
  in each of the older tests.
- **Pinning is not in the activity log:** a log entry needs a challenge.
- **The getting-started card is about 260 px tall on a phone** (aim was 220), and collapses
  to one line once you set "I am" and have a challenge in progress.
- **Storage that throws for every key still breaks the page** (older reads of "I am", theme
  and admin mode are unprotected). My pick: fix next round.
- **"What should I do next?" stays a team answer:** the assistant request does not carry
  the "I am" player. My pick: add it next round, so the assistant can answer for the asker.
- **Assistant, per player:** "points" means points of solved challenges, not XP. The new
  rules match set phrasings only; "How busy is Maya?" still gets the help text.
- The eval set has 53 questions now; all pass with the rule-based assistant.

### Q21. Round eleven (24 Dec 2026)

- **The assistant knows who is asking** (R40, built): the page sends the "I am" name, so
  "What should I do next?" answers for you. Pick: build. Case against: "I am" is not a
  login, so anybody can ask as anybody; the assistant only reads, so that costs nothing.
- **The page survives a browser that refuses storage** (R41, built): one small helper for
  every read and write. Pick: build; it was a known gap from round ten.
  Case against: a wide, dull change across many files.
- **A challenge can carry a link** to its page on the organisers' site (R42, built), only
  `http://` or `https://`, checked on the server and again in the browser.
  Pick: build. Case against: a link field is a classic way to smuggle in a script, hence
  the double check and the tests on the attack forms.

Round eleven is built, browser-checked and pushed. What to know:

- **Link check:** the server accepts only `http`/`https` with a host, at most 300 characters,
  no spaces or invisible characters, and (my addition) no user part such as
  `https://site@other-site`. The card checks the start of the link again before showing it.
  Hosts with an underscore or non-ASCII letters are refused (a limit of Java's URI class).
  Every refusal says "Link must start with http:// or https://.", which reads oddly for a
  link that is only too long. My pick: leave it.
- **A browser that refuses storage:** the page works, choices are simply not remembered. A
  running timer then lives only in memory; the warning about that reaches screen readers
  only (the announcement region is hidden). My pick: show it visibly next round.
- **The storage test at page load is a unit test only.** In the browser I could make storage
  fail after loading, not during it.
- **Assistant, first person:** only set phrasings ("What should I do next?", "What is on my
  plate?", ...). Without "I am" some of these keep their old team-wide answer, on purpose,
  so nothing that worked changed.
- The eval set has 61 questions now; all pass with the rule-based assistant.

### Q22. Round twelve (24 Dec 2026)

- **A read-only wall view** at `?view=wall` (R43, built) for a second screen in the team
  room: score, countdown, the four columns, latest activity, top three. Pick: build, as its
  own root view so the normal page is untouched. Case against: a second view to keep in step.
- **Warnings become visible, and four small fixes** (R44, built): the timer warning and
  "Pinned message changed." were heard by screen readers only; the add form lost your typing
  when the server refused. Pick: build; all found by using the page.
- **The README is rewritten from the code** (R45, built): it was patched line by line for
  eleven rounds. Pick: do it. Case against: a rewrite can drop a true detail; the brief says
  to keep every fact that still holds.

Round twelve is built, browser-checked and pushed. What to know:

- **The wall and the normal page can pick different events.** The wall takes the event that
  is live now; the normal page takes the first in the list. My pick: leave it; say so if the
  normal page should open on the live event too.
- **The wall fits 1280 by 720 without scrolling for the demo event.** Solved is cut to the
  newest five; the other columns are not, so a big event scrolls.
- **The README opens with "Jira for CTFs" and names CTFNote as inspiration.** Both lines are
  from your own first README, so I kept them. Your rule says no real company products:
  your call whether they stay.
- **A comment named two of your school projects** (port 8080 in `application.properties`).
  It now says "other projects". The old wording is still in the git history.
- **`backend/mvnw` is now executable in git**, so `./mvnw` works on Linux and macOS.
- **The add form still clears on submit and puts your text back when the server refuses**
  (an existing test pins the clearing). You may see the fields blink.
- **Refusals read as sentences now:** "Could not add X: ..." and "Could not save X: ...".
- `frontend/README.md` is still the Angular starter text. My pick: replace it with one line
  pointing to the main README, next round.

### Q23. Round thirteen (24 Dec 2026)

Built, checked and pushed: security headers and input limits (R46), an accessibility pass
over the whole page (R47).

- **Content security policy:** scripts only from the hub's own files, no inline script. The
  builder proposed a hash for the one inline script the Angular build adds; I turned that
  inline script off in `angular.json` instead (`inlineCritical: false`), because a hash
  breaks silently when the build tool changes. Cost: the stylesheet loads as a normal link,
  a few milliseconds later. Checked in the Docker image in a real browser: no console
  errors, both themes, the wall, the assistant and the state download all work.
- **Styles still allow inline** (`style-src 'unsafe-inline'`): Angular adds component styles
  at run time. Tightening that needs nonces; not worth it here.
- **Request bodies are capped at 1 MB.** A state export of roughly twenty full events would
  be refused on import through the page (the state file read at startup is not capped).
  My pick: keep 1 MB; it is one constant, `SecurityFilter.MAX_BODY_BYTES`.
- **New limits on a state file:** player name 40, at most 100 players, log texts 80/40/300.
  A file on disk that breaks them makes the hub start with demo data and leave the file alone.
- **Still no login.** The headers protect the page, not the data: anyone who can reach the
  hub can change it. That stays your call, as before.
- **Accessibility, fixed:** every card control is named after its challenge ("Status of
  Stack Smash"), repeated buttons have distinct names, focus goes somewhere sensible after
  dismiss, undo, delete, assign and a status move, the shortcuts dialog traps Tab, small
  controls are at least 24 px high.
- **Accessibility, not fixed, each needs a decision:** the header sits inside `main` (no
  banner landmark; moving it is layout work); the "→" in the plan is read as a symbol (a
  test pins the text); `?` cannot be switched off; required fields have no visible mark; a
  teammate's change on refresh can still move the focused card.
- **Never checked with a screen reader or a contrast tool.** Everything above is from
  reading the code and from focus checks in the browser. That is the honest limit.

### Q24. Round fourteen (24 Dec 2026)

- **Running timers move to the server** (R48, building), so the team sees who is working on
  what right now, and a second device knows your timer. Pick: build; the timer was the one
  thing only you could see. Case against: this replaces a working feature, so its storage
  tests are replaced too (hours arithmetic and the 8-hour question stay as they are), and
  anybody can stop anybody's timer.
- **The page stylesheet goes on a diet and the header becomes its own landmark** (R49,
  building). `app.css` sat at its 4 kB limit for ten rounds. Pick: do it, with no visible
  change. Case against: a tidy-up can move a pixel; I look at it in the browser afterwards.
- **A smoke script for a running hub** (R50, building): `sh scripts/smoke.sh`, curl only. It
  works inside its own event and removes it. Pick: build; GitHub CI is out of minutes and
  nothing checked a real running hub from outside.

### Q25. Round fourteen, results (24 Dec 2026)

All of Q24 is built, checked in the browser and pushed, plus two more: "new since your last
visit" in Activity (R51) and a write-up starter from the event summary (R52).

- **Timers (R48):** the card shows "Noor · running 12 min"; anybody may stop anybody's timer.
  The old timer tests that pinned browser storage were replaced by tests on the new path;
  hours rounding, the 8-hour question and the solve arithmetic kept their expectations.
  Known limits, none fixed: a timer that was running in the old browser storage for more
  than 8 hours restarts from now without a question; solving uses the timer on screen, which
  can be 10 seconds old, so if a teammate stops it in that window the hours can be
  overwritten; undoing a solve does not bring the timer back; the start time is the server's
  clock and the elapsed time the browser's.
- **Stylesheet (R49):** nothing could be deleted, every rule was in use. The builder moved
  the toast styles to the global stylesheet instead; `app.css` went from 34 bytes under the
  limit to about 1 kB under. Header and event line sit on the same pixels as before at
  desktop width and at 375 px (measured before and after).
- **Smoke script (R50):** 47 checks pass against the Docker image, 39 against the dev
  backend (page checks are skipped there). It found a stale built page in
  `backend/target/classes/static`, which I removed (build output, not in git). I added
  `.gitattributes` so shell scripts keep LF line endings.
- **Write-up starter (R52):** the builder had no notes in the panel's data; I passed them in
  and put each note in a quote block, so a "#" or a code fence in a note cannot break the file.
- **Activity marker (R51):** a collapsed Activity panel still counts its entries as seen.

### Q26. Round fifteen (24 Dec 2026)

Built, checked in the browser and pushed: R53 to R55.

- **Solving counts the server's timer (R53).** The page now stops the timer on the server
  first, re-reads the board, and adds only the time of the timer the server returned. This
  closes the double count from Q25. Cost: if the save after the stop fails, the timer is
  gone and its time is not added (the plain Stop button already worked like that).
  My pick: accept; a lost few minutes is better than hours counted twice.
- **The page opens on the running event (R53)**: running (the first to end), else the next
  to start, else the last that ended.
  **Your decision:** the wall still uses "running, else the first in the list", because an
  existing test pins that and I do not change test expectations. When no event is running
  the wall and the page can show different events. Making the wall follow the page is a
  two-line change plus that one expectation.
- **The card's own solve counting is now only used by its tests** (`countsTimer` input, off
  on the page). Removing it means changing three test outcomes; left for you.
- **Assistant (R54):** "Who is working on what right now?" answers from the timers, with a
  fallback to assigned in-progress work when none runs. Eval is now 68 of 68. The eval
  fixture has no timers (one would change existing answers); with-timer answers are in
  unit tests, and I saw them in the browser.
- **Attention (R54):** a timer running for more than 4 hours is listed ("Still working, or
  forgotten?"). I added its label "Long timer" in the panel. After the event has ended the
  attention list is empty, so a forgotten timer is not listed then.
- **Wall (R55):** a "Working now" block, at most six lines and "+N more". With six timers
  and a 280-character pin it fits 1280x720 without scrolling (measured). A pin with many
  line breaks could still push it over.
- **Seen while checking:** a timer start accepts a start time up to 8 hours back (needed to
  move old browser timers), so anyone can back-date a timer through the API. There is no
  login anyway; noted, not changed.

### Q27. Round sixteen (24 Dec 2026)

Built, checked and pushed: R56 to R58.

- **State file safety (R56).** Each save now flushes to disk, and the previous version is
  kept as `<name>.bak`. A file that cannot be read at start is left alone and saving stays
  off (this was already so; the builder kept it instead of moving the file aside, because an
  existing test expects the file to stay put). New: `GET /api/state/status`.
  Tried in the Docker image: the `.bak` held the previous pin, and after I corrupted the
  file and restarted, a change did not overwrite it and the status said why.
  **Not solved:** nobody sees that status unless they ask the API. Next round puts it on the page.
  Every change writes the whole file twice (backup and file), inside the store lock. Fine at
  this size; not measured.
- **Timer follow-ups (R57).** Stop re-reads the board before adding hours. If the save after
  a stop fails, the timer is started again with its old start time; if that cannot be done
  the page says how many minutes to add by hand. New shortcut `t` on a focused card.
  **Known limit:** if the server saved the hours but its answer got lost, the page thinks the
  save failed and restarts the timer, so that time can count twice on a plain stop. Rare;
  not fixed.
- **Empty states (R58).** The audit found most panels already fine. Fixed: capacity without
  players or hours, leaderboard and wall without players, progress before the start, wall
  without challenges, and long names in seven panels. I found one more by using it: a
  challenge name of 80 letters without a space made the whole page 1330 px wide on a phone,
  because of the card heading. Fixed; the page stays 375 px wide now.
  **Not fixed because an existing test pins the text:** "My work" with no challenges says
  "Pick something from the plan."; the plan says "No open challenges to plan." also before
  the start and after the end; an empty wall column shows only its heading with "(0)".
- **Found while checking:** there is no way to add, rename or remove a player. The four demo
  players are all a team can use. That is the biggest gap for real use; next round builds it.
- **The page now opens on the running event that ends first.** I noticed it when my own
  empty test event (ending sooner) became the default. That is the rule from Q26 doing its job.

### Q28. Round seventeen (24 Dec 2026)

Built, checked in the browser and in the Docker image, pushed: R59 and R60.

- **Players (R59): an admin can add, rename and remove players.** Used in the browser:
  added Priya, a second "priya" was refused and the form kept the text, renamed Maya (the
  "I am" picker followed), removed her (the question said "1 challenge becomes unassigned
  and 0 timers stop"), and her solved challenge kept her name as "Maya K (removed)" with the
  team score unchanged. In Docker the hub restarted from its own state file afterwards.
  The builder made four choices beyond my brief; I accepted all four, each can be reversed:
  1. On removal, work "In progress" goes back to "Open" (the board does not allow in
     progress without an assignee). Stuck stays stuck, hours are kept.
  2. The state file has one new optional field, `formerPlayers`, so a file that still names
     a removed player on a solve, note or pin loads again. Old files load as before; an
     older hub version may refuse a new file that uses it.
  3. The last player cannot be removed (a file without players does not load).
  4. Names with a slash, or only dots, are refused because the name is part of the address.
  Also: a rename changes who an activity entry belongs to, but not the sentence that was
  written at the time ("Maya solved ..." stays). Renaming to the name of a removed player
  who is still in the history is refused; adding that exact name again gives the solves back.
  **Known limit:** another open tab keeps the old player list until it is reloaded; its
  saves under an old name are refused with "Unknown player".
- **Save status (R60).** When a state file is set but saving does not work, everyone sees a
  warning that cannot be dismissed while it lasts. Seen in Docker with a broken state file.
  Without a state file nothing is shown (the Admin panel already says so).
- **Board without challenges** now says so in one sentence, with the next step.
- **Not changed:** the plan panel still shows for an ended event; existing tests expect it.
- Smoke script: 53 checks pass against the Docker image.

### Q29. Round eighteen: a review round (24 Dec 2026)

Built, checked and pushed: R61 to R63.

- **Independent review of the timer, player and state file code (R61).** Five defects, all
  fixed with a test that failed before the fix:
  1. A loaded file with an id near 1,000,000,000 let the hub hand out an id its own load
     check refuses: the hub could not restart from its own file. Adding now gets a clear 400.
  2. Two solved challenges without a solve time made the leaderboard answer 500. Such a
     file is now refused on load. **Note:** a hand-edited state file with that gap, which
     used to load, is now refused at startup (demo data, saving off) until it is repaired.
  3. A loaded timer with a start time in the future gave "for -120 min"; it now starts now.
  4. Player names of only an invisible space, or half an emoji, were accepted.
  5. "René" typed two ways (one character, or e plus accent) counted as two players.
  The reviewer also ran 1500 random sequences of 50 operations with an export and reload
  after every step and found no state the hub could not reload. A smaller version is now a test.
  **Reported, not changed; your decision:**
  - A removed player who is added back with other capitals ("noor") does not get their
    solves back, and renaming to the old spelling is refused. Way out today: remove "noor",
    add "Noor".
  - If writing the `.bak` fails, the main file is not written either (an existing test pins
    this). It protects the last good file; writing anyway would lose less in a crash.
  - A failed save is retried only at the next change, not on a timer.
  - A hand-edited file can hold duplicate player names or an unsolved challenge with a solve time.
  - Look-alike names (a Cyrillic "а" in "Maya") count as different players.
- **README checked line by line against the code (R62).** The API table was complete. Fixed:
  the smoke test description, the Node version note, eight features that had no line, two
  limits. It added a row for `/actuator/health`, which does answer.
- **Other tabs follow player changes (R63).** The 10-second refresh now also reads the
  players. Seen in the browser: after a rename elsewhere, "I am" was reset with a notice
  and the cards showed the new name.
- **The save warning is compact:** one line and "What to do". The label "What to do" is
  drawn by the stylesheet with a matching accessible name, because an existing test compares
  the component's whole text exactly; real text there would be simpler. Your call.
- **Found by using it:** a 40-character player name made the page wider than a phone, through
  the "I am" picker and the filter's assignee list. Fixed. Also: the estimate field only
  took half-hour steps while the server takes any value, so a bulk-added 0.25 h could not
  be edited. Fixed.

### Q30. Round nineteen (24 Dec 2026)

Built, checked and pushed: R64 to R67.

- **Review of the page's state handling (R64).** Eighteen defects in how features interact,
  fixed with 23 new tests; no existing test changed. The ones that could give wrong data:
  two quick changes on one card (the second put the old value back; saves are now queued
  per card), a refresh that answered after a save and put the old card back, the edit form
  saving into an event you had left, a double click adding two events, a held-down key
  saving over and over, and the board no longer refreshing after you used a dropdown
  (it kept the focus). Seen in the browser: assignee then status without waiting both
  landed; the edit form and undo still work.
  **A warning about the tests themselves:** on this PC the test runner's cache
  (`frontend/node_modules/.vitest-cache`) served old code once and reported green on it.
  Delete that folder before trusting a run. I do so before every check now.
  **Reported, not changed; your decision:**
  1. Undo can overwrite a teammate's change made within its 15 seconds (a comment in the
     code says this is deliberate). More general: every save sends all four values of a
     card, so a page that has not refreshed yet overwrites the other fields. A real fix is
     a partial update or a version check in the backend.
  2. If somebody deletes the event you are on, the page says "Is the backend running?"
     every 10 seconds until you pick another event. The event list is never refreshed.
  3. A text or number field that keeps the focus still pauses the refresh.
  4. A second team change (add, rename, remove a player) while the first is in flight is
     ignored without a message.
- **Backend loose ends (R65):** failed saves retry every 30 seconds; temp files of a crash
  are cleaned at start; a file with duplicate or refused player names, or an unsolved
  challenge with a solve time, is refused on load (hand-edited files only); the assistant
  answers 404 instead of 500 when its event or player disappears mid-question.
- **History on the card (R66, R67).** Each card has a "History" section from the activity
  log. The page's feed holds only the newest 50 entries of an event, so when the feed is
  full a card fetches its own full history when you open it (new endpoint
  `GET /api/challenges/{id}/activity`). Seen in the browser with 64 entries: a card with
  nothing in the feed showed "History", and "History · 4" after opening.
  With a full feed every card shows a History line. The page learns "this card may have
  history" through a small trick in `card-history.ts` (a map that answers for unknown ids),
  chosen so the page file did not have to change during its review; a plain flag from the
  page would be clearer. Your call.
- **Seen while checking:** undoing right after two quick changes takes both back, not only
  the last one. Coherent, but different from "undo covers the last change".

### Q31. Round twenty (24 Dec 2026)

Built, checked and pushed: R68 to R70.

- **A card save sends only what changed (R68).** New `PATCH /api/challenges/{id}`; the old
  PUT stays as it was. A page that has not refreshed yet no longer overwrites a teammate's
  other fields; a timer stop adds its time to whatever hours the server has; Undo only
  touches the fields of its own step. Seen in the browser with a "teammate" changing the
  same card through the API: hours survived my status change and my Undo, and a card the
  teammate solved stayed solved when my stale page changed its hours.
  **Choice beyond the plan:** assigning somebody to an open card starts it, and the server
  now decides that (the page used to send the status along, which could reopen a card a
  teammate had just solved). The PUT does not have this rule.
  **Existing tests:** about twenty page tests compared the exact request of a save. Their
  expected method and body were updated to the new format; no page outcome changed. I
  checked the removed lines: methods and bodies only.
  **Still overwrites, by design:** two people changing the same field (last wins), and Undo
  puts back the old value of its own field even if a teammate changed that field since.
- **The assistant says what happened (R69).** "What happened on X?", "Who was stuck on X?",
  "What did Maya do today?", "What happened in the last hour?", "What did I miss?".
  Ten new eval cases (78). Limits: times are in UTC and say so (the page shows local
  time); the log stores the card's assignee, not who made the change, so "What did Maya
  do" includes changes others made to Maya's cards. Three questions answer differently
  than before on purpose ("What happened on X?" used to give the recent feed).
- **Frontend tests cannot be green on old code any more (R70).** Cause found and
  reproduced: the test runner cached the compiled bundle under a key that only looked at
  the spec file, so a change in `app.ts` alone was served from the cache. Wrong in both
  directions: green on broken code and red on correct code. The cache is now off in
  `angular.json` (no speed difference measured). I confirmed it: a deliberately broken
  `pick-event.ts` made 185 tests fail, restored it, all 487 pass.
  **What this means for earlier rounds:** a frontend test count I reported before this fix
  may have come from the cache. Everything on the branch now passes without the cache,
  so the current state is sound; what cannot be reconstructed is whether some earlier
  intermediate run was a false green.

### Q32. Round twenty-one (24 Dec 2026)

Built, checked and pushed: R71 to R73.

- **The log knows who made a change (R71).** The page sends "I am" with every change in a
  header (`X-Hub-Player`); the server stores it as `actor` on the log entry when it is a
  current player and ignores it otherwise. **This is a label, not a login:** anybody can
  set it. Activity and card History show "· by Jax" when somebody other than the card's
  player made the change; the assistant uses the actor for "What did X do" and "What did I
  miss". The assistant also gets the browser's time zone, so its times match the page.
  Seen in the browser: as Jax I moved Noor's card; panel and History said
  "Noor got Padding Oracle moving again · by Jax", and the assistant listed it under Jax
  at the local time.
  Limits: "I am" is shared between tabs of one browser, so a tab can send a name another
  tab picked; hours-only changes, timers and pins write no log entry at all, as before.
- **An open page follows the event list (R72).** My pick for the open question from Q30:
  when the event you are on is deleted elsewhere, the page moves to the event it would
  pick at start and says "X was deleted. You are now on Y." Renames, new times and new
  events show within 10 seconds. Seen in the browser for add, rename and delete.
  Left: a hub with no events at all shows "Loading challenges…" forever (older than this
  change; needs a real empty state).
- **Review of the components (R73).** Fourteen defects fixed with 16 new tests, no existing
  expectation changed. The one that stored wrong data: add a challenge with 300 points,
  then click Edit on another one: the form could still show 300 and save it. Seen fixed in
  the browser. Also: the event form no longer rewrites untouched dates, a half-typed new
  event survives an event switch, names like `__free_hook` no longer turn bold in the
  write-up, and `?` works while a checkbox has focus.
  **Reported, not changed; your decision:**
  1. The challenge edit form is a snapshot: saving it overwrites what a teammate changed
     in the same challenge's details meanwhile.
  2. A half-typed pinned message is replaced when a teammate pins something else (an
     existing test pins this).
  3. Letter shortcuts do nothing with Caps Lock on.
  Two small reported defects are handed to the next round: a note that fails to save can be
  lost, and "Overloaded by 0 h" from a rounding error.

### Q33. Round twenty-two (25 Dec 2026)

Built, checked and pushed: R74 to R76.

- **Second backend review (R74).** One serious defect: a PATCH with hours of negative zero
  was saved as such and the hub then refused its own file at the next start. Fixed, and a
  file already saved that way loads again. Four wrong assistant answers with confusing
  names fixed ("Not Today", "Baby RSA 2" next to "Baby RSA", "Stuck on You", names without
  letters). The random restart test now covers the new endpoints through real JSON.
  **Reported, not changed; your decision:**
  1. A timer stop that is sent again after a lost answer adds its hours twice. A fix needs
     a request id, or the page re-reading before it retries.
  2. A save that changes nothing still writes the state file, so two of them make the
     backup equal to the main file. Skipping it is small but changes what "last saved" means.
  3. Two challenges with the same name: the assistant's history covers only the first.
  4. An invalid `HUB_STATE_FILE` path stops the start (clear cause, defensible).
- **Page states (R75).** A note that fails to save is kept as a draft and retried when you
  leave the field. Panels of an event deleted elsewhere no longer flash an error.
  **Honest note on the "empty hub" state:** I asked for a screen for a hub without events.
  It is built and unit-tested, but when I tried it in the browser the backend turned out
  to refuse deleting the last event and to refuse a state file without events. So that
  screen cannot be reached through the hub today. It is harmless and correct if that rule
  ever changes; I should have checked the backend before asking for it.
  Not seen in a browser: the failed note (needs the backend down mid-edit; unit tests only).
  Left: the card's hint for a draft still says "Reload the page to see the newer note",
  which is wrong for a failed save. The card needs a hint input; next round.
- **Wall on a full board (R76).** Cards are two fixed lines, each column shows what fits
  and then "+ N more", In progress and Stuck put running timers and high points first, and
  above 30 challenges the Open column becomes a count per category. Seen in the browser
  with 55 challenges at 1280x720, 1920x1080 and 1024x768: one screen, no scrolling.
  Not seen: 4K, and windows under about 600 px high.

### Q34. Round twenty-three (25 Dec 2026)

Built, checked and pushed: R77 to R79.

- **Stopping a timer counts its time exactly once (R77).** The stop is one request now
  (`DELETE /api/challenges/{id}/timer?count=true`, optionally with `solve=true` and
  `maxHours`): the server removes the timer and adds the time in one step. A repeated stop
  adds nothing; a closed tab between two requests can no longer lose the time. A solve
  through any other route with a timer still running now counts that timer too (it used
  to be dropped). Seen in the browser: a 30-minute timer stopped on the page gave 2 -> 2.5
  h, a repeated stop added 0, undo gave 2 again; a solve from a "stale page" with a
  60-minute timer counted it; a 7-hour timer with `maxHours=5` was refused with 409.
  **Your decision:** the old two-step stop code is still in the page, because five
  existing tests pin its outcomes ("starts the timer again when the save after a stop
  fails" and four like it). The server can no longer produce those situations, so it is
  close to dead code. My recommendation: remove that code and those five tests. I do not
  delete expectations without your word.
  Remaining: a solve from a page that does not show the timer yet counts a timer over
  8 hours without the question; removing a player or deleting a challenge still drops a
  running timer uncounted.
- **Five small fixes (R78):** the card has its own hint for a note that failed to save
  ("Not saved yet. Change the note or leave the field to try again."); shortcuts work with
  Caps Lock on; a name of only spaces in an admin form gets a message under the field;
  event dates are limited to 2000 to 2099; the chart shows a rate below 1 with one
  decimal. Seen in the browser: the spaces message (red, field keeps focus, nothing
  added) and an upper-case `J` moving the focus.
  Note: an event outside 2000 to 2099 from a loaded file can only be saved after its
  dates are changed.
- **Colour contrast measured (R79).** `npm run contrast` computes 72 pairs per theme
  against WCAG AA. Before: 2 failed in dark, 3 in light. After: none. Changed: the dark
  border (a hair), the pulsing "Loading…" text, placeholders and text areas (they used
  the browser's own colours). Seen in the browser: the light theme with a note field.
  Limits: the script checks only the pairs listed in it; shown by colour alone: a newly
  earned badge (green border only).

### Q35. Round twenty-four (25 Dec 2026)

Built, checked and pushed: R80 to R82.

- **Edits no longer overwrite a teammate (R80).** The challenge edit form and the event
  form send only the fields you changed (`PATCH /api/challenges/{id}` now also takes the
  detail fields; new `PATCH /api/events/{id}`). The pinned message has a check: the page
  sends the time of the pin it last saw, and when another pin is there the server answers
  409 and changes nothing; the page keeps your text and says so. Seen in the browser: with
  the edit form open, a "teammate" changed the points to 275 through the API; I saved a new
  name; both survived. Same for the event's end time and name. The pin check I only
  exercised through the API (stale: 409, fresh: 200), not by clicking in two tabs.
  **Two existing backend tests were changed; please confirm.** They used `points` as their
  example of an unknown PATCH field. `points` is a valid field now, so they use `solvedAt`.
  The rule they test (an unknown field gives 400) is the same. This was outside what I
  allowed the builder; I let it stand because the old example cannot be right any more.
  **Your decision:** saving an untouched challenge form still sends a request (an existing
  test expects one), and that request re-sends the name, so a teammate's rename the page
  has not loaded yet would be undone. Closing it means changing that test to type first.
- **Compact cards (R81).** A "Compact cards" checkbox in the filter bar: two lines per
  card, opening in place on click, Enter, Space or `e`. On by itself above 20 challenges
  until you choose. Seen in the browser with 52 challenges: 52 px per card instead of
  about 320, a card opened on click and stayed open through a refresh.
  Limits: the choice is kept per event and per tab, like the other filter settings; mouse
  and touch users must open a card to change its status. Not seen: phone width, light theme.
- **README checked against the code again (R82).** No endpoint was missing; a dozen stale
  statements corrected (assistant times, the 409 answer, input limits, two "not built"
  items that exist now). Sections reordered. Not verified by the builder: "about twenty
  events fit in 1 MB", and the Docker note about `OLLAMA_URL=localhost`.
  It also noted again that the wall and the page choose their default event differently
  (your earlier decision, Q26).

### Q36. Round twenty-five (25 Dec 2026)

Built, checked and pushed: R83 to R85. Backend tests pass (eval 78 of 78), frontend 601
tests pass, build OK.

- **A removed player's running timers are counted (R83).** Before, that time was lost.
  Clamped at the hours limit instead of refusing the removal. Seen in the browser: a
  90-minute timer on Maya's card, Maya removed in Admin mode, the card went back to Open
  with 3 h instead of 1.5. The confirmation said "0 timers stop" because the page had not
  refreshed since I started the timer through the API: the count comes from the page's own
  list and can lag up to 10 seconds. Not fixed.
- **"Overloaded by 0 h" is gone (R83):** the same 1e-9 margin as the plan. Unit test only.
- **A save that changes nothing no longer writes the state file (R83),** so the backup keeps
  the version before the last real change. Left out: re-saving identical challenge details
  still writes, because it logs "X was edited" and two tests in `ActivityLogTest` expect
  that entry. **Decision for you:** drop that log entry for an unchanged save (my pick; it
  means changing those two expectations) or keep it. Side effect: the same note or pin by
  the same author no longer moves its "changed at" time, and `lastSaved` is empty after a
  restart until something changes.
- **`scripts/big-board.sh` (R84)** makes one event "Big Board CTF" with 54 challenges, half
  played, by the existing players; `--remove` deletes it. The first real run failed: the
  last id of the first bulk answer was glued to the first id of the second. Fixed by me in
  a separate commit; the builder had only run it against a stand-in. Limits: solve times
  cannot be set in the past (the burn-up chart jumps at the end), and a timer cannot start
  more than 8 hours ago (the script uses 479 minutes). Used: wall at 1280x720 and the full
  board with 54 cards, no overflow, no errors.
- **A new badge also carries the word "New" (R84).** Unit test only; not seen in the
  browser, because the state lasts 5 seconds.
- **Second review of the page (R85, Opus):** eight defects fixed, each with a test that
  fails on the old code. The ones that matter: a shortcut save pulled the focus back to its
  card (so the next letters you typed ran as shortcuts); a note being typed was lost when
  the card changed column; stop then solve pressed quickly could end as Stuck; two quick
  saves of one note could store the older text; "I am" changed in another tab was sent but
  not shown. Seen in the browser: focus stays in the assistant field after `m`, and a
  storage change switches "I am" and the log label. The other six I did not see myself.
- **Reported by the review, not changed (your call):** half-typed pin text is replaced when
  a teammate pins (tests pin this); an unsaved note is dropped without warning on an event
  switch; the compact default flips the whole board when the 21st challenge is added (a
  test pins this; my pick: fix the default when the event is opened); a 404 for a deleted
  challenge shows a raw id; a solve of a card whose timer this page has not seen skips the
  over-8-hours question.
- **The smoke script grew from 59 to 83 checks** (partial saves, event PATCH, pin check,
  counting timer stop, timers on player removal, actor label). Run twice against the dev
  backend: 75 passed both times (the 8 page checks are skipped there). Not yet run against
  a Docker image: that follows with the next backend merge.
- Also at phone width (375 px) with 42 challenges, both themes: no sideways scroll, compact
  cards about 72 px, an opened card fits.

### Q37. Round twenty-six (25 Dec 2026)

Built, checked and pushed: R86 to R89. Backend tests pass (eval 78 of 78), frontend 616
tests pass, build OK. Docker image from HEAD: smoke script 83 passed twice in a row, and
`big-board.sh` filled it without a refusal. Docker Desktop stopped again.

- **Third backend review (R87, Opus).** Fixed: a patch with board and detail fields wrote
  the state file twice, so the backup held a half-applied patch; `maxHours=NaN` meant "no
  limit" and is now a 400. Follow-ups by a second builder: a state file removed from disk
  comes back on the next save, also one that changes nothing; a patch mixing a solve with
  new points logs the new points. All four rest on their tests.
  Reported, not changed (small, your call): an empty `maxHours=` counts as no limit (the
  page never sends it); a stop without `count` silently ignores `solve` and `maxHours` (a
  test pins this; could become a 400); after a failed save, going back to the old state
  makes the backup a copy of the file; a removed state file stays missing until some call
  saves, and the status shows no error meanwhile.
- **Suggested plan (R88).** Found by using the 54-challenge event: "Left over" was 880 px
  tall. Now five rows and "Show all 17". Seen in the browser: opens, focus stays on the
  button, stays open across a refresh. The builder applied the same rule to the
  suggestions list above it, so Assign buttons past the fifth are one click further away.
  I kept that; say so if you want only "Left over" collapsed.
- **Deleted challenge (R89).** A change on a challenge a teammate just deleted showed
  "Challenge 4 does not exist." and the card stayed. Now: `"Stack Smash" was deleted by a
  teammate.` and the card goes at once. Seen in the browser with a status change. The
  builder went one file beyond its list (`hub.service.ts`, a small signal for the history
  fetch); I kept it. Limit: any 404 on these requests counts as deleted.
- **Removal confirmation counts fresh (R89).** Seen in the browser: a timer started through
  the API seconds earlier is counted ("1 timer stops").
- **Long-timer question (R89, half).** It still does not name the challenge: existing tests
  expect the exact question text. **Decision for you:** add the name (my pick; it changes
  those expectations) or leave it. New: after an event switch the question is no longer
  asked for a card that is not on the page; a notice says the timer is still running.

### Q38. Round twenty-seven (25 Dec 2026)

Built, checked and pushed: R90 to R92. Backend tests pass (eval 88 of 88), frontend 627
tests pass, build OK.

- **"Lint" is only a formatting check.** `npm run lint` runs `prettier --check`. Every
  "lint clean" in this file and in my reports meant "formatted". The project has no real
  linter; type errors are caught by the build and the tests. **Decision for you:** add
  ESLint (a new dev dependency, free) or leave it. My pick: add it after the deadline, as
  its own step, because the first run will flag a lot.
- **Assistant lists (R91).** More than ten items: ten lines and `…and 8 more. Ask again
  with "show all" to see every one.` Seen through the API and in the panel on the
  54-challenge event. The words "all", "every", "full" anywhere in a question lift the cut.
- **Assistant review (R91, Opus).** About 500 phrasings against five events. Fixed, among
  others: "Which challenges are in progress?" answered with the team score; "not solved",
  "no notes", "unassigned" answered with the opposite list; a challenge named like a rule
  word ("Next Level", "Time Left") pulled the wrong rule; questions about one player ("Is
  Maya stuck?") got team lists; "What am I on?" got the help text. The diff is about 310
  lines, more than a small fix; I took it because all 78 old eval cases and all old tests
  pass unchanged and 10 eval cases were added. Seen through the API after a restart: eight
  of the fixed questions answer right.
  Reported, not changed: "yesterday"/"today"/"last week" are ignored without saying so (a
  test pins one form); "show all" sent on its own gives the help text; "Who solved the
  most?" lists challenges; one-word challenge names that are ordinary words stay ambiguous;
  a Dutch question with an English keyword gets an English answer.
- **Review of the day's page changes (R92, Opus).** Eight more defects fixed with tests.
  Seen in the browser: a card deleted while you type its note sends the focus to the
  notices area, not to the neighbouring card (where `s` would have solved it). Found by me
  while checking: with the focus on a BUTTON in the card it still lands on the neighbour; a
  builder is on it.
  Reported, not changed: any 404 on a challenge request counts as "deleted" (a proxy error
  would show an untrue notice until the reload); typed note text is lost when its
  challenge is deleted and the notice does not say so.
- **README (R90):** seventeen statements corrected or added, by reading the code.

### Q39. Rounds twenty-eight and twenty-nine (25 Dec 2026)

Built, checked and pushed: R93 to R95. Backend tests pass (eval 91 of 91), frontend 660
tests pass, build OK, contrast 0 failed. Docker image from HEAD: smoke script 90 passed
twice in a row. Docker Desktop stopped again.

- **Focus (R93).** Seen in the browser: with the focus on a card's Start timer button, the
  card is deleted by a "teammate", the focus goes to the notices area and `s`/`x` change
  nothing. Exception kept: when you delete a card yourself the focus moves to the next
  card, because a test in `accessibility.spec.ts` expects that.
- **Assistant (R94).** "What did Maya solve today?" filters on the day in the asker's time
  zone; other period words are unchanged. A cut answer has a "List them all" button; the
  builder had called it "Show all", the same text as the older button that unfolds a long
  answer, so I renamed it and made a list you asked for in full start unfolded (my own two
  commits, one with a test that fails without the fix). Used in the browser on the
  54-challenge event.
- **New feature, my pick: keeping the flag (R95).** Options were: flags (my pick: every
  team needs them for the write-up and re-submitting, and the note field was the only
  place), desktop notifications (needs a permission prompt), or no feature and only more
  review. Case against: a flag is a secret during an event and the hub has no login, so
  anyone who can open the hub can read it; it is stored as plain text in the state file.
  That is said in the README. **Say so if you do not want it; it is one field and can be
  removed cleanly.**
  How it works: a "Flag" field on the open card (any status, 200 characters), saved through
  the same partial save as hours; a Copy button; the word "flag" on a compact card; a
  `Flag:` line in the write-up for solved challenges; the activity log says "Maya saved the
  flag for X" without the text; the wall view and the assistant (also the Ollama prompt)
  never get it. Seen in the browser on the big event: field shows a saved flag, a typed
  flag is saved trimmed and logged once (Enter then blur did not send twice), the log does
  not contain the text, the write-up line is right also with a backtick in the flag, the
  wall shows no flag text. Copy: only the fallback seen (the field's text gets selected),
  because the browser pane refused the clipboard; the success path rests on its test.
  Limits, as built: a refused save (400 or lost connection) puts the field back to the
  saved flag and the typed text is gone, as with hours; no undo for a flag change; a
  half-typed flag is lost when the card changes column while you type (only notes are kept
  as a draft). A flag typed into a note or the pin is still shown everywhere, as before.
- `scripts/big-board.sh` now saves 11 flags; run for real against the dev backend.

### Q40. Round thirty: the flag reviewed (25 Dec 2026)

Built, checked and pushed: R96. Frontend 670 tests pass, build OK. Backend unchanged since
the Docker check of Q39.

- **Review of the flag (Opus).** No path found that leaks the flag text or wipes a saved
  flag by accident. One fix: the wall's "Latest" list no longer shows "X saved the flag
  for Y" (not the text, but the wall is a shared screen and the assistant hides these
  entries too). Revert that commit if you want that news on the wall.
- **A half-typed flag survives the card changing column (R96).** Seen in the browser: set
  Baby RSA to Solved and typed a flag before the answer; the card moved to Solved with the
  text, the focus and the cursor in place, "Not saved yet" shown, nothing saved on the
  server; Enter then saved it once.
- **Copy takes what the field shows (R96).** Tests only: the browser pane refuses the
  clipboard. Behaviour change: clicking Copy no longer leaves the field, so it no longer
  starts the save; the flag is saved on Enter or when you leave the field.
- **Decisions for you:**
  1. Two teammates saving different flags: the last one wins without a warning. My pick:
     the same "expected" check and 409 the pinned message has. Not built.
  2. A pasted flag longer than 200 characters is cut silently by the browser (`maxlength`
     200, pinned by a test) before the server can refuse it. My pick: raise `maxlength` so
     the server's message shows. Not built: it changes that test.
  3. A refused or offline flag save resets the field and the typed text is gone (pinned by
     a test). My pick: keep the text as a draft, as after a column change.
- Small, reported only: line breaks inside a flag are accepted by the API and shown
  differently in the field, Copy and the write-up; a flag of only non-breaking spaces is
  stored through the API but left out of the write-up.

### Q41. Round thirty-one: a teammate's flag is not replaced silently (25 Dec 2026)

Built, checked and pushed: R97. Backend tests pass (eval 91 of 91), frontend 689 tests
pass, build OK. Docker image from HEAD: smoke script 90 passed. Docker Desktop stopped.

- **This settles decision 1 of Q40 with my pick**, because it needed no existing test
  changed. A flag save sends the flag the user last saw (`expectedFlag`); when another
  flag is there the server changes nothing and answers 409 with the current flag; the card
  keeps your text and shows "A teammate saved another flag: …" with "Keep theirs" and
  "Save mine". Seen in the browser against the real backend: my second flag was refused
  after "Maya" saved hers through the API, the question appeared on the card only (no
  page notice, nothing in storage), "Save mine" saved mine, and in a second round "Keep
  theirs" left hers. Also built: a flag is one line (control characters refused on save),
  and the review fixes of the half-typed flag (window switch no longer saves it; a card
  with an unsaved flag stays on the board when a filter would hide it; both seen in the
  browser, the window blur as a simulated event).
- **One case is still open, your decision:** two teammates who both save a FIRST flag
  (both see an empty field and the other's flag has not reached the page): the last one
  still wins silently. Closing it is one line in `saveFlag` in `app.ts` (`const checked =
  true`) plus adding `expectedFlag: null` to three expectations in `app.spec.ts` ("sends
  only the flag, after the save that is on its way…", "survives a move by … and is saved
  by …", "keeps a card the filter would hide…"). Those tests were written today for this
  feature, but they are existing expectations, so I did not change them. My pick: close it.
- **Review of this flow (Opus), merged after the lines above.** Two fixes with tests: a
  false "A teammate saved another flag" about your own earlier flag on a slow connection;
  and taking back your own just-saved flag was silently dropped. Frontend 693 tests pass.
  Reported, not changed: "Save mine" with an empty field removes the teammate's flag and
  the button does not say so (a builder is rewording it); an open question and its text
  disappear on an event switch; the question keeps naming the older flag when the
  teammate saves again (left on purpose: swapping the flag under the cursor is worse).
- **Mixed versions:** a new page against the PREVIOUS backend gets 400 `Unknown field
  "expectedFlag"` on every save that replaces or removes a flag. The Docker image ships
  both together, so this only matters after a backend rollback with pages still open.
- The smoke script has 99 checks now (one-line rule, expected flag); 91 passed twice
  against the dev backend, where the 8 page checks are skipped.
- **Built after the review:** with an empty field the second button reads "Remove the
  flag" (seen in the browser: it switches back to "Save mine" as soon as the field holds
  text); when the teammate removed the flag and your field is empty, only "Keep theirs"
  shows. Frontend 695 tests pass. Docker image from that HEAD: smoke script 99 passed
  twice in a row; Docker Desktop stopped again.
- Still open from Q40: the silent cut at 200 characters, and a refused save losing the
  typed text.
- Edges: with debug logging for Spring web on, the 409 body (which holds a flag) would
  probably be logged; U+2028 and U+2029 inside a flag are still accepted; Enter in an
  input method editor on a restored flag draft may save too early (not tested).

### Q42. Round thirty-two: an ended event tells one story (25 Dec 2026)

Built, checked and pushed: R98. Backend tests pass (eval 96 of 96), frontend 704 tests
pass, build OK. Found by ending the 54-challenge event as admin and using it as a member.

- **Progress and score disagreed** (chart 1000 points, header and Summary 3550): a
  challenge marked solved after the end was never in the chart, and the assistant said the
  team had fewer points than its top solver. The final sample of an ended event now counts
  everything solved. Seen in the browser: chart, Summary and assistant all say 3550.
- **Timers still running after the end** were mentioned nowhere. The Summary now names
  them (longest first, three names, "and N more") with "Stop my timer on …" for your own.
  Seen: 5 timers named, my button stopped mine through the normal path (undo bar, focus
  to the Summary heading), the line then said 4; no sideways scroll at 375 px.
  My pick, your decision: no "stop all" button, although any member may stop any timer.
- **Capacity warned "Overloaded by 71.5 h" after the end.** It now says "The event has
  ended: this is the time the team spent." and shows hours spent only. Seen.
- **New: the assistant answers "Are we on track?"** with points against time gone and a
  straight-line projection, the same arithmetic as the chart's forecast. Seen through the
  API on a running and an ended event. It answers for the whole event only.
- Not done, your decision: "My work" still shows planned and free hours after the end;
  hours of a running timer only enter the totals when it is stopped, so they jump; a timer
  stopped after the end counts the time after the end too (my pick: count to the end only,
  but that changes how hours are counted, so I left it).
- Not seen in a browser: the switch at the moment the end passes with the page open
  beyond the Summary appearing; a screen reader on the new line.

### Q43. Round thirty-three: before the start and after the end (25 Dec 2026)

Built, checked and pushed: R99. Backend tests pass (eval 98 of 98), frontend 716 tests
pass, build OK. Docker image from HEAD: smoke script 107 passed twice (8 new checks for
progress after the end and the on-track answer). Docker Desktop stopped. Found by making
an event that starts in three hours and using it, next to the ended one.

- "My work" after the end shows what you did (hours spent, "Left unfinished") and before
  the start says so instead of "Pick something from the plan". "Suggested plan" and
  "Needs attention" say the event has not started or has ended, instead of "No open
  challenges to plan." with challenges open. The assistant says the same for "How did the
  event go?" before the start and for capacity, overload, free time and "pick next" after
  the end. All seen in the browser or through the API on both events; a running event is
  unchanged.
- **An existing page test was given a fixed clock, please look at it.** `app.spec.ts`,
  "assigns a suggested player, and ignores a challenge that is gone" ends by expecting
  "No open challenges to plan." Its event starts on 16 Jan 2027, so on today's date the
  page now correctly says the event has not started and the test failed. The builder set
  the test's clock inside the event; no expected value was changed. I merged it because
  the test is about assigning during an event and depended on the date by accident. If
  you see this as changing a test, say so and I take the plan sentence back out.
- **Left because tests pin it, your decision:** the assistant still answers "Nothing
  needs attention right now." on an ended event (`attentionSaysSoWhenThereIsNothing` and
  eval case `past-attention`). My pick: "The event has ended, so nothing is checked any
  more.", which means changing those two expectations.
- Capacity before the start is unchanged on purpose: planning ahead is still true.

### Q44. After round thirty-three: review and tests that depend on the date (25 Dec 2026)

- **Opus review of the event-window commits, merged and pushed** (backend eval 99 of 99,
  frontend 720 tests, build OK; not seen in a browser, not yet in a Docker image). Fixed:
  panels of an ended event said "No open challenges to plan" until the board loaded; the
  plan panel says "The plan is empty right now." when the board has open challenges; the
  assistant no longer rounds to a false 0% or 100%; "Will we finish before the end?" gets
  the on-track answer. Reported, your decision: retrospective questions on an ended event
  get no real answer; a paused refresh lets the header say "Ended" while panels show a
  plan; the assistant's "Nothing needs attention right now." after the end (pinned).
- **Five page tests in `app.spec.ts` will fail from 16 and 17 January 2027, 10:00 Dutch
  time** (lines about 299, 347, 1356, 1573, 1764, 2926), because their event is on those
  dates and they run on the real clock. Found by running the suite with a shifted date;
  no backend test depends on the date. My pick, NOT done yet: one fixed clock
  (2027-01-15T12:00Z, `Date` only) in the top `beforeEach` of `describe('App')`, no
  expected value changed.

## Answered

(none yet)
