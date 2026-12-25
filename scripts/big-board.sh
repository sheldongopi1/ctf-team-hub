#!/bin/sh
# Fills a running CTF Team Hub with a big, half-played event, to look at the pages with a full board.
#
#   sh scripts/big-board.sh [base-url]             add the event    default: http://localhost:8081
#   sh scripts/big-board.sh --remove [base-url]    delete it again
#
# It adds one event, "Big Board CTF", that started 20 hours ago and ends in 28, and plays it as the
# players the hub already has. It changes no other event and no player. All names are invented.
#
# Two limits of the API: the hub dates a solve itself, so every solve and log entry is "now"; and a
# timer can start at most 8 hours ago, so the forgotten one starts just short of that and passes
# 8 hours a minute later.
#
# Needs curl. No jq: JSON is read by looking for pieces of text, like in smoke.sh.

set -u

EVENT_NAME='Big Board CTF'
MODE=add
BASE=http://localhost:8081
for arg in "$@"; do
    case $arg in
        --remove) MODE=remove ;;
        -*) printf 'usage: sh scripts/big-board.sh [--remove] [base-url]\n' >&2; exit 2 ;;
        *) BASE=$arg ;;
    esac
done
BASE=${BASE%/}

# Only relative file names in here: Git Bash on Windows rewrites paths in the arguments of curl.
WORK=$(mktemp -d "${TMPDIR:-/tmp}/ctfhub-big.XXXXXX") || exit 2
cd "$WORK" || exit 2
trap 'cd / && rm -rf "$WORK"' EXIT
trap 'exit 130' INT TERM HUP

EVENT_ID=
STATUS=000

# ---- requests ----

die() {
    printf '%s\n' "$1" >&2
    [ -z "$EVENT_ID" ] || printf 'The event is only partly filled. Remove it with: sh scripts/big-board.sh --remove %s\n' "$BASE" >&2
    exit 1
}

# Anything but a 2xx ends the script with what the server said.
check() {
    case $STATUS in
        2??) return 0 ;;
        000) die "No answer from $BASE ($1): $(cat error)" ;;
    esac
    # Quotes inside the text become single ones, so the text can be cut out whole.
    detail=$(sed "s/\\\\\"/'/g" body | sed -n 's/.*"detail":"\([^"]*\)".*/\1/p')
    [ -n "$detail" ] || detail=$(cut -c 1-300 body)
    die "The server refused $1 (status $STATUS): $detail"
}

# get PATH / delete PATH: the answer is left in the file "body".
get() {
    : >body
    STATUS=$(curl -sS -g -m 20 -o body -w '%{http_code}' "$BASE$1" 2>error </dev/null)
    check "GET $1"
}

delete() {
    : >body
    STATUS=$(curl -sS -g -m 20 -X DELETE -o body -w '%{http_code}' "$BASE$1" 2>error </dev/null)
    check "DELETE $1"
}

# send METHOD PATH JSON: as the player in ACTOR, so the log says who did it. The body goes through
# stdin, and without 'Expect:' curl may report the interim 100 instead of the answer.
send() {
    : >body
    STATUS=$(printf '%s' "$3" | curl -sS -g -m 20 -X "$1" -H 'Content-Type: application/json' -H 'Expect:' \
        -H "X-Hub-Player: $ACTOR" --data-binary @- -o body -w '%{http_code}' "$BASE$2" 2>error)
    check "$1 $2 $(printf '%s' "$3" | cut -c 1-100)"
}

# The ids of the events with our name.
event_ids() {
    get /api/events
    tr '{' '\n' <body | grep -F "\"name\":\"$EVENT_NAME\"" | sed -n 's/.*"id":\([0-9][0-9]*\),.*/\1/p'
}

# A moment as the API writes it, from seconds since 1970; GNU date first, then BSD (macOS).
moment() {
    date -u -d "@$1" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -r "$1" +%Y-%m-%dT%H:%M:%SZ
}

# ---- remove, or refuse to add twice ----

# A refused request inside $(...) only ends that subshell.
found=$(event_ids) || exit 1

if [ "$MODE" = remove ]; then
    [ -n "$found" ] || { printf 'There is no event named "%s" at %s.\n' "$EVENT_NAME" "$BASE"; exit 0; }
    for id in $found; do
        delete "/api/events/$id"
        printf 'Deleted event %s "%s".\n' "$id" "$EVENT_NAME"
    done
    exit 0
fi

[ -z "$found" ] || die "\"$EVENT_NAME\" already exists at $BASE. Remove it first: sh scripts/big-board.sh --remove $BASE"

# ---- the players ----

get /api/players
# The names stay as JSON writes them, so they can go straight back into a body.
tr '{' '\n' <body | sed -n 's/.*"name":"\(.*\)","availableHours".*/\1/p' >players
PLAYERS=$(grep -c . players)
[ "$PLAYERS" -gt 0 ] || die "The hub has no players."

# as N: play as the Nth player, counting round when the team is smaller. Sets WHO for a JSON body
# and ACTOR for the header, which wants percent-encoded UTF-8.
as() {
    WHO=$(sed -n "$((($1 - 1) % PLAYERS + 1))p" players)
    ACTOR=$(printf '%s' "$WHO" | sed 's/\\"/"/g' | od -An -tx1 -v | tr -d ' \n' | sed 's/../%&/g')
}

# ---- the challenges ----

# One line each: state|category|points|estimate|hours|player|link|extra|name
# extra: "fb" first blood, "stuck" solved after being stuck, minutes of a running timer, or a note.
cat >challenges <<'EOF'
solved|MISC|50|0.5|0.25|1|welcome-mat|fb|Knock Twice, Then Say Hello
solved|WEB|100|1|0.75|2|crumbs|-|Crumbs in the Cookie Jar
progress|CRYPTO|250|3|1.5|3|-|45|The Caesar Who Forgot His Own Shift
open|PWN|500|8|-|-|-|-|Nine Lives of a Dangling Pointer
solved|FORENSICS|150|2|1.75|4|soggy-pcap|-|Soggy Packet Capture
stuck|REVERSING|350|5|4.5|1|-|Unpacked it twice; the third layer checks the clock and exits under a debugger.|Matryoshka Binary
solved|CRYPTO|100|1|0.5|2|-|-|Salt Shaker
solved|WEB|200|2|2.5|3|teapot|fb|I Am a Very Stubborn Teapot
open|MISC|150|2|0.5|-|-|-|Semaphore for Squirrels
solved|PWN|200|3|2|4|lunchbox|-|Buffet Overflow at the Lunchbox Factory
progress|FORENSICS|300|4|2|1|-|120|Who Deleted the Penguin Photos?
solved|REVERSING|100|1|1.25|2|-|-|Spaghetti Decompiled
open|WEB|300|4|-|-|graphql-garden|-|The Gardener's Forgotten Query
solved|MISC|100|1|1|3|-|-|Morse Than You Bargained For
progress|WEB|400|6|3.5|4|session-soup|479|Session Soup With a Side of Race Conditions
open|CRYPTO|450|7|-|-|-|-|Elliptic Curveball
solved|FORENSICS|50|0.5|0.25|1|-|-|Metadata Never Lies
stuck|PWN|400|6|5|2|-|Leak works locally, but the remote libc differs. Tried three versions, none match the offsets.|Return of the Return-Oriented Raccoon
solved|CRYPTO|300|4|3.25|3|xor-diner|stuck|All-Night XOR Diner
open|REVERSING|200|3|-|-|-|-|Firmware From a Forgotten Toaster
solved|WEB|150|2|1.5|4|-|-|Robots Read the Fine Print
progress|MISC|250|3|1|2|-|10|Regex Golf on a Very Windy Course
open|FORENSICS|400|6|-|-|disk-attic|-|The Disk Image Found in the Attic Behind Three Boxes of Holiday Decorations 1998
solved|PWN|100|1|1.5|1|-|fb|Format String Quartet
solved|REVERSING|250|3|3.5|3|clockwork|-|Clockwork License Check
open|MISC|500|8|-|-|-|-|Escape From the Nested Sandbox of Infinite Politeness
stuck|CRYPTO|450|7|6|4|lattice-pier|The lattice attack needs more signatures than the oracle hands out; 40 of about 90 collected.|Lattice Fishing Off the Pier
solved|FORENSICS|200|2|2|2|-|-|Echoes in the Spectrogram
progress|PWN|350|5|2.25|3|-|200|Heap Feng Shui for Beginners
open|WEB|250|3|1|-|-|-|Server-Side Jam at the Bakery
solved|MISC|200|2|1.75|4|-|-|QR Code Jigsaw
solved|CRYPTO|150|2|2|1|twice-pad|-|The Pad That Was Used Twice
open|PWN|450|7|-|-|-|-|Kernel of Truth
progress|REVERSING|300|4|1.5|4|-|-|Virtual Machine Inside a Virtual Vending Machine
solved|WEB|350|4|5|1|parcel|stuck|Parcel Tracker With Too Many Forwarding Addresses
open|FORENSICS|250|3|0.75|-|-|-|Memory Dump of a Daydream
solved|PWN|150|2|1|2|-|-|Off by One, On by Accident
stuck|WEB|500|8|6.5|3|proxy-maze|Request smuggling works through the first proxy only; the second one normalises our headers.|The Extraordinarily Long-Winded Proxy Chain That Nobody Volunteered to Untangle
open|CRYPTO|200|2|-|-|-|-|Vigenere in the Vineyard
solved|REVERSING|150|2|1.5|4|-|-|Pocket Calculator With Opinions
progress|FORENSICS|350|5|2.5|2|zip-onion|-|Zip Inside a Zip Inside a Zip
open|MISC|300|4|-|-|-|-|Chess Puzzle With Suspicious Pawns
solved|CRYPTO|350|4|4|1|-|fb|Prime Suspects Share a Factor
open|REVERSING|400|6|2|-|-|-|Obfuscated Lullaby
solved|FORENSICS|100|1|0.75|3|-|-|Tape Recorder Time Machine
progress|PWN|150|2|0.5|1|-|-|Canary in the Wrong Coal Mine
open|PWN|250|3|-|-|shellcode-cafe|-|Shellcode Served in Very Small Cups
stuck|MISC|400|5|3|4|-|The audio hides a second channel, but every tool we tried reads it as noise. Ideas welcome.|Whale Song Steganography
solved|REVERSING|50|0.5|0.5|2|-|-|Strings Attached
progress|CRYPTO|400|6|1|2|-|-|Diffie-Hellman at a Masked Ball
open|FORENSICS|450|7|-|-|-|-|Ghost in the Journaled File System
open|MISC|100|1.5|0.5|-|-|-|Cron Job From the Future
open|REVERSING|500|8|-|-|-|-|The Self-Modifying Sourdough Starter
open|WEB|50|0.5|-|-|-|-|View Source, Obviously
EOF

# ---- the event and its board ----

as 1
now=$(date -u +%s)
send POST /api/events "{\"name\":\"$EVENT_NAME\",\"start\":\"$(moment $((now - 20 * 3600)))\",\"end\":\"$(moment $((now + 28 * 3600)))\"}"
EVENT_ID=$(sed -n 's/^{"id":\([0-9][0-9]*\),.*/\1/p' body)
[ -n "$EVENT_ID" ] || die "The answer to the new event has no id: $(cat body)"
E=/api/events/$EVENT_ID

: >entries
while IFS='|' read -r state category points estimate hours player link extra name; do
    [ "$link" = - ] && link= || link=",\"link\":\"https://example.com/challenges/$link\""
    printf '{"name":"%s","category":"%s","points":%s,"estimateHours":%s%s}\n' \
        "$name" "$category" "$points" "$estimate" "$link" >>entries
done <challenges

# The bulk add takes at most 50 lines at a time.
: >ids
for lines in '1,27p' '28,$p'; do
    send POST "$E/challenges/bulk" "[$(sed -n "$lines" entries | tr '\n' ',' | sed 's/,$//')]"
    # The answer has no last newline and sed keeps it that way, which would glue two ids together.
    { tr '{' '\n' <body; echo; } | sed -n 's/.*"id":\([0-9][0-9]*\),.*/\1/p' >>ids
done

# ---- playing it ----

# change JSON: a partial update of the challenge in hand.
change() { send PATCH "$C" "$1"; }
start() { change "{\"status\":\"IN_PROGRESS\",\"assignee\":\"$WHO\"}"; }

# timer MINUTES: the hub quietly starts it "now" when it does not accept the time, so look.
timer() {
    started=$(moment $(($(date -u +%s) - $1 * 60)))
    send PUT "$C/timer" "{\"player\":\"$WHO\",\"startedAt\":\"$started\"}"
    grep -F -q "\"startedAt\":\"$started\"" body \
        || printf 'WARNING: the hub did not take a start %s minutes ago; do the two clocks agree?\n' "$1" >&2
}

SOLVED=0 BLOODS=0 PROGRESS=0 TIMERS=0 STUCK=0 OPEN=0 FLAGS=0 line=0
while IFS='|' read -r state category points estimate hours player link extra name; do
    line=$((line + 1))
    C=/api/challenges/$(sed -n "${line}p" ids)
    case $state in
        solved)
            as "$player"
            start
            [ "$extra" != stuck ] || change '{"status":"STUCK"}'
            blood=false
            [ "$extra" != fb ] || { blood=true; BLOODS=$((BLOODS + 1)); }
            # Every other solve keeps its flag, saved just before solving; made from the name, so no two match.
            if [ $((SOLVED % 2)) -eq 0 ]; then
                flag=$(printf '%s' "$name" | tr 'A-Z' 'a-z' | tr 'aeio' '4310' | tr -cs 'a-z0-9' '_')
                change "{\"flag\":\"BIG{${flag%_}}\"}"
                FLAGS=$((FLAGS + 1))
            fi
            change "{\"status\":\"SOLVED\",\"hoursSpent\":$hours,\"firstBlood\":$blood}"
            SOLVED=$((SOLVED + 1))
            ;;
        progress)
            as "$player"
            change "{\"status\":\"IN_PROGRESS\",\"assignee\":\"$WHO\",\"hoursSpent\":$hours}"
            [ "$extra" = - ] || { timer "$extra"; TIMERS=$((TIMERS + 1)); }
            PROGRESS=$((PROGRESS + 1))
            ;;
        stuck)
            as "$player"
            start
            send PUT "$C/notes" "{\"text\":\"$extra\",\"author\":\"$WHO\"}"
            change "{\"status\":\"STUCK\",\"hoursSpent\":$hours}"
            STUCK=$((STUCK + 1))
            ;;
        open)
            # Somebody looked at it and put it back.
            [ "$hours" = - ] || { as "$line"; change "{\"hoursSpent\":$hours}"; }
            OPEN=$((OPEN + 1))
            ;;
    esac
done <challenges

as 1
send PUT "$E/pin" "{\"text\":\"Halfway there! Flags look like BIG{...}. Post what you tried in the card note before you call something stuck, and stop your timer when you take a break. Pizza arrives at the top of the hour.\",\"author\":\"$WHO\"}"

# ---- what was made ----

printf 'Made event %s "%s" with %s challenges: %s solved (%s first blood), %s in progress (%s timers), %s stuck, %s open. %s flags saved.\n' \
    "$EVENT_ID" "$EVENT_NAME" "$line" "$SOLVED" "$BLOODS" "$PROGRESS" "$TIMERS" "$STUCK" "$OPEN" "$FLAGS"
printf 'All solves are dated now: the API does not take a solve time.\n'

# The dev backend serves no page; that comes from the Angular server.
PAGE=$BASE
STATUS=$(curl -sS -g -m 20 -o body -w '%{http_code}' "$BASE/" 2>error </dev/null)
[ "$STATUS" = 200 ] || PAGE=http://localhost:4200
printf 'Board: %s/  (pick "%s" as the event)\n' "$PAGE" "$EVENT_NAME"
printf 'Wall:  %s/?view=wall&event=%s\n' "$PAGE" "$EVENT_ID"
printf 'Remove it with: sh scripts/big-board.sh --remove %s\n' "$BASE"
