#!/bin/sh
# Smoke test of a running CTF Team Hub: does it work, seen from the outside?
#
#   sh scripts/smoke.sh [base-url]        default: http://localhost:8081
#
# Safe on a hub that is in use: it makes its own event ("smoke test <time>"), writes only inside
# that event and deletes it at the end, also after a failed check or Ctrl+C. It never touches
# another event, never reads or replaces /api/state (only its status) and never changes a player of the
# team: it adds players of its own ("smoke player <time>", one with " timer" after it) and removes
# those again in the same way.
#
# This is a smoke test and not a contract test: without jq, JSON is read by looking for pieces of
# text ('"id":123' with sed, the rest with grep), which leans on how the hub writes its JSON.
#
# Git Bash on Windows rewrites an argument that starts with "/" to a Windows path, so curl only gets
# whole URLs (built from the base URL) and file names relative to the temporary folder.

set -u

BASE=${1:-http://localhost:8081}
BASE=${BASE%/}

WORK=$(mktemp -d "${TMPDIR:-/tmp}/ctfhub-smoke.XXXXXX") || exit 2
cd "$WORK" || exit 2

PASSED=0
FAILED=0
STATUS=000
EVENT_ID=
EVENT_NAME=
CREATING=0
# The address of our own player while there is one, already encoded.
PLAYER_PATH=
# The second one, for the timers; and who the next change says it is (empty: nobody).
PLAYER2_PATH=
ACTOR=

# ---- requests ----

# request METHOD URL [seconds]: the request body comes from stdin when the method sends one.
# Leaves the status in STATUS, the answer in the files "body" and "headers".
request() {
    : >body
    : >headers
    case $1 in
        POST | PUT | PATCH)
            # No 'Expect: 100-continue': with it curl reports the interim 100 for a refused large body.
            STATUS=$(curl -sS -g -m "${3:-20}" -X "$1" -H 'Content-Type: application/json' -H 'Expect:' \
                -H "X-Hub-Player: $ACTOR" --data-binary @- \
                -o body -D headers -w '%{http_code}' "$2" 2>error) ;;
        *)
            STATUS=$(curl -sS -g -m "${3:-20}" -X "$1" -o body -D headers -w '%{http_code}' "$2" 2>error \
                </dev/null) ;;
    esac
    [ -n "$STATUS" ] || STATUS=000
}

get() { request GET "$BASE$1"; }
delete() { request DELETE "$BASE$1"; }
# post/put/patch PATH JSON: through stdin, so no quoting or character set of the command line gets in the way.
post() { printf '%s' "$2" | { request POST "$BASE$1" "${3:-20}"; printf '%s' "$STATUS" >status; }; STATUS=$(cat status); }
put() { printf '%s' "$2" | { request PUT "$BASE$1"; printf '%s' "$STATUS" >status; }; STATUS=$(cat status); }
patch() { printf '%s' "$2" | { request PATCH "$BASE$1"; printf '%s' "$STATUS" >status; }; STATUS=$(cat status); }

# ---- judging ----

ok() {
    PASSED=$((PASSED + 1))
    printf 'ok   %s\n' "$1"
}

fail() {
    FAILED=$((FAILED + 1))
    answer=$(tr '\r\n' '  ' <body | cut -c 1-200)
    # Without an answer, what curl said is all there is.
    [ "$STATUS" != 000 ] || answer=$(tr '\r\n' '  ' <error | cut -c 1-200)
    printf 'FAIL %s (status %s) %s\n' "$1" "$STATUS" "$answer"
}

has() { grep -F -q -- "$1" body; }

# An answer of the assistant: a text and its sources.
answered() { [ "$STATUS" = 200 ] && grep -q '"text":"[^"]' body && has '"sources":['; }

# A header line, whatever the case of its name.
header() { tr -d '\r' <headers | grep -i -q -- "^$1: *$2"; }

# expect NAME STATUS [text...]: the status matches and every text is in the answer.
expect() {
    name=$1
    good=1
    [ "$STATUS" = "$2" ] || good=0
    shift 2
    for text in "$@"; do
        has "$text" || good=0
    done
    if [ "$good" = 1 ]; then ok "$name"; else fail "$name"; fi
    [ "$good" = 1 ]
}

# verdict NAME COMMAND...: passes when the command succeeds.
verdict() {
    name=$1
    shift
    if "$@"; then ok "$name"; else fail "$name"; fi
}

# The first "id" in the answer.
first_id() { tr '\r\n' '  ' <body | sed -n 's/^[^0-9]*"id":\([0-9][0-9]*\).*/\1/p'; }

# The moment this many seconds ago, as the API writes it; GNU date first, then BSD (macOS).
ago() {
    at=$(($(date -u +%s) - $1))
    date -u -d "@$at" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -r "$at" +%Y-%m-%dT%H:%M:%SZ
}

# own_challenge NAME: another challenge in the smoke event, its id in NEW.
own_challenge() {
    post "$E/challenges" "{\"name\":\"$1\",\"category\":\"MISC\",\"points\":100,\"estimateHours\":1}"
    NEW=
    [ "$STATUS" != 201 ] || NEW=$(first_id)
    expect "POST challenges adds \"$1\"" 201 "\"name\":\"$1\""
    [ -n "$NEW" ] || stop "without that challenge the rest cannot run."
}

# The flat JSON object with this id, on one line.
object() { tr '{' '\n' <body | grep -F "\"id\":$1,"; }

# ---- cleaning up ----

cleanup() {
    trap '' INT TERM HUP PIPE
    # The answer to the create may have been lost: then find the event by its own name.
    if [ -z "$EVENT_ID" ] && [ "$CREATING" = 1 ]; then
        get /api/events
        EVENT_ID=$(tr '{' '\n' <body | grep -F "\"name\":\"$EVENT_NAME\"" \
            | sed -n 's/.*"id":\([0-9][0-9]*\).*/\1/p')
    fi
    # Both names, because the answer to the rename may have been lost.
    if [ -n "$PLAYER_PATH" ]; then
        for path in "$PLAYER_PATH" "$PLAYER_PATH%20new"; do
            delete "$path"
            if [ "$STATUS" = 200 ]; then
                printf 'cleaned up: the smoke player removed\n'
            elif [ "$STATUS" != 404 ]; then
                printf 'WARNING: could not remove "%s" (status %s); remove it in admin mode.\n' "$path" "$STATUS"
            fi
        done
    fi
    if [ -n "$PLAYER2_PATH" ]; then
        delete "$PLAYER2_PATH"
        if [ "$STATUS" = 200 ]; then
            printf 'cleaned up: the second smoke player removed\n'
        elif [ "$STATUS" != 404 ]; then
            printf 'WARNING: could not remove "%s" (status %s); remove it in admin mode.\n' "$PLAYER2_PATH" "$STATUS"
        fi
    fi
    if [ -n "$EVENT_ID" ]; then
        delete "/api/events/$EVENT_ID"
        if [ "$STATUS" = 204 ] || [ "$STATUS" = 404 ]; then
            printf 'cleaned up: event %s deleted\n' "$EVENT_ID"
        else
            printf 'WARNING: could not delete event %s "%s" (status %s); delete it in admin mode.\n' \
                "$EVENT_ID" "$EVENT_NAME" "$STATUS"
        fi
    fi
    cd / && rm -rf "$WORK"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP PIPE

finish() {
    printf '\n%s passed, %s failed (%s)\n' "$PASSED" "$FAILED" "$BASE"
    [ "$FAILED" = 0 ]
    exit
}

stop() {
    printf 'Stopped: %s\n' "$1"
    finish
}

# ---- the hub and its headers ----

get /api/events
if [ "$STATUS" = 000 ]; then
    fail "the hub answers"
    stop "no hub answers at $BASE. Start it, or give its address: sh scripts/smoke.sh <base-url>"
fi
ok "the hub answers"
expect "GET /api/events lists events" 200 '"id":' '"name":'
verdict "API header X-Content-Type-Options: nosniff" header X-Content-Type-Options nosniff
verdict "API header X-Frame-Options" header X-Frame-Options DENY
verdict "API header Referrer-Policy" header Referrer-Policy no-referrer
verdict "API header Content-Security-Policy has script-src 'self'" \
    header Content-Security-Policy ".*script-src 'self'"
verdict "API header Cache-Control: no-store" header Cache-Control no-store

get /api/players
expect "GET /api/players lists the team" 200 '"name":'
# Only used as assignee inside the smoke event; the player itself is not changed.
PLAYER=$(tr '{' '\n' <body | sed -n 's/.*"name":"\([^"\\]*\)".*/\1/p' | sed -n 1p)

get /api/state/status
expect "GET /api/state/status says whether saving works" 200 '"file":' '"lastSaved":' '"lastError":'

# ---- an event of our own ----

today=$(date -u +%Y-%m-%d)
EVENT_NAME="smoke test $(date -u '+%Y-%m-%d %H:%M:%S') #$$"
CREATING=1
post /api/events "{\"name\":\"$EVENT_NAME\",\"start\":\"${today}T00:00:00Z\",\"end\":\"${today}T23:59:59Z\"}"
# Only an answer with our own name gives the id that everything below writes to and deletes.
if [ "$STATUS" = 201 ] && has "\"name\":\"$EVENT_NAME\""; then
    EVENT_ID=$(first_id)
fi
if [ -z "$EVENT_ID" ]; then
    fail "POST /api/events creates the smoke event"
    stop "the hub did not create the event, so nothing else can be tested safely."
fi
ok "POST /api/events creates the smoke event ($EVENT_ID)"
E=/api/events/$EVENT_ID

# ---- challenges ----

post "$E/challenges" '{"name":"smoke one","category":"WEB","points":100,"estimateHours":2,"link":"https://example.org/smoke"}'
expect "POST challenges adds a challenge" 201 '"name":"smoke one"'
expect "a new challenge has no flag" 201 '"flag":null'
CHALLENGE_ID=
[ "$STATUS" != 201 ] || CHALLENGE_ID=$(first_id)

post "$E/challenges/bulk" '[{"name":"smoke two","category":"CRYPTO","points":200,"estimateHours":1},{"name":"smoke three","category":"MISC","points":50,"estimateHours":0.5}]'
expect "POST challenges/bulk adds two" 201 '"name":"smoke two"' '"name":"smoke three"'

post "$E/challenges" '{"name":"smoke wrong","category":"WEB","points":0,"estimateHours":1}'
expect "a refused add names its field" 400 '"detail":"Points must be a number from 1 to 1000."'

post "$E/challenges" '{"name":"smoke link","category":"WEB","points":10,"estimateHours":1,"link":"javascript:alert(1)"}'
expect "a javascript: link is refused" 400 '"detail":"Link must start with http:// or https://."'

if [ -z "$CHALLENGE_ID" ]; then
    stop "without a challenge the rest cannot run."
fi
C=/api/challenges/$CHALLENGE_ID

put "$C" "{\"status\":\"IN_PROGRESS\",\"assignee\":\"$PLAYER\",\"hoursSpent\":1.5,\"firstBlood\":false}"
expect "PUT challenge changes status, assignee and hours" 200 \
    '"status":"IN_PROGRESS"' "\"assignee\":\"$PLAYER\"" '"hoursSpent":1.5'

get "$E/challenges"
line=$(object "$CHALLENGE_ID")
shown() {
    [ "$STATUS" = 200 ] || return 1
    for text in '"status":"IN_PROGRESS"' "\"assignee\":\"$PLAYER\"" '"hoursSpent":1.5'; do
        printf '%s' "$line" | grep -F -q -- "$text" || return 1
    done
}
verdict "the board shows the change" shown

get "$C/activity"
expect "GET challenge activity lists its changes" 200 "\"challengeId\":$CHALLENGE_ID,"

patch "$C" '{"addHours":0.75}'
expect "PATCH challenge adds hours and leaves the rest" 200 \
    '"status":"IN_PROGRESS"' "\"assignee\":\"$PLAYER\"" '"hoursSpent":2.25'

patch "$C" '{"points":150}'
expect "PATCH challenge changes one detail and leaves the rest" 200 \
    '"name":"smoke one"' '"points":150' '"link":"https://example.org/smoke"' '"hoursSpent":2.25'

patch "$E" "{\"end\":\"${today}T22:00:00Z\"}"
expect "PATCH event changes the end and leaves the rest" 200 \
    "\"name\":\"$EVENT_NAME\"" "\"start\":\"${today}T00:00:00Z\"" "\"end\":\"${today}T22:00:00Z\""

# The event is our own, so a new name and a refused end harm nobody.
patch "$E" "{\"name\":\"$EVENT_NAME renamed\"}"
expect "PATCH event renames and keeps start and end" 200 \
    "\"name\":\"$EVENT_NAME renamed\"" "\"start\":\"${today}T00:00:00Z\"" "\"end\":\"${today}T22:00:00Z\""
patch "$E" '{"end":"2000-01-01T00:00:00Z"}'
expect "PATCH event refuses an end before the start" 400 '"detail":"The end must be after the start."'

own_challenge "smoke patch"
P=/api/challenges/$NEW
patch "$P" "{\"assignee\":\"$PLAYER\"}"
expect "PATCH assigning an open challenge starts it" 200 \
    '"status":"IN_PROGRESS"' "\"assignee\":\"$PLAYER\"" '"hoursSpent":0.0,'
patch "$P" '{"hoursSpent":1.25}'
expect "PATCH hours keeps the assignee set before" 200 \
    '"status":"IN_PROGRESS"' "\"assignee\":\"$PLAYER\"" '"hoursSpent":1.25,'
patch "$P" '{"status":"STUCK"}'
expect "PATCH status keeps the hours set before" 200 \
    '"status":"STUCK"' "\"assignee\":\"$PLAYER\"" '"hoursSpent":1.25,'
patch "$P" '{"points":175}'
expect "PATCH points keeps the board fields" 200 \
    '"points":175,' '"status":"STUCK"' "\"assignee\":\"$PLAYER\"" '"hoursSpent":1.25,'
patch "$P" '{"colour":"red"}'
expect "PATCH refuses an unknown field" 400 'Unknown field \"colour\".'

put "$C/timer" "{\"startedAt\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\"}"
delete "$C/timer?count=true"
# Seconds are too short to count, so the hours stay as they were.
expect "DELETE timer with count answers with the challenge and the added hours" 200 \
    "\"id\":$CHALLENGE_ID," '"hoursSpent":2.25' '"added":0'

# ---- a player of our own ----

STAMP="$(date -u +%m%d%H%M%S)-$$"
PLAYER_PATH="/api/players/smoke%20player%20$STAMP"
post /api/players "{\"name\":\"smoke player $STAMP\",\"availableHours\":1}"
expect "POST players adds a player" 201 "\"name\":\"smoke player $STAMP\""
post /api/players "{\"name\":\"SMOKE player $STAMP\",\"availableHours\":1}"
expect "the same name in other case is refused" 400 "smoke player $STAMP is already a player."
post "$PLAYER_PATH/rename" "{\"name\":\"smoke player $STAMP new\"}"
expect "POST rename gives the player another name" 200 "\"name\":\"smoke player $STAMP new\""
delete "$PLAYER_PATH%20new"
if expect "DELETE player removes it and says what changed" 200 '"unassigned":0' '"timersStopped":0'; then
    PLAYER_PATH=
fi
get /api/players
player_gone() { [ "$STATUS" = 200 ] && ! has "smoke player $STAMP"; }
verdict "the smoke player is gone" player_gone

# ---- counting timers ----

own_challenge "smoke timer"
TIMED=$NEW
T=/api/challenges/$TIMED
patch "$T" "{\"assignee\":\"$PLAYER\"}"

# A few seconds extra, so a small difference between the two clocks cannot make it less than 30 minutes.
# The hours are rounded to two decimals, so they do not show.
half_hour() {
    started=$(ago 1805)
    put "$T/timer" "{\"player\":\"$PLAYER\",\"startedAt\":\"$started\"}"
    # A start the hub does not accept becomes "now", so look.
    expect "$1" 200 "\"startedAt\":\"$started\""
}

half_hour "PUT timer starts 30 minutes back"
delete "$T/timer?count=true"
expect "counting the timer adds half an hour" 200 '"hoursSpent":0.5,' '"added":0.5'
delete "$T/timer?count=true"
expect "counting it again adds nothing" 200 '"hoursSpent":0.5,' '"added":0.0'

half_hour "PUT timer starts another one"
delete "$T/timer?count=true&maxHours=0.25"
expect "a timer over maxHours is refused with its hours" 409 '"elapsedHours":0.5'
get "$E/timers"
expect "the refused timer keeps running" 200 "\"$TIMED\":{"
delete "$T/timer?count=true&solve=true"
expect "counting with solve leaves the challenge solved" 200 \
    '"status":"SOLVED"' '"hoursSpent":1.0,' '"added":0.5'

# ---- who did it, and removing a player with a running timer ----

PLAYER2="smoke player $STAMP timer"
PLAYER2_PATH="/api/players/smoke%20player%20$STAMP%20timer"
post /api/players "{\"name\":\"$PLAYER2\",\"availableHours\":1}"
expect "POST players adds a second player" 201 "\"name\":\"$PLAYER2\""

# ---- the flag ----

# Braces and capitals: a text that no answer holds by accident.
FLAG='SMOKE{do_not_leak_83}'
# The log only says "saved the flag" when it knows who did it.
ACTOR="smoke%20player%20$STAMP%20timer"
patch "$C" "{\"flag\":\"  $FLAG  \"}"
expect "PATCH challenge saves a flag, trimmed" 200 "\"flag\":\"$FLAG\""
patch "$C" "{\"flag\":\"  $FLAG  \"}"
expect "the same flag again leaves it" 200 "\"flag\":\"$FLAG\""
patch "$C" "{\"flag\":\"$(printf '%201s' '' | tr ' ' x)\"}"
expect "a flag of 201 characters is refused" 400 '"detail":"A flag must be text of at most 200 characters."'
# The two characters \t and \n are JSON escapes: a raw control byte makes the JSON itself invalid, and
# the refusal would then say nothing about the flag.
patch "$C" '{"flag":"SMOKE{two\twords}"}'
expect "a flag with a tab inside is refused" 400 '"detail":"A flag must be one line of text."'
patch "$C" '{"flag":"SMOKE{two\nlines}"}'
expect "a flag with a line break inside is refused" 400 '"detail":"A flag must be one line of text."'
get "$E/challenges"
expect "the refused flags left the saved one" 200 "\"flag\":\"$FLAG\""

# Both while the flag is still there, or they would prove nothing.
get "$C/activity"
log_without_flag() { [ "$STATUS" = 200 ] && has 'saved the flag' && ! has "$FLAG"; }
verdict "the activity log says a flag was saved, without its text" log_without_flag
# Answers can be shown on a shared screen. A local model may need longer.
post "$E/assistant" '{"question":"what happened with smoke one?"}' 90
answer_without_flag() { answered && ! has 'do_not_leak'; }
verdict "the assistant answers about that challenge without the flag" answer_without_flag

# Only after the two checks above, which look for the first flag.
patch "$C" "{\"status\":\"STUCK\",\"flag\":\"SMOKE{mine}\",\"expectedFlag\":\"SMOKE{never_saved}\"}"
expect "a flag that was not expected gives 409 with the current one" 409 \
    '"detail":"Another flag was saved for this challenge."' "\"flag\":\"$FLAG\""
get "$E/challenges"
# The brace in the flag cuts the line of object() short, but the status comes before it.
conflict_changed_nothing() {
    [ "$STATUS" = 200 ] && has "\"flag\":\"$FLAG\"" \
        && object "$CHALLENGE_ID" | grep -F -q '"status":"IN_PROGRESS"'
}
verdict "the refused patch changed neither flag nor status" conflict_changed_nothing
patch "$C" "{\"expectedFlag\":\"$FLAG\"}"
expect "expectedFlag without flag is refused" 400 '"detail":"Send expectedFlag only together with flag."'
patch "$C" "{\"flag\":\"SMOKE{second}\",\"expectedFlag\":\"$FLAG\"}"
expect "the expected flag is replaced" 200 '"flag":"SMOKE{second}"'

patch "$C" '{"flag":null}'
expect "PATCH flag null clears the flag" 200 '"flag":null'
# Set one again, or clearing with an expectation would have nothing to clear.
patch "$C" '{"flag":"SMOKE{third}","expectedFlag":null}'
expect "expecting no flag saves one when there is none" 200 '"flag":"SMOKE{third}"'
patch "$C" '{"flag":null,"expectedFlag":"SMOKE{third}"}'
expect "flag null with the expected flag clears it" 200 '"flag":null'
ACTOR=

own_challenge "smoke leaver"
LEFT=$NEW
L=/api/challenges/$LEFT
# The header is percent-encoded. The assignee is somebody else, so the name can only come from it.
ACTOR="smoke%20player%20$STAMP%20timer"
patch "$L" "{\"assignee\":\"$PLAYER\"}"
ACTOR=
get "$L/activity"
actor_named() {
    [ "$STATUS" = 200 ] && tr '{' '\n' <body | grep -F "\"challengeId\":$LEFT," | grep -F -q "\"actor\":\"$PLAYER2\""
}
verdict "the activity log names the X-Hub-Player as actor" actor_named
only_its_own() {
    [ "$STATUS" = 200 ] && has "\"challengeId\":$LEFT," \
        && ! tr '{' '\n' <body | grep -F '"challengeId":' | grep -v -F -q "\"challengeId\":$LEFT,"
}
verdict "challenge activity has only its own entries" only_its_own

patch "$L" "{\"assignee\":\"$PLAYER2\"}"
started=$(ago 3605)
put "$L/timer" "{\"player\":\"$PLAYER2\",\"startedAt\":\"$started\"}"
expect "PUT timer starts 60 minutes back" 200 "\"startedAt\":\"$started\""
delete "$PLAYER2_PATH"
if expect "removing that player frees the challenge and stops the timer" 200 '"unassigned":1' '"timersStopped":1'; then
    PLAYER2_PATH=
fi
get "$E/challenges"
line=$(object "$LEFT")
left_behind() {
    [ "$STATUS" = 200 ] || return 1
    for text in '"status":"OPEN"' '"assignee":null' '"hoursSpent":1.0,'; do
        printf '%s' "$line" | grep -F -q -- "$text" || return 1
    done
}
verdict "the freed challenge is open with the hour counted" left_behind

# ---- note and pin ----

put "$C/notes" '{"text":"smoke note"}'
expect "PUT notes sets a note" 200 '"text":"smoke note"'
get "$E/notes"
expect "GET notes shows it" 200 "\"$CHALLENGE_ID\":\"smoke note\""
get "$E/notes/details"
expect "GET notes/details shows it" 200 '"text":"smoke note"'
put "$C/notes" '{"text":""}'
expect "PUT notes clears the note" 200 '"text":""'
get "$E/notes"
cleared() { [ "$STATUS" = 200 ] && ! has 'smoke note'; }
verdict "the note is gone" cleared

get "$E/pin"
expect "GET pin gives 204 when nothing is pinned" 204
put "$E/pin" '{"text":"smoke pin"}'
expect "PUT pin pins a message" 200 '"text":"smoke pin"'
get "$E/pin"
expect "GET pin shows it" 200 '"text":"smoke pin"'
put "$E/pin" '{"text":"smoke unseen","expected":"2000-01-01T00:00:00Z"}'
expect "PUT pin does not overwrite a newer pin unseen" 409 '"pin":{' '"text":"smoke pin"'
get "$E/pin"
seen=$(sed -n 's/.*"updatedAt":"\([^"]*\)".*/\1/p' body)
put "$E/pin" "{\"text\":\"smoke seen\",\"expected\":\"$seen\"}"
expect "PUT pin with the right expected replaces it" 200 '"text":"smoke seen"'
put "$E/pin" '{"text":""}'
expect "PUT pin with a blank text removes it" 204
get "$E/pin"
expect "the pin is gone" 204

# ---- panels and assistant ----

for panel in capacity progress game activity attention plan notes; do
    get "$E/$panel"
    expect "GET $panel answers for the new event" 200
done

# A local model (ASSISTANT_ADAPTER=ollama) may need longer than the other requests.
post "$E/assistant" '{"question":"how are we doing?"}' 90
verdict "POST assistant answers with a text and sources" answered

# ---- refusals ----

get /api/events/999999999/challenges
expect "an unknown event gives 404 with a friendly text" 404 '"detail":"Event 999999999 does not exist."'

# Over the 1 MB limit. SecurityFilter refuses it before chain.doFilter, so no controller sees it and
# nothing changes. It goes to the pin of the smoke event and not to PUT /api/state (which replaces
# everything): even a hub without the filter cannot lose anything, a pin over 280 characters is refused.
{
    printf '{"text":"'
    dd if=/dev/zero bs=1024 count=1100 2>/dev/null | tr '\000' x
    printf '"}'
} >large
request PUT "$BASE$E/pin" <large
expect "a body over 1 MB gets 413" 413 'at most 1 MB'

# ---- on track, and after the end ----

# on_track: asks the question; passes when the answer is based on the progress, whoever worded it.
on_track() {
    post "$E/assistant" '{"question":"Are we on track?"}' 90
    answered && grep -q '"sources":\[[^]]*"getProgress"' body
}

# worded NAME TEXT...: the exact words of the rules; a local model chooses its own, so not judged then.
worded() {
    if has '"adapter":"ollama ('; then
        printf 'skipped: %s (a local model words its own answer)\n' "$1"
        return
    fi
    name=$1
    shift
    expect "$name" 200 "$@"
}

# Start and end around now: with the times of today the answer would depend on the hour of the run.
# Two hours gone, because in the first hour there is no forecast.
from=$(ago 7200)
to=$(ago -36000)
patch "$E" "{\"start\":\"$from\",\"end\":\"$to\"}"
expect "PATCH event moves start and end around now" 200 "\"start\":\"$from\"" "\"end\":\"$to\""
verdict "the assistant judges the running event from getProgress" on_track
# 100 solved ("smoke timer") of the six challenges' 775, too slow to get there in the 12 hours.
worded "it gives the points and the pace" \
    '"text":"The team has 100 of 775 points' 'At this pace the team ends on about'

to=$(ago 300)
patch "$E" "{\"end\":\"$to\"}"
expect "PATCH event moves the end into the past" 200 "\"start\":\"$from\"" "\"end\":\"$to\""
patch "$P" '{"status":"SOLVED"}'
expect "PATCH solves another challenge after the end" 200 '"status":"SOLVED"'
get "$E/progress"
# The greedy .* finds the last sample.
late_counted() {
    [ "$STATUS" = 200 ] && [ "$(sed -n 's/.*"solvedPoints":\([0-9][0-9]*\).*/\1/p' body)" = 275 ]
}
verdict "the progress of the ended event counts the late solve" late_counted
verdict "the assistant answers about the ended event from getProgress" on_track
worded "it says the event has ended, with the same points" \
    '"text":"The event has ended. The team has 275 of 775 points and solved 2 of 6 challenges.'

# ---- removing what was made ----

delete "$C"
expect "DELETE challenge" 204
get "$E/challenges"
removed() { [ "$STATUS" = 200 ] && [ -z "$(object "$CHALLENGE_ID")" ]; }
verdict "the challenge is gone" removed

delete "$E"
if expect "DELETE the smoke event" 204; then
    gone=$EVENT_ID
    EVENT_ID=
    CREATING=0
    get "/api/events/$gone/challenges"
    expect "the event is gone" 404 "Event $gone does not exist."
fi

# ---- the page, when this address serves one ----

# index.html on one line, so a tag over several lines is still found.
flat() { tr '\r\n\t' '   ' <page; }
tag() { flat | grep -i -q -- "$1"; }
no_inline_script() {
    # Take out every script element that is empty; a script tag that is left has content.
    ! flat | sed 's/<script[^>]*> *<\/script>//g' | grep -i -q '<script'
}
files_load() {
    files=$(tr '<' '\n' <page | grep -E '^(script|link rel="stylesheet")' \
        | sed -n -E 's/.*(src|href)="([^":]*)".*/\2/p')
    [ -n "$files" ] || return 1
    for file in $files; do
        request GET "$BASE/${file#/}"
        [ "$STATUS" = 200 ] || return 1
    done
}

request GET "$BASE/"
if [ "$STATUS" = 404 ]; then
    printf 'skipped: no page on this address\n'
else
    verdict "GET / is an HTML page" eval '[ "$STATUS" = 200 ] && header Content-Type text/html'
    cp body page
    verdict "the page has the app root element" tag '<app-root'
    verdict "the page links a stylesheet" tag '<link[^>]*rel="stylesheet"'
    verdict "the page loads a module script" tag '<script[^>]*type="module"'
    verdict "the page has no inline script" no_inline_script
    verdict "the page carries the Content-Security-Policy header" \
        header Content-Security-Policy ".*script-src 'self'"
    verdict "the stylesheet and script files load" files_load
    request GET "$BASE/?view=wall"
    expect "the wall view (?view=wall) answers" 200
fi

finish
