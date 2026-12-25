package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Random;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.activity.ActorHeader;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengePatch;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;
import tools.jackson.databind.json.JsonMapper;

/** Whatever the hub did, it must be able to start again with the state it saved. */
class StateRestartTest {

    private static final Instant NOW = Instant.parse("2027-01-16T12:30:00Z");
    private static final JsonMapper JSON = new JsonMapper();
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
    private static final long MAX_ID = 1_000_000_000;
    private static final CtfEvent EVENT = new CtfEvent(5, "Loaded CTF", NOW, NOW.plusSeconds(3600));
    private static final ChallengeDetails DETAILS = new ChallengeDetails("New one", Category.WEB, 100, 1);
    private static final String NO_IDS = "Nothing more can be added: the loaded file has an id too close to 1000000000.";

    private final EventStore store = new EventStore(CLOCK);

    private static void loadsAgain(EventStore store, String after) {
        HubState saved = store.exportState();
        EventStore restarted = new EventStore(CLOCK);
        // Through JSON, like the real file.
        restarted.importState(JSON.readValue(JSON.writeValueAsBytes(saved), HubState.class));
        assertThat(restarted.exportState()).as(after).isEqualTo(saved);
    }

    private static Challenge challenge(long id, Status status, String assignee) {
        return new Challenge(id, 5, "Loaded one", Category.WEB, 100, status, assignee, 1, 0, null, false);
    }

    private static HubState file(CtfEvent event, List<Challenge> challenges, List<Activity> log,
            Map<Long, Timer> timers) {
        return new HubState(1, List.of(event), List.of(new Player("Robin", 5)), challenges, Map.of(), log, null, null,
                timers, null);
    }

    private static void refused(Runnable change, String reason) {
        assertThatIllegalArgumentException().isThrownBy(change::run).withMessage(reason);
    }

    @AfterEach
    void noRequest() {
        RequestContextHolder.resetRequestAttributes();
    }

    /** From here on, this thread handles a request with this header. */
    private static void actAs(String header) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader(ActorHeader.NAME, header);
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
    }

    @Test
    void anyMixOfChangesLoadsAgain() {
        String[] patches = { "{\"assignee\":\"%s\"}", "{\"assignee\":null}", "{\"status\":\"%2$s\"}",
                "{\"status\":\"%2$s\",\"assignee\":\"%1$s\",\"firstBlood\":true}", "{\"addHours\":400.005}",
                "{\"addHours\":1e-300}", "{\"hoursSpent\":-0.0}", "{\"hoursSpent\":999.999999}" };
        String[] names = { "Maya", "maya", "Noor", "NOOR", "Jax", "Sheldon", "Robin", "José" };
        for (int seed = 0; seed < 200; seed++) {
            Random random = new Random(seed);
            EventStore hub = new EventStore(CLOCK);
            StringBuilder done = new StringBuilder("seed " + seed);
            for (int step = 0; step < 40; step++) {
                int kind = random.nextInt(16);
                String name = names[random.nextInt(names.length)];
                String other = names[random.nextInt(names.length)];
                long id = 1 + random.nextInt(18);
                Status status = Status.values()[random.nextInt(4)];
                String patch = patches[random.nextInt(patches.length)].formatted(name, status);
                actAs(random.nextBoolean() ? name : "%zz");
                done.append("; ").append(kind).append(' ').append(name).append(' ').append(other).append(' ')
                        .append(id).append(' ').append(status).append(' ').append(patch);
                try {
                    switch (kind) {
                        case 0 -> hub.addPlayer(name, 3);
                        case 1 -> hub.renamePlayer(name, other);
                        case 2 -> hub.removePlayer(name);
                        case 3 -> hub.startTimer(id, name, null);
                        case 4, 5 -> hub.update(id, new ChallengeUpdate(status, name, 1, true));
                        case 6 -> hub.setNote(id, "note", name);
                        case 7 -> hub.setPin(1 + id % 2, "pin", name);
                        case 8, 9, 10 -> hub.patch(id, ChallengePatch.from(JSON.readTree(patch)));
                        case 11 -> hub.stopTimer(id);
                        case 12 -> hub.add(1 + id % 3, DETAILS);
                        case 13 -> hub.addEvent(new EventDetails("Extra", NOW, NOW.plusSeconds(60)));
                        case 14 -> hub.deleteEvent(1 + id % 4);
                        default -> hub.delete(id);
                    }
                } catch (IllegalArgumentException e) {
                    // A refused change is fine; the state must load all the same.
                }
                loadsAgain(hub, done.toString());
            }
        }
    }

    @Test
    void negativeZeroHoursAreZero() {
        store.patch(5, ChallengePatch.from(JSON.readTree("{\"hoursSpent\":-0.0}")));

        loadsAgain(store, "hours of -0.0");
        assertThat(store.challenges(EventStore.LIVE_EVENT_ID)).filteredOn(c -> c.id() == 5)
                .extracting(Challenge::hoursSpent).containsExactly(0.0);
    }

    @Test
    void theHighestIdsThatLoadNeverLeadToAFileThatDoesNot() {
        CtfEvent last = new CtfEvent(MAX_ID, "Last", NOW, NOW.plusSeconds(60));
        store.importState(file(last, List.of(), List.of(), null));
        refused(() -> store.addEvent(new EventDetails("Next", NOW, NOW.plusSeconds(60))), NO_IDS);

        store.importState(file(EVENT, List.of(challenge(MAX_ID - 1, Status.OPEN, null)), List.of(), null));
        HubState before = store.exportState();
        var line = new EventStore.BulkLine("New one", () -> DETAILS);
        var line2 = new EventStore.BulkLine("New two", () -> new ChallengeDetails("New two", Category.WEB, 100, 1));
        refused(() -> store.addAll(5, List.of(line, line2)), NO_IDS);
        assertThat(store.exportState()).isEqualTo(before);
        assertThat(store.add(5, DETAILS).orElseThrow().id()).isEqualTo(MAX_ID);
        refused(() -> store.add(5, DETAILS), NO_IDS);
        loadsAgain(store, "the last id");
    }

    @Test
    void aLogWithTheHighestIdGoesOnInTheSameOrder() {
        Activity older = new Activity(MAX_ID - 1, 5, NOW, Activity.Kind.ADDED, 1, "Loaded one", null, "older");
        Activity newer = new Activity(MAX_ID, 5, NOW, Activity.Kind.EDITED, 1, "Loaded one", null, "newer");
        store.importState(file(EVENT, List.of(challenge(1, Status.OPEN, null)), List.of(older, newer), null));

        store.setNote(1, "text");

        assertThat(store.activity(5)).extracting(Activity::text)
                .containsExactly("Note on Loaded one changed", "newer", "older");
        loadsAgain(store, "a full log");
    }

    @Test
    void aLoadedTimerFromTheFutureStartsNow() {
        store.importState(file(EVENT, List.of(challenge(1, Status.OPEN, null), challenge(2, Status.OPEN, null)),
                List.of(), Map.of(1L, new Timer("Robin", NOW.plusSeconds(1)), 2L, new Timer("Robin", NOW.minusSeconds(90000)))));

        // The old one stays as it is: a restart must not shorten a running timer.
        assertThat(store.timers(5)).containsOnly(Map.entry(1L, new Timer("Robin", NOW)),
                Map.entry(2L, new Timer("Robin", NOW.minusSeconds(90000))));
    }

    @Test
    void aLoadedSolveNeedsItsTime() {
        refused(() -> store.importState(file(EVENT, List.of(challenge(1, Status.SOLVED, "Robin")), List.of(), null)),
                "Challenge Loaded one: The solve misses its time.");
    }
}
