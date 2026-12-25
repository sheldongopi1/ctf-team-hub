package nl.sheldongopi.ctfhub.event;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Category.*;
import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.*;

import java.nio.file.Path;
import java.text.Normalizer;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import nl.sheldongopi.ctfhub.ApiErrors;
import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.activity.Activity.Kind;
import nl.sheldongopi.ctfhub.activity.ActorHeader;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengePatch;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;
import nl.sheldongopi.ctfhub.challenge.Note;
import nl.sheldongopi.ctfhub.challenge.NoteDetails;
import nl.sheldongopi.ctfhub.challenge.NoteStamp;
import nl.sheldongopi.ctfhub.challenge.NoteText;

/**
 * Keeps all hub data in memory, filled with invented demo data at startup. Everything is lost
 * on restart, unless a state file is set (see {@link StateFile}). This is the only class that
 * knows where data lives, so a real database can replace it later without touching the
 * controllers.
 */
@Component
public class EventStore {

    public static final long LIVE_EVENT_ID = 1;
    public static final long PAST_EVENT_ID = 2;
    /** How many entries a reader of the activity feed gets. */
    public static final int FEED_SIZE = 50;
    /** How many log entries are kept per event, so a busy event cannot push out another one's. */
    static final int ACTIVITY_LIMIT = 200;
    static final Duration MAX_EVENT_LENGTH = Duration.ofDays(7);
    // Far above any real event, but stops a typo from wrecking the capacity numbers.
    static final double MAX_HOURS_SPENT = 1000;
    static final int MAX_PLAYERS = 100;
    // New ids count up from the highest loaded one, so a huge one would wrap around.
    static final long MAX_ID = 1_000_000_000;
    static final long SAVE_RETRY_SECONDS = 30;
    // Checks a loaded file against the same annotations as the request bodies.
    private static final Validator VALIDATOR = Validation.buildDefaultValidatorFactory().getValidator();

    private final Clock clock;
    private final List<CtfEvent> events;
    private long lastEventId = PAST_EVENT_ID;
    private final List<Player> players = new ArrayList<>(List.of(
            new Player("Sheldon", 10),
            new Player("Maya", 8),
            new Player("Jax", 6),
            new Player("Noor", 12)));
    private final Map<Long, Challenge> challenges = new LinkedHashMap<>();
    // Only counts up, so the id of a deleted challenge is never given to another one.
    private long lastId;
    // Challenge id to note. Kept apart from Challenge because notes are not part of the board rules.
    private final Map<Long, String> notes = new HashMap<>();
    // Only for notes whose writer or time is known.
    private final Map<Long, NoteStamp> noteStamps = new HashMap<>();
    // Event id to its pinned message; an event without one is not in it.
    private final Map<Long, Pin> pins = new HashMap<>();
    // Challenge id to its running work timer; at most one, so the team sees who has it.
    private final Map<Long, Timer> timers = new HashMap<>();
    // An older start than this is not taken over; such a timer was probably forgotten.
    static final Duration MAX_TAKEN_OVER_TIMER = Duration.ofHours(8);
    // 0.01 hour, the smallest step that survives the rounding. Less is a timer started by mistake.
    static final Duration MIN_COUNTED_TIMER = Duration.ofSeconds(36);
    // Newest first; the id decides between entries of the same moment.
    private static final Comparator<Activity> NEWEST_FIRST =
            Comparator.comparing(Activity::time).thenComparingLong(Activity::id).reversed();
    // One log per event id.
    private final Map<Long, TreeSet<Activity>> activities = new HashMap<>();
    private long lastActivityId;
    // Null when no state file is set.
    private StateFile stateFile;

    @Autowired
    public EventStore(Clock clock, @Value("${hub.state-file:}") String stateFilePath) {
        this(clock);
        if (!stateFilePath.isBlank()) {
            StateFile file = new StateFile(Path.of(stateFilePath.strip()), clock);
            // Set only after loading, so that starting up never writes to the file.
            if (file.load(this::importState)) {
                file.holds(exportState());
            }
            stateFile = file;
        }
    }

    /** A store that only lives in memory. */
    public EventStore(Clock clock) {
        this.clock = clock;
        // The demo event is placed around "now", so it is always running when you start the app.
        Instant liveStart = clock.instant().truncatedTo(ChronoUnit.HOURS).minus(Duration.ofHours(10));
        Instant pastStart = liveStart.minus(Duration.ofDays(30));
        events = new ArrayList<>(List.of(
                new CtfEvent(LIVE_EVENT_ID, "Nebula Nights CTF", liveStart, liveStart.plus(Duration.ofHours(24))),
                new CtfEvent(PAST_EVENT_ID, "Winter Warmup CTF", pastStart, pastStart.plus(Duration.ofHours(12)))));

        seed(LIVE_EVENT_ID, "Sanity Check", MISC, 50, SOLVED, "Maya", 0.5, 0.5, liveStart.plus(Duration.ofMinutes(20)), true);
        seed(LIVE_EVENT_ID, "Cookie Monster", WEB, 100, SOLVED, "Sheldon", 1, 1, liveStart.plus(Duration.ofHours(1)), false);
        seed(LIVE_EVENT_ID, "Packet Soup", FORENSICS, 200, SOLVED, "Noor", 2, 2, liveStart.plus(Duration.ofHours(4)), false);
        seed(LIVE_EVENT_ID, "Template Trouble", WEB, 250, SOLVED, "Jax", 3, 2.5, liveStart.plus(Duration.ofHours(6)), false);
        seed(LIVE_EVENT_ID, "Baby RSA", CRYPTO, 200, IN_PROGRESS, "Sheldon", 3, 2, null, false);
        seed(LIVE_EVENT_ID, "Hidden in Plain Sight", FORENSICS, 150, IN_PROGRESS, "Maya", 2, 1.5, null, false);
        seed(LIVE_EVENT_ID, "Log Jam", MISC, 100, IN_PROGRESS, "Noor", 1.5, 0.5, null, false);
        seed(LIVE_EVENT_ID, "Padding Oracle", CRYPTO, 350, STUCK, "Noor", 4, 5, null, false);
        seed(LIVE_EVENT_ID, "Heap of Trouble", PWN, 400, STUCK, "Jax", 6, 3, null, false);
        seed(LIVE_EVENT_ID, "Stack Smash", PWN, 300, OPEN, null, 5, 0, null, false);
        seed(LIVE_EVENT_ID, "Crackme 1", REVERSING, 250, OPEN, null, 4, 0, null, false);
        seed(LIVE_EVENT_ID, "Lattice Lunch", CRYPTO, 450, OPEN, null, 6, 0, null, false);

        // Ids follow the order above: Template Trouble, Baby RSA and Padding Oracle.
        demoLink(4, "https://ctf.example.org/challenges/template-trouble");
        demoLink(5, "https://ctf.example.org/challenges/baby-rsa");
        demoLink(8, "https://ctf.example.org/challenges/padding-oracle");

        seed(PAST_EVENT_ID, "Hello Flag", MISC, 50, SOLVED, "Jax", 0.5, 0.5, pastStart.plus(Duration.ofMinutes(15)), false);
        seed(PAST_EVENT_ID, "Caesar Salad", CRYPTO, 100, SOLVED, "Sheldon", 1, 1, pastStart.plus(Duration.ofHours(2)), true);
        seed(PAST_EVENT_ID, "Login Bypass", WEB, 200, SOLVED, "Maya", 2, 3, pastStart.plus(Duration.ofHours(5)), false);
        seed(PAST_EVENT_ID, "Tiny Overflow", PWN, 300, STUCK, "Noor", 4, 6, null, false);

        // The two stuck challenges of the live event: Padding Oracle and Heap of Trouble.
        notes.put(8L, "Tried a padding oracle script, but the server blocks us after 50 requests; see scripts/oracle.py.");
        notes.put(9L, "Use-after-free found in the delete option, no libc leak yet; the gdb log is in pwn/heap/.");
        Instant now = clock.instant().truncatedTo(ChronoUnit.MINUTES);
        noteStamps.put(8L, new NoteStamp("Noor", now.minus(Duration.ofMinutes(50))));
        noteStamps.put(9L, new NoteStamp("Jax", now.minus(Duration.ofMinutes(20))));
        pins.put(LIVE_EVENT_ID, new Pin(
                "Flag format: NEB{...}. Mark a challenge solved here after the organisers accept the flag.",
                null, now.minus(Duration.ofHours(1))));
    }

    private void seed(long eventId, String name, Category category, int points, Status status, String assignee,
            double estimateHours, double hoursSpent, Instant solvedAt, boolean firstBlood) {
        long id = ++lastId;
        Challenge seeded = new Challenge(id, eventId, name, category, points, status, assignee, estimateHours,
                hoursSpent, solvedAt, firstBlood);
        challenges.put(id, seeded);
        // Only solves have a known time, and they keep the feed from starting empty.
        if (status == SOLVED) {
            log(Kind.SOLVED, seeded, solvedAt);
            if (firstBlood) {
                log(Kind.FIRST_BLOOD, seeded, solvedAt);
            }
        }
    }

    private void demoLink(long id, String link) {
        challenges.computeIfPresent(id, (key, c) -> c.withDetails(
                new ChallengeDetails(c.name(), c.category(), c.points(), c.estimateHours(), link)));
    }

    /** @return a copy of everything; one step, so no change can slip in between the lists */
    public synchronized HubState exportState() {
        List<Activity> allActivities = events.stream().flatMap(e -> activity(e.id()).stream()).toList();
        return new HubState(HubState.VERSION, events(), players(), List.copyOf(challenges.values()),
                Map.copyOf(notes), allActivities, Map.copyOf(noteStamps), Map.copyOf(pins),
                Map.copyOf(timers), formerPlayers());
    }

    /**
     * Replaces everything with the state from a file. Notes of unknown challenges, timers of
     * unknown or solved ones, and log entries and pinned messages of unknown events, are dropped.
     *
     * @throws IllegalArgumentException when the file cannot be used; nothing has changed then
     */
    public synchronized void importState(HubState state) {
        // All checks and copies come first, so a refused file leaves the store as it was.
        if (!Objects.equals(state.version(), HubState.VERSION)) {
            String given = state.version() == null ? "no version" : "version " + state.version();
            throw new IllegalArgumentException(
                    "This file has %s, this hub reads version %d.".formatted(given, HubState.VERSION));
        }
        if (state.events() == null || state.events().isEmpty()) {
            throw new IllegalArgumentException("The file must contain at least one event.");
        }
        if (state.players() == null || state.players().isEmpty()) {
            throw new IllegalArgumentException("The file must contain at least one player.");
        }
        if (state.players().size() > MAX_PLAYERS) {
            throw new IllegalArgumentException("The file can hold at most %d players.".formatted(MAX_PLAYERS));
        }
        // copyOf also refuses null entries, which would otherwise fail halfway through the load.
        List<CtfEvent> newEvents = List.copyOf(state.events());
        List<Player> newPlayers = List.copyOf(state.players());
        List<Challenge> newChallenges = state.challenges() == null ? List.of() : List.copyOf(state.challenges());
        Map<Long, String> newNotes = state.notes() == null ? Map.of() : Map.copyOf(state.notes());
        List<Activity> newActivities = state.activities() == null ? List.of() : List.copyOf(state.activities());
        // An empty entry says nothing, so it is left out instead of refusing the file.
        Map<Long, NoteStamp> newStamps = new HashMap<>();
        if (state.noteDetails() != null) {
            state.noteDetails().forEach((id, stamp) -> {
                if (stamp != null) {
                    newStamps.put(id, stamp);
                }
            });
        }

        Map<Long, Pin> newPins = new HashMap<>();
        if (state.pins() != null) {
            state.pins().forEach((id, pin) -> {
                // A blank message is how one is removed, so it says nothing either.
                if (pin != null && (pin.text() == null || !pin.text().isBlank())) {
                    newPins.put(id, pin);
                }
            });
        }

        Map<Long, Timer> newTimers = new HashMap<>();
        if (state.timers() != null) {
            state.timers().forEach((id, timer) -> {
                if (timer != null) {
                    newTimers.put(id, timer);
                }
            });
        }

        // Players plus removed ones, who may only be named on what is history.
        List<Player> newKnown = new ArrayList<>(newPlayers);
        if (state.formerPlayers() != null) {
            state.formerPlayers().stream().filter(name -> name != null && !name.isBlank())
                    .forEach(name -> newKnown.add(new Player(name, 0)));
        }

        Set<Long> eventIds = newEvents.stream().map(CtfEvent::id).collect(Collectors.toSet());
        Set<Long> challengeIds = newChallenges.stream().map(Challenge::id).collect(Collectors.toSet());
        if (eventIds.size() < newEvents.size() || challengeIds.size() < newChallenges.size()) {
            throw new IllegalArgumentException("The file contains the same id twice.");
        }
        for (Challenge c : newChallenges) {
            if (!eventIds.contains(c.eventId())) {
                throw new IllegalArgumentException(
                        "Challenge %s belongs to an event that is not in the file.".formatted(c.name()));
            }
        }

        // A hand-edited file can miss a field. Without this check the load would fail halfway,
        // after the old state is gone, or the board would break later on a missing name.
        boolean complete = newEvents.stream().allMatch(e -> e.name() != null && e.start() != null && e.end() != null)
                && newPlayers.stream().allMatch(p -> p.name() != null && !p.name().isBlank())
                && newChallenges.stream()
                        .allMatch(c -> c.name() != null && c.category() != null && c.status() != null)
                && newActivities.stream().allMatch(act -> act.time() != null && act.kind() != null);
        if (!complete) {
            throw new IllegalArgumentException("The file is damaged: an entry misses a field.");
        }
        checkValues(newEvents, newPlayers, newKnown, newChallenges, newNotes, newStamps, newTimers);
        checkLog(newActivities);
        checkIds(Stream.of(newEvents.stream().map(CtfEvent::id), newChallenges.stream().map(Challenge::id),
                newActivities.stream().map(Activity::id), newActivities.stream().map(Activity::challengeId))
                .flatMap(ids -> ids));
        newPins.keySet().retainAll(eventIds);
        checkPins(newEvents, newKnown, newPins);

        events.clear();
        events.addAll(newEvents);
        players.clear();
        players.addAll(newPlayers);
        challenges.clear();
        newChallenges.forEach(c -> challenges.put(c.id(), c));
        notes.clear();
        notes.putAll(newNotes);
        notes.keySet().retainAll(challengeIds);
        noteStamps.clear();
        noteStamps.putAll(newStamps);
        noteStamps.keySet().retainAll(notes.keySet());
        pins.clear();
        newPins.forEach((id, pin) -> pins.put(id, new Pin(pin.text().strip(), pin.author(), pin.updatedAt())));
        timers.clear();
        Instant now = clock.instant();
        newChallenges.stream()
                .filter(c -> c.status() != Status.SOLVED && newTimers.containsKey(c.id()))
                .forEach(c -> {
                    Timer timer = newTimers.get(c.id());
                    // Like in startTimer: a start in the future, from a clock that was ahead, becomes now.
                    timers.put(c.id(), timer.startedAt().isAfter(now) ? new Timer(timer.player(), now) : timer);
                });
        activities.clear();
        // A deleted challenge lives on in the log, so its id counts as used too.
        lastId = challengeIds.stream().mapToLong(Long::longValue).max().orElse(0);
        lastActivityId = 0;
        for (Activity a : newActivities) {
            if (eventIds.contains(a.eventId())) {
                activities.computeIfAbsent(a.eventId(), id -> new TreeSet<>(NEWEST_FIRST)).add(a);
                lastId = Math.max(lastId, a.challengeId());
                lastActivityId = Math.max(lastActivityId, a.id());
            }
        }
        lastEventId = eventIds.stream().mapToLong(Long::longValue).max().orElseThrow();
        changed();
    }

    /** Refuses a loaded value that the endpoints would refuse too, and names the entry it is in. */
    private void checkValues(List<CtfEvent> newEvents, List<Player> newPlayers, List<Player> newKnown,
            List<Challenge> newChallenges, Map<Long, String> newNotes, Map<Long, NoteStamp> newStamps,
            Map<Long, Timer> newTimers) {
        for (CtfEvent e : newEvents) {
            checkEntry("Event", e.id(), e.name(), () -> {
                EventDetails details = new EventDetails(e.name(), e.start(), e.end());
                checkFields("eventDetails", details);
                checkPeriod(details);
            });
        }
        for (Player p : newKnown) {
            checkEntry("Player", p.name(), p.name(), () -> {
                checkFields("player", p);
                checkFields("playerHours", new PlayerHours(p.availableHours()));
            });
        }
        // Only the team: a removed player is history and cannot be picked or addressed any more.
        Set<String> names = new HashSet<>();
        for (Player p : newPlayers) {
            checkEntry("Player", p.name(), p.name(), () -> {
                checkFields("playerName", new PlayerName(p.name()));
                if (!names.add(nameKey(p.name()))) {
                    throw new IllegalArgumentException("This name is in the file twice.");
                }
            });
        }
        for (Challenge c : newChallenges) {
            checkEntry("Challenge", c.id(), c.name(), () -> {
                checkFields("challengeDetails",
                        new ChallengeDetails(c.name(), c.category(), c.points(), c.estimateHours(),
                                c.link()));
                ChallengeUpdate board = new ChallengeUpdate(c.status(), c.assignee(), c.hoursSpent(), c.firstBlood());
                checkFields("challengeUpdate", board);
                checkUpdate(board, c.status() == Status.SOLVED ? newKnown : newPlayers);
                if (c.flag() != null && c.flag().length() > Challenge.MAX_FLAG_LENGTH) {
                    throw new IllegalArgumentException(ApiErrors.fieldText("challengeUpdate", "flag"));
                }
                // Only for the board rules it throws on; the loaded challenge stays as it is.
                c.apply(board, clock.instant());
                // The progress chart would count it as solved.
                if (c.status() != Status.SOLVED && c.solvedAt() != null) {
                    throw new IllegalArgumentException("Only a solved challenge has a solve time.");
                }
                // The milestones are put in order by this time.
                if (c.status() == Status.SOLVED && c.solvedAt() == null) {
                    throw new IllegalArgumentException("The solve misses its time.");
                }
                // A note of an unknown challenge is dropped, so only these can end up in the hub.
                String note = newNotes.get(c.id());
                if (note != null) {
                    NoteStamp stamp = newStamps.get(c.id());
                    String author = stamp == null ? null : stamp.author();
                    checkFields("noteText", new NoteText(note, author));
                    checkPlayer(author, newKnown);
                }
                Timer timer = newTimers.get(c.id());
                if (timer != null) {
                    if (timer.startedAt() == null) {
                        throw new IllegalArgumentException("The timer misses its start time.");
                    }
                    checkPlayer(timer.player(), newPlayers);
                }
            });
        }
    }

    private static void checkLog(List<Activity> newActivities) {
        for (Activity a : newActivities) {
            // Named by its id: the text that is too long would not help.
            checkEntry("Log entry", a.id(), "", () -> checkFields("activity", a));
        }
    }

    private static void checkIds(Stream<Long> ids) {
        if (ids.anyMatch(id -> id > MAX_ID)) {
            throw new IllegalArgumentException("The file contains an id above %d.".formatted(MAX_ID));
        }
    }

    /** A higher id would be refused at the next load, so the hub could not start again with its own file. */
    private static void checkIdsLeft(long lastUsed, int wanted) {
        if (lastUsed > MAX_ID - wanted) {
            throw new IllegalArgumentException(
                    "Nothing more can be added: the loaded file has an id too close to %d.".formatted(MAX_ID));
        }
    }

    private static void checkPins(List<CtfEvent> newEvents, List<Player> newKnown, Map<Long, Pin> newPins) {
        for (CtfEvent e : newEvents) {
            Pin pin = newPins.get(e.id());
            if (pin != null) {
                checkEntry("Event", e.id(), e.name(), () -> {
                    checkFields("pinText", new PinText(pin.text(), pin.author()));
                    checkPlayer(pin.author(), newKnown);
                });
            }
        }
    }

    private static void checkEntry(String kind, Object id, String name, Runnable check) {
        try {
            check.run();
        } catch (IllegalArgumentException e) {
            Object entry = name.isBlank() ? id : name;
            throw new IllegalArgumentException("%s %s: %s".formatted(kind, entry, e.getMessage()));
        }
    }

    private static void checkFields(String body, Object values) {
        String wrong = VALIDATOR.validate(values).stream()
                .map(violation -> ApiErrors.fieldText(body, violation.getPropertyPath().toString()))
                .distinct()
                .sorted()
                .collect(Collectors.joining(" "));
        if (!wrong.isEmpty()) {
            throw new IllegalArgumentException(wrong);
        }
    }

    /** Null means nobody, which is fine. */
    private static void checkPlayer(String name, List<Player> team) {
        if (name != null && team.stream().noneMatch(p -> p.name().equals(name))) {
            throw new IllegalArgumentException("Unknown player: " + name);
        }
    }

    /** The checks on an update that the annotations of {@link ChallengeUpdate} cannot express. */
    private static void checkUpdate(ChallengeUpdate update, List<Player> team) {
        checkPlayer(update.assignee(), team);
        if (update.hoursSpent() > MAX_HOURS_SPENT) {
            throw new IllegalArgumentException(ApiErrors.fieldText("challengeUpdate", "hoursSpent"));
        }
    }

    /**
     * Called at the end of every successful change, inside the same synchronized step. Calls that
     * turn out to change nothing may come here too: the state file skips those.
     */
    private void changed() {
        if (stateFile != null) {
            stateFile.save(exportState());
        }
    }

    /** Without this, a failed save of the last change of the night would be lost at a restart. */
    @Scheduled(initialDelay = SAVE_RETRY_SECONDS, fixedDelay = SAVE_RETRY_SECONDS, timeUnit = TimeUnit.SECONDS)
    synchronized void retrySave() {
        if (stateFile != null && stateFile.failed()) {
            changed();
        }
    }

    /** Synchronized like the writes, so it never shows a save halfway. */
    public synchronized StateStatus stateStatus() {
        return stateFile == null ? new StateStatus(false, null, null) : stateFile.status();
    }

    public synchronized List<CtfEvent> events() {
        return List.copyOf(events);
    }

    public synchronized List<Player> players() {
        // A copy, so a reader never sees the list change halfway through a calculation.
        return List.copyOf(players);
    }

    public synchronized Optional<CtfEvent> event(long eventId) {
        return events.stream().filter(e -> e.id() == eventId).findFirst();
    }

    public synchronized List<Challenge> challenges(long eventId) {
        return challenges.values().stream().filter(c -> c.eventId() == eventId).toList();
    }

    /** @return challenge id to note, only for the challenges of this event that have one */
    public synchronized Map<Long, String> notes(long eventId) {
        Map<Long, String> ofEvent = new LinkedHashMap<>();
        for (Challenge c : challenges(eventId)) {
            String note = notes.get(c.id());
            if (note != null) {
                ofEvent.put(c.id(), note);
            }
        }
        return ofEvent;
    }

    /** @return like {@link #notes}, with who wrote each note and when */
    public synchronized Map<Long, NoteDetails> noteDetails(long eventId) {
        Map<Long, NoteDetails> ofEvent = new LinkedHashMap<>();
        notes(eventId).forEach((id, text) -> {
            NoteStamp stamp = noteStamps.getOrDefault(id, new NoteStamp(null, null));
            ofEvent.put(id, new NoteDetails(text, stamp.author(), stamp.updatedAt()));
        });
        return ofEvent;
    }

    /** A note by nobody in particular. */
    public synchronized Optional<Note> setNote(long challengeId, String text) {
        return setNote(challengeId, text, null);
    }

    /**
     * Stores the note trimmed, with its author and the time; a blank text removes all of it.
     *
     * @param author a player name, or null when nobody is picked
     * @return the stored note, or empty when the challenge does not exist
     * @throws IllegalArgumentException when the author is not a player
     */
    public synchronized Optional<Note> setNote(long challengeId, String text, String author) {
        if (!challenges.containsKey(challengeId)) {
            return Optional.empty();
        }
        checkPlayer(author, players);
        String stripped = text.strip();
        Instant now = clock.instant();
        String previous = notes.get(challengeId);
        if (stripped.isEmpty()) {
            notes.remove(challengeId);
            noteStamps.remove(challengeId);
        } else if (!stripped.equals(previous) || !noteStamps.containsKey(challengeId)
                || !Objects.equals(noteStamps.get(challengeId).author(), author)) {
            // The same text by the same author keeps its time, so saving it again changes nothing.
            notes.put(challengeId, stripped);
            noteStamps.put(challengeId, new NoteStamp(author, now));
        }
        // Saving the same text again is not news.
        if (!Objects.equals(previous, notes.get(challengeId))) {
            Kind kind = stripped.isEmpty() ? Kind.NOTE_CLEARED : Kind.NOTE_CHANGED;
            log(kind, challenges.get(challengeId), now, author);
        }
        changed();
        return Optional.of(new Note(challengeId, stripped));
    }

    public synchronized Optional<Pin> pin(long eventId) {
        return Optional.ofNullable(pins.get(eventId));
    }

    /** Pins a message whatever is there now. */
    public Optional<Pin> setPin(long eventId, String text, String author) {
        return setPin(eventId, new PinText(text, author));
    }

    /**
     * Pins a message on an event, replacing the one there was; a blank text removes it. Not in
     * the activity log, because every entry there is about a challenge.
     *
     * @param pin its author is a player name, or null when nobody is picked
     * @return the pinned message, or empty when there is none now or the event does not exist
     * @throws IllegalArgumentException when the author is not a player or the expected time is no time
     * @throws PinChangedException when another message is there than the sender expected
     */
    public synchronized Optional<Pin> setPin(long eventId, PinText pin) {
        if (event(eventId).isEmpty()) {
            return Optional.empty();
        }
        String author = pin.author();
        checkPlayer(author, players);
        String stripped = pin.text();
        Pin current = pins.get(eventId);
        if (pin.expected() != null) {
            Instant seen = pin.expectedTime();
            // Nothing is lost when the message is gone or says the same, such as after a double click.
            if (current != null && !current.text().equals(stripped) && !Objects.equals(current.updatedAt(), seen)) {
                throw new PinChangedException(current);
            }
        }
        if (stripped.isEmpty()) {
            pins.remove(eventId);
        } else if (current == null || !current.text().equals(stripped) || !Objects.equals(current.author(), author)) {
            // The same message by the same author keeps its time, so pinning it again changes nothing.
            pins.put(eventId, new Pin(stripped, author, clock.instant()));
        }
        changed();
        return pin(eventId);
    }

    public synchronized boolean hasChallenge(long challengeId) {
        return challenges.containsKey(challengeId);
    }

    /** @return challenge id to running timer, only for the challenges of this event */
    public synchronized Map<Long, Timer> timers(long eventId) {
        Map<Long, Timer> ofEvent = new LinkedHashMap<>();
        for (Challenge c : challenges(eventId)) {
            Timer timer = timers.get(c.id());
            if (timer != null) {
                ofEvent.put(c.id(), timer);
            }
        }
        return ofEvent;
    }

    /**
     * Starts the work timer. A running one is left as it is, so nobody takes over another's time.
     * Not in the activity log: a started timer is not news.
     *
     * @param player    a player name, or null when nobody is picked
     * @param startedAt kept when it is at most 8 hours ago and not in the future, else now
     * @return the running timer, or empty when the challenge does not exist
     * @throws IllegalArgumentException when the player is unknown or the challenge is solved
     */
    public synchronized Optional<Timer> startTimer(long challengeId, String player, Instant startedAt) {
        Challenge challenge = challenges.get(challengeId);
        if (challenge == null) {
            return Optional.empty();
        }
        // Refused like any name that is not on the team, but with a text that does not end in nothing.
        if (player != null && player.isBlank()) {
            throw new IllegalArgumentException("The player name is empty. Pick a player, or leave it out.");
        }
        checkPlayer(player, players);
        if (challenge.status() == Status.SOLVED) {
            throw new IllegalArgumentException("This challenge is already solved.");
        }
        Timer running = timers.get(challengeId);
        if (running != null) {
            return Optional.of(running);
        }
        Instant now = clock.instant();
        boolean usable = startedAt != null && !startedAt.isAfter(now)
                && !startedAt.isBefore(now.minus(MAX_TAKEN_OVER_TIMER));
        Timer started = new Timer(player, usable ? startedAt : now);
        timers.put(challengeId, started);
        changed();
        return Optional.of(started);
    }

    /** @return the stopped timer, or empty when none ran; adding the hours is up to the caller */
    public synchronized Optional<Timer> stopTimer(long challengeId) {
        Timer stopped = timers.remove(challengeId);
        if (stopped != null) {
            changed();
        }
        return Optional.ofNullable(stopped);
    }

    /**
     * Stops the timer and adds its time to the hours spent. One step, so a retry cannot add the
     * time twice and it cannot get lost in between.
     *
     * @param solve    also sets the challenge to solved, under the same rules as {@link #update}
     * @param maxHours a timer that ran longer is refused; null for no limit
     * @return the challenge and what was added (0 when no timer ran), or empty when it does not exist
     * @throws TimerTooLongException    when the timer ran longer than maxHours; it keeps running
     * @throws IllegalArgumentException when the result breaks a board rule or maxHours is not a number;
     *                                  the timer keeps running
     */
    public synchronized Optional<StoppedTimer> countTimer(long challengeId, boolean solve, Double maxHours) {
        Challenge current = challenges.get(challengeId);
        if (current == null) {
            return Optional.empty();
        }
        // Every comparison with NaN is false, so it would count as no limit at all.
        if (maxHours != null && maxHours.isNaN()) {
            throw new IllegalArgumentException(ApiErrors.fieldText("timer", "maxHours"));
        }
        Timer timer = timers.get(challengeId);
        if (timer == null && !solve) {
            return Optional.of(new StoppedTimer(current, 0));
        }
        if (timer != null && maxHours != null) {
            double ran = hours(elapsed(timer, clock.instant()));
            if (ran > maxHours) {
                throw new TimerTooLongException(ran);
            }
        }
        Challenge updated = save(current, new ChallengeUpdate(solve ? SOLVED : current.status(), current.assignee(),
                current.hoursSpent(), current.firstBlood()), true);
        changed();
        return Optional.of(new StoppedTimer(updated, twoDecimals(updated.hoursSpent() - current.hoursSpent())));
    }

    /** The hours with the time of the timer on top; a timer started by mistake adds nothing. */
    private static double withTime(double spent, Timer timer, Instant now) {
        Duration ran = elapsed(timer, now);
        return ran.compareTo(MIN_COUNTED_TIMER) < 0 ? spent : twoDecimals(spent + hours(ran));
    }

    /** Never negative: the clock of the server may have been set back. */
    private static Duration elapsed(Timer timer, Instant now) {
        return timer.startedAt().isAfter(now) ? Duration.ZERO : Duration.between(timer.startedAt(), now);
    }

    private static double hours(Duration time) {
        return (time.getSeconds() + time.getNano() / 1e9) / 3600;
    }

    /** The rounding that addHours of a {@link ChallengePatch} has too. */
    private static double twoDecimals(double hours) {
        return Math.round(hours * 100) / 100.0;
    }

    /** @return the entries of one event, newest first */
    public synchronized List<Activity> activity(long eventId) {
        return List.copyOf(activities.getOrDefault(eventId, new TreeSet<>(NEWEST_FIRST)));
    }

    /** @return everything the log still has about one challenge, newest first; empty when it does not exist */
    public synchronized Optional<List<Activity>> challengeActivity(long challengeId) {
        return Optional.ofNullable(challenges.get(challengeId))
                .map(c -> activity(c.eventId()).stream().filter(a -> a.challengeId() == challengeId).toList());
    }

    /**
     * Adds an event without challenges.
     *
     * @throws IllegalArgumentException when the end is not after the start or the event is too long
     */
    public synchronized CtfEvent addEvent(EventDetails details) {
        checkPeriod(details);
        checkIdsLeft(lastEventId, 1);
        CtfEvent added = new CtfEvent(++lastEventId, details.name(), details.start(), details.end());
        events.add(added);
        changed();
        return added;
    }

    /**
     * Changes the name and period; what happened on the board stays as it was.
     *
     * @return the changed event, or empty when the event does not exist
     * @throws IllegalArgumentException when the end is not after the start or the event is too long
     */
    public synchronized Optional<CtfEvent> editEvent(long eventId, EventDetails details) {
        for (int i = 0; i < events.size(); i++) {
            if (events.get(i).id() == eventId) {
                checkPeriod(details);
                CtfEvent changed = new CtfEvent(eventId, details.name(), details.start(), details.end());
                events.set(i, changed);
                changed();
                return Optional.of(changed);
            }
        }
        return Optional.empty();
    }

    /**
     * Changes only the given fields. Reading the stored event and saving the result is one step,
     * so two changes to different fields both survive.
     *
     * @return the changed event, or empty when the event does not exist
     * @throws IllegalArgumentException when the result breaks a rule for events
     */
    public synchronized Optional<CtfEvent> patchEvent(long eventId, EventPatch patch) {
        return event(eventId).flatMap(current -> {
            EventDetails details = patch.on(current);
            checkFields("eventDetails", details);
            return editEvent(eventId, details);
        });
    }

    /**
     * Removes an event with its challenges, their notes, its pinned message and its log.
     *
     * @return false when the event does not exist
     * @throws IllegalArgumentException when it is the only event left
     */
    public synchronized boolean deleteEvent(long eventId) {
        Optional<CtfEvent> found = event(eventId);
        if (found.isEmpty()) {
            return false;
        }
        // The page always needs one event to show.
        if (events.size() == 1) {
            throw new IllegalArgumentException("The last event cannot be deleted.");
        }
        for (Challenge c : challenges(eventId)) {
            challenges.remove(c.id());
            notes.remove(c.id());
            noteStamps.remove(c.id());
            timers.remove(c.id());
        }
        activities.remove(eventId);
        pins.remove(eventId);
        events.remove(found.get());
        changed();
        return true;
    }

    private static void checkPeriod(EventDetails details) {
        if (!details.end().isAfter(details.start())) {
            throw new IllegalArgumentException("The end must be after the start.");
        }
        if (Duration.between(details.start(), details.end()).compareTo(MAX_EVENT_LENGTH) > 0) {
            throw new IllegalArgumentException("An event can last at most 7 days.");
        }
    }

    /** @return the new open challenge, or empty when the event does not exist */
    public synchronized Optional<Challenge> add(long eventId, ChallengeDetails details) {
        if (event(eventId).isEmpty()) {
            return Optional.empty();
        }
        checkIdsLeft(lastId, 1);
        Challenge added = create(eventId, details);
        changed();
        return Optional.of(added);
    }

    /** One line of a bulk add. Reading it can fail, and the name is what the refusal calls it. */
    record BulkLine(String name, Supplier<ChallengeDetails> details) {
    }

    /**
     * Adds all lines or none of them, with one write of the state file.
     *
     * @return the new challenges, or empty when the event does not exist
     * @throws IllegalArgumentException naming the first line that cannot be added
     */
    synchronized Optional<List<Challenge>> addAll(long eventId, List<BulkLine> lines) {
        if (event(eventId).isEmpty()) {
            return Optional.empty();
        }
        // Only here: the single add allows two challenges with one name, a pasted list more likely holds a mistake.
        Set<String> names = challenges(eventId).stream()
                .map(c -> nameKey(c.name()))
                .collect(Collectors.toCollection(HashSet::new));
        List<ChallengeDetails> checked = new ArrayList<>();
        for (BulkLine line : lines) {
            String where = "Line " + (checked.size() + 1);
            ChallengeDetails details;
            try {
                details = line.details().get();
                checkFields("challengeDetails", details);
            } catch (IllegalArgumentException e) {
                String named = line.name().isEmpty() ? where : "%s (%s)".formatted(where, line.name());
                throw new IllegalArgumentException(named + ": " + e.getMessage());
            }
            if (!names.add(nameKey(details.name()))) {
                throw new IllegalArgumentException(
                        "%s: %s already exists in this event.".formatted(where, details.name().strip()));
            }
            checked.add(details);
        }
        checkIdsLeft(lastId, checked.size());
        List<Challenge> added = checked.stream().map(details -> create(eventId, details)).toList();
        changed();
        return Optional.of(added);
    }

    private static String nameKey(String name) {
        // An accented letter can be stored as one character or as two that look the same together.
        return Normalizer.normalize(name.strip(), Normalizer.Form.NFC).toLowerCase(Locale.ROOT);
    }

    /** Puts a new open challenge on the board and logs it; saving is up to the caller. */
    private Challenge create(long eventId, ChallengeDetails details) {
        long id = ++lastId;
        Challenge added = new Challenge(id, eventId, details.name(), details.category(), details.points(),
                Status.OPEN, null, details.estimateHours(), 0, null, false, details.link());
        challenges.put(id, added);
        log(Kind.ADDED, added, clock.instant());
        return added;
    }

    /** @return the edited challenge, or empty when the id does not exist */
    public synchronized Optional<Challenge> edit(long challengeId, ChallengeDetails details) {
        Challenge edited = challenges.computeIfPresent(challengeId, (id, current) -> current.withDetails(details));
        if (edited != null) {
            log(Kind.EDITED, edited, clock.instant());
            changed();
        }
        return Optional.ofNullable(edited);
    }

    /** @return false when the id does not exist */
    public synchronized boolean delete(long challengeId) {
        Challenge removed = challenges.remove(challengeId);
        if (removed == null) {
            return false;
        }
        notes.remove(challengeId);
        noteStamps.remove(challengeId);
        timers.remove(challengeId);
        log(Kind.DELETED, removed, clock.instant());
        changed();
        return true;
    }

    private boolean isPlayer(String name) {
        return players.stream().anyMatch(p -> p.name().equals(name));
    }

    /** @return the removed players whose name is still on a solve, a note or a pinned message */
    private List<String> formerPlayers() {
        return Stream.of(challenges.values().stream().map(Challenge::assignee),
                noteStamps.values().stream().map(NoteStamp::author), pins.values().stream().map(Pin::author))
                .flatMap(names -> names)
                .filter(name -> name != null && !isPlayer(name))
                .distinct().sorted().toList();
    }

    /** @param self the player who is being renamed, whose own name is not in the way; null for a new one */
    private void checkNameIsFree(String name, String self) {
        players.stream().map(Player::name)
                .filter(taken -> !taken.equals(self) && nameKey(taken).equals(nameKey(name)))
                .findFirst()
                .ifPresent(taken -> {
                    throw new IllegalArgumentException(taken + " is already a player.");
                });
    }

    /**
     * Adds a player. The name of a removed player is fine: that is somebody coming back, who gets
     * the solves that still carry the name.
     *
     * @throws IllegalArgumentException when the name is taken or the team is full
     */
    public synchronized Player addPlayer(String name, double availableHours) {
        checkNameIsFree(name, null);
        if (players.size() >= MAX_PLAYERS) {
            throw new IllegalArgumentException("The team can have at most %d players.".formatted(MAX_PLAYERS));
        }
        Player added = new Player(name, availableHours);
        players.add(added);
        changed();
        return added;
    }

    /**
     * Gives a player another name, everywhere the old one is a reference. The sentences in the
     * activity log stay as they were written; only the player and actor of an entry follow, because
     * the badges and the assistant go by those.
     *
     * @return the renamed player, or empty when nobody has this name
     * @throws IllegalArgumentException when the new name belongs to another player, now or in the history
     */
    public synchronized Optional<Player> renamePlayer(String from, String to) {
        if (!isPlayer(from)) {
            return Optional.empty();
        }
        checkNameIsFree(to, from);
        // Otherwise the renamed player would silently get the solves and badges of the removed one.
        Stream<String> logged = activities.values().stream().flatMap(Set::stream)
                .flatMap(a -> Stream.of(a.player(), a.actor()))
                .filter(name -> name != null && !isPlayer(name));
        if (Stream.concat(formerPlayers().stream(), logged).anyMatch(gone -> nameKey(gone).equals(nameKey(to)))) {
            throw new IllegalArgumentException(
                    to + " is a removed player who is still in the history. Pick another name.");
        }
        players.replaceAll(p -> p.name().equals(from) ? new Player(to, p.availableHours()) : p);
        challenges.replaceAll((id, c) -> from.equals(c.assignee())
                ? new Challenge(id, c.eventId(), c.name(), c.category(), c.points(), c.status(), to,
                        c.estimateHours(), c.hoursSpent(), c.solvedAt(), c.firstBlood(), c.link(), c.flag())
                : c);
        timers.replaceAll((id, t) -> from.equals(t.player()) ? new Timer(to, t.startedAt()) : t);
        noteStamps.replaceAll((id, s) -> from.equals(s.author()) ? new NoteStamp(to, s.updatedAt()) : s);
        pins.replaceAll((id, p) -> from.equals(p.author()) ? new Pin(p.text(), to, p.updatedAt()) : p);
        activities.replaceAll((id, log) -> log.stream()
                .map(a -> new Activity(a.id(), a.eventId(), a.time(), a.kind(), a.challengeId(), a.challengeName(),
                        from.equals(a.player()) ? to : a.player(), a.text(),
                        from.equals(a.actor()) ? to : a.actor()))
                .collect(Collectors.toCollection(() -> new TreeSet<>(NEWEST_FIRST))));
        changed();
        return players.stream().filter(p -> p.name().equals(to)).findFirst();
    }

    /**
     * Removes a player from the team. Unfinished challenges become unassigned, and the timers of
     * this player stop with their time added to the hours, also on a challenge of somebody else.
     * Solves, notes and the log keep the name: they are history, and the board does not allow a
     * solve by nobody.
     *
     * @return what changed, or empty when nobody has this name
     * @throws IllegalArgumentException when it is the only player left
     */
    public synchronized Optional<PlayerRemoval> removePlayer(String name) {
        if (!isPlayer(name)) {
            return Optional.empty();
        }
        // A state without players is refused when it is loaded, so the hub could not start again with it.
        if (players.stream().allMatch(p -> p.name().equals(name))) {
            throw new IllegalArgumentException("The last player cannot be removed. Add or rename a player instead.");
        }
        int running = timers.size();
        Instant now = clock.instant();
        timers.forEach((id, timer) -> {
            if (name.equals(timer.player())) {
                Challenge c = challenges.get(id);
                // Capped instead of refused: an old forgotten timer must not block removing a player.
                double spent = Math.min(withTime(c.hoursSpent(), timer, now), MAX_HOURS_SPENT);
                challenges.put(id, c.apply(
                        new ChallengeUpdate(c.status(), c.assignee(), spent, c.firstBlood()), now));
            }
        });
        timers.values().removeIf(t -> name.equals(t.player()));
        List<Challenge> unfinished = challenges.values().stream()
                .filter(c -> name.equals(c.assignee()) && c.status() != Status.SOLVED).toList();
        for (Challenge c : unfinished) {
            // The board does not allow work in progress by nobody, so that goes back to open.
            Status status = c.status() == IN_PROGRESS ? OPEN : c.status();
            Challenge freed = c.apply(new ChallengeUpdate(status, null, c.hoursSpent(), false), now);
            challenges.put(c.id(), freed);
            logChanges(c, freed, now);
        }
        // Last, so somebody who removes themselves is still known as the one who did it.
        players.removeIf(p -> p.name().equals(name));
        changed();
        return Optional.of(new PlayerRemoval(unfinished.size(), running - timers.size()));
    }

    /** @return the changed player, or empty when nobody has this name */
    public synchronized Optional<Player> setAvailableHours(String name, double availableHours) {
        for (int i = 0; i < players.size(); i++) {
            if (players.get(i).name().equals(name)) {
                Player changed = new Player(name, availableHours);
                players.set(i, changed);
                changed();
                return Optional.of(changed);
            }
        }
        return Optional.empty();
    }

    /**
     * Applies an update to one challenge. Solving ends the work, so the time of a running timer
     * goes on top of the hours: whoever solves it may not have seen the timer yet.
     *
     * @return the updated challenge, or empty when the id does not exist
     * @throws IllegalArgumentException when the update breaks a board rule
     */
    public synchronized Optional<Challenge> update(long challengeId, ChallengeUpdate update) {
        Challenge current = challenges.get(challengeId);
        if (current == null) {
            return Optional.empty();
        }
        Challenge updated = save(current, update, update.status() == Status.SOLVED);
        changed();
        return Optional.of(updated);
    }

    /**
     * Puts the update on the board and logs it; writing the state file is up to the caller.
     *
     * @param endsTimer whether a running timer stops here, with its time added to the hours of the update
     */
    private Challenge save(Challenge current, ChallengeUpdate asked, boolean endsTimer) {
        long challengeId = current.id();
        Instant now = clock.instant();
        Timer timer = endsTimer ? timers.get(challengeId) : null;
        ChallengeUpdate update = asked;
        if (timer != null) {
            update = new ChallengeUpdate(asked.status(), asked.assignee(),
                    withTime(asked.hoursSpent(), timer, now), asked.firstBlood());
        }
        // A solve keeps the name of a removed player, so its hours can still be corrected.
        boolean keepsSolver = current.status() == Status.SOLVED && update.status() == Status.SOLVED
                && Objects.equals(current.assignee(), update.assignee());
        checkUpdate(update, keepsSolver ? List.of(new Player(update.assignee(), 0)) : players);
        Challenge updated = current.apply(update, now);
        challenges.put(challengeId, updated);
        // In the same step, because the file must never hold both the added time and the timer.
        if (endsTimer) {
            timers.remove(challengeId);
        }
        logChanges(current, updated, now);
        return updated;
    }

    /**
     * Changes only the given fields. Reading the stored challenge and saving the result is one
     * step, so two changes to different fields both survive.
     *
     * @return the updated challenge, or empty when the id does not exist
     * @throws IllegalArgumentException when the result breaks a board rule or a limit of the details
     * @throws FlagChangedException when another flag is there than the sender expected
     */
    public synchronized Optional<Challenge> patch(long challengeId, ChallengePatch patch) {
        Challenge current = challenges.get(challengeId);
        if (current == null) {
            return Optional.empty();
        }
        if (patch.setsExpectedFlag()) {
            checkExpectedFlag(current, patch);
        }
        ChallengeDetails details = patch.detailsOn(current);
        if (patch.changesDetails()) {
            // Before the board part is saved, so a refusal of either part changes nothing.
            checkFields("challengeDetails", details);
        }
        // Details first, so the entries of the board part name the challenge as it is after the whole patch.
        Challenge updated = current.withDetails(details);
        if (patch.changesBoard()) {
            ChallengeUpdate update = patch.on(current);
            // Puts it on the board only when the update is allowed.
            updated = save(updated, update, update.status() == Status.SOLVED);
        } else {
            challenges.put(challengeId, updated);
        }
        if (patch.changesDetails()) {
            log(Kind.EDITED, updated, clock.instant());
        }
        if (patch.setsFlag()) {
            updated = keepFlag(updated, patch.flag());
        }
        // One write: two would put a half applied patch in the backup.
        changed();
        return Optional.of(updated);
    }

    /** Before anything is applied, so a refused flag takes the rest of the patch with it. */
    private static void checkExpectedFlag(Challenge current, ChallengePatch patch) {
        // Through withFlag, so both are trimmed like a stored flag and a blank one is none.
        String next = current.withFlag(patch.flag()).flag();
        String seen = current.withFlag(patch.expectedFlag()).flag();
        // Saving the flag that is already there loses nothing, whatever the sender saw.
        if (!Objects.equals(current.flag(), next) && !Objects.equals(current.flag(), seen)) {
            throw new FlagChangedException(current.flag());
        }
    }

    /** Puts the flag on the challenge and logs a change of it, never the flag itself. */
    private Challenge keepFlag(Challenge current, String flag) {
        Challenge updated = current.withFlag(flag);
        // The same flag again is not news.
        if (!Objects.equals(current.flag(), updated.flag())) {
            challenges.put(updated.id(), updated);
            Kind kind = updated.flag() == null ? Kind.FLAG_REMOVED : Kind.FLAG_SAVED;
            log(kind, updated, clock.instant(), actor());
        }
        return updated;
    }

    /** Works out what an update meant for the team; a change of only the hours is not news. */
    private void logChanges(Challenge before, Challenge after, Instant now) {
        Status from = before.status();
        Status to = after.status();
        if (from != to) {
            if (from == Status.STUCK && (to == IN_PROGRESS || to == Status.SOLVED)) {
                log(Kind.UNSTUCK, after, now);
            }
            if (to == OPEN || (from == Status.SOLVED && to == IN_PROGRESS)) {
                log(Kind.REOPENED, after, now);
            } else if (from == OPEN && to == IN_PROGRESS) {
                log(Kind.STARTED, after, now);
            } else if (to == Status.STUCK) {
                log(Kind.STUCK, after, now);
            } else if (to == Status.SOLVED) {
                log(Kind.SOLVED, after, now);
            }
        } else if (!Objects.equals(after.assignee(), before.assignee())) {
            // Only without a status change, or one request would give two entries.
            log(after.assignee() == null ? Kind.UNASSIGNED : Kind.ASSIGNED, after, now);
        }
        if (after.firstBlood() && !before.firstBlood()) {
            log(Kind.FIRST_BLOOD, after, now);
        }
    }

    private void log(Kind kind, Challenge c, Instant time) {
        log(kind, c, time, null);
    }

    /** @param author who wrote the note or changed the flag, only used by those kinds; null when unknown */
    private void log(Kind kind, Challenge c, Instant time, String author) {
        // A deleted challenge has no assignee any more.
        String player = kind == Kind.DELETED ? null : c.assignee();
        if (lastActivityId >= MAX_ID) {
            renumberLog();
        }
        TreeSet<Activity> ofEvent = activities.computeIfAbsent(c.eventId(), id -> new TreeSet<>(NEWEST_FIRST));
        ofEvent.add(new Activity(++lastActivityId, c.eventId(), time, kind, c.id(), c.name(), player,
                sentence(kind, c, player, author), actor()));
        if (ofEvent.size() > ACTIVITY_LIMIT) {
            ofEvent.pollLast();
        }
    }

    /** @return who sent the request that is being handled, or null when that is not a player of the team */
    private String actor() {
        String sent = ActorHeader.read();
        return sent == null ? null
                : players.stream().map(Player::name).filter(name -> nameKey(name).equals(nameKey(sent)))
                        .findFirst().orElse(null);
    }

    /** Log ids only put entries in order, so when a loaded file used them up they start again at 1. */
    private void renumberLog() {
        lastActivityId = 0;
        activities.replaceAll((eventId, log) -> {
            TreeSet<Activity> renumbered = new TreeSet<>(NEWEST_FIRST);
            for (Activity a : log.descendingSet()) {
                renumbered.add(new Activity(++lastActivityId, a.eventId(), a.time(), a.kind(), a.challengeId(),
                        a.challengeName(), a.player(), a.text(), a.actor()));
            }
            return renumbered;
        });
    }

    private static String sentence(Kind kind, Challenge c, String player, String author) {
        String name = c.name();
        String byAuthor = author == null ? "" : " by " + author;
        return switch (kind) {
            case ADDED -> "%s was added (%d points)".formatted(name, c.points());
            case EDITED -> name + " was edited";
            case DELETED -> name + " was deleted";
            case ASSIGNED -> player + " picked up " + name;
            case STARTED -> player + " started " + name;
            // A stuck challenge may have nobody on it.
            case STUCK -> player == null ? name + " is stuck" : player + " is stuck on " + name;
            case UNSTUCK -> player + " got " + name + " moving again";
            case SOLVED -> "%s solved %s (+%d points)".formatted(player, name, c.points());
            case FIRST_BLOOD -> "First blood on " + name + " by " + player;
            case REOPENED -> name + " was reopened";
            case UNASSIGNED -> name + " is no longer assigned";
            case NOTE_CHANGED -> "Note on " + name + " changed" + byAuthor;
            case NOTE_CLEARED -> "Note on " + name + " cleared" + byAuthor;
            case FLAG_SAVED -> author == null ? "The flag for " + name + " was saved"
                    : author + " saved the flag for " + name;
            case FLAG_REMOVED -> author == null ? "The flag was removed from " + name
                    : author + " removed the flag from " + name;
        };
    }
}
