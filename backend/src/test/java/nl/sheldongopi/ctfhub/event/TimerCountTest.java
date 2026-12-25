package nl.sheldongopi.ctfhub.event;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.ChallengePatch;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;
import tools.jackson.databind.json.JsonMapper;

/** Stopping a timer adds its time exactly once, whoever stops it and however often. */
class TimerCountTest {

    private static final Instant NOW = Instant.parse("2027-01-16T12:00:00Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
    /** In progress, by Sheldon, 2 hours. */
    private static final long BABY_RSA = 5;
    /** Open, by nobody. */
    private static final long STACK = 10;
    private static final String TOO_MANY = "Hours spent must be a number from 0 to 1000.";

    @TempDir
    private Path folder;

    private final EventStore store = new EventStore(CLOCK);
    private final int seeded = store.activity(EventStore.LIVE_EVENT_ID).size();

    private void running(long id, Duration time) {
        store.startTimer(id, "Maya", NOW.minus(time));
    }

    /** A timer older than the API accepts, or one from the future: only a loaded file has those. */
    private void loadTimer(long id, Instant start) {
        HubState s = store.exportState();
        Map<Long, Timer> timers = new HashMap<>(s.timers());
        timers.put(id, new Timer("Maya", start));
        store.importState(new HubState(s.version(), s.events(), s.players(), s.challenges(), s.notes(),
                s.activities(), s.noteDetails(), s.pins(), timers, s.formerPlayers()));
    }

    private StoppedTimer count(long id, boolean solve, Double maxHours) {
        return store.countTimer(id, solve, maxHours).orElseThrow();
    }

    private Challenge stored(long id) {
        return store.challenges(EventStore.LIVE_EVENT_ID).stream().filter(c -> c.id() == id).findFirst().orElseThrow();
    }

    private Challenge patch(long id, String json) {
        return store.patch(id, ChallengePatch.from(new JsonMapper().readTree(json))).orElseThrow();
    }

    private List<Activity.Kind> logged() {
        List<Activity> all = store.activity(EventStore.LIVE_EVENT_ID);
        return all.subList(0, all.size() - seeded).stream().map(Activity::kind).toList();
    }

    private void refused(Runnable stop, String reason) {
        HubState before = store.exportState();
        assertThatIllegalArgumentException().isThrownBy(stop::run).withMessage(reason);
        assertThat(store.exportState()).isEqualTo(before);
        assertThat(before.timers()).isNotEmpty();
    }

    @Test
    void aSecondStopAddsNothing() {
        running(BABY_RSA, Duration.ofMinutes(30));

        assertThat(count(BABY_RSA, false, null)).isEqualTo(new StoppedTimer(stored(BABY_RSA), 0.5));
        assertThat(stored(BABY_RSA).hoursSpent()).isEqualTo(2.5);
        assertThat(store.timers(EventStore.LIVE_EVENT_ID)).isEmpty();

        assertThat(count(BABY_RSA, false, null)).isEqualTo(new StoppedTimer(stored(BABY_RSA), 0));
        assertThat(stored(BABY_RSA).hoursSpent()).isEqualTo(2.5);
        // Only hours is not news.
        assertThat(logged()).isEmpty();
    }

    @ParameterizedTest
    @CsvSource({ "0, 0", "35, 0", "36, 0.01", "725, 0.2", "28800, 8" })
    void theTimeIsRoundedToTwoDecimalsAndAFewSecondsDoNotCount(long seconds, double added) {
        running(STACK, Duration.ofSeconds(seconds));

        StoppedTimer stopped = count(STACK, false, null);

        assertThat(stopped.added()).isEqualTo(added);
        assertThat(stopped.challenge().hoursSpent()).isEqualTo(added);
        assertThat(stopped.challenge().status()).isEqualTo(OPEN);
        assertThat(store.timers(EventStore.LIVE_EVENT_ID)).isEmpty();
    }

    @Test
    void aClockThatWasSetBackNeverTakesHoursAway() {
        Clock[] clock = { CLOCK };
        EventStore moved = new EventStore(new Clock() {
            @Override
            public Instant instant() {
                return clock[0].instant();
            }

            @Override
            public ZoneOffset getZone() {
                return ZoneOffset.UTC;
            }

            @Override
            public Clock withZone(java.time.ZoneId zone) {
                return this;
            }
        });
        moved.startTimer(BABY_RSA, null, null);
        clock[0] = Clock.offset(CLOCK, Duration.ofHours(-1));

        StoppedTimer stopped = moved.countTimer(BABY_RSA, false, 8.0).orElseThrow();

        assertThat(stopped.added()).isZero();
        assertThat(stopped.challenge().hoursSpent()).isEqualTo(2);
    }

    @Test
    void aTimerOverMaxHoursKeepsRunning() {
        running(BABY_RSA, Duration.ofHours(8));
        HubState before = store.exportState();

        assertThatExceptionOfType(TimerTooLongException.class).isThrownBy(() -> count(BABY_RSA, true, 7.99))
                .satisfies(e -> assertThat(e.elapsedHours()).isEqualTo(8));
        assertThat(store.exportState()).isEqualTo(before);

        assertThat(count(BABY_RSA, false, 8.0).added()).isEqualTo(8);
    }

    @Test
    void aStopCanSolveInTheSameStep() {
        running(BABY_RSA, Duration.ofMinutes(30));

        StoppedTimer stopped = count(BABY_RSA, true, 8.0);

        assertThat(stopped.added()).isEqualTo(0.5);
        assertThat(stopped.challenge()).isEqualTo(stored(BABY_RSA))
                .extracting(Challenge::status, Challenge::assignee, Challenge::hoursSpent, Challenge::solvedAt)
                .containsExactly(SOLVED, "Sheldon", 2.5, NOW);
        assertThat(store.timers(EventStore.LIVE_EVENT_ID)).isEmpty();
        assertThat(logged()).containsExactly(Activity.Kind.SOLVED);

        // A retry after a lost answer changes nothing and is no second entry.
        assertThat(count(BABY_RSA, true, 8.0)).isEqualTo(new StoppedTimer(stopped.challenge(), 0));
        assertThat(logged()).hasSize(1);
    }

    @Test
    void aStopThatSolvesWorksWithoutATimer() {
        assertThat(count(BABY_RSA, true, 8.0).challenge().status()).isEqualTo(SOLVED);
        assertThat(stored(BABY_RSA).hoursSpent()).isEqualTo(2);
    }

    @Test
    void aRefusedStopLeavesTheTimerRunning() {
        running(STACK, Duration.ofMinutes(30));
        refused(() -> count(STACK, true, null), "Pick an assignee before setting this status");

        patch(BABY_RSA, "{\"hoursSpent\":999.9}");
        running(BABY_RSA, Duration.ofMinutes(30));
        refused(() -> count(BABY_RSA, false, null), TOO_MANY);
        refused(() -> count(BABY_RSA, true, null), TOO_MANY);
        refused(() -> patch(BABY_RSA, "{\"status\":\"SOLVED\"}"), TOO_MANY);
    }

    @Test
    void anUnknownChallengeIsEmpty() {
        assertThat(store.countTimer(999, true, null)).isEmpty();
    }

    @Test
    void aSolveBySomebodyWhoDidNotSeeTheTimerCountsIt() {
        running(BABY_RSA, Duration.ofMinutes(30));
        assertThat(patch(BABY_RSA, "{\"status\":\"SOLVED\"}").hoursSpent()).isEqualTo(2.5);

        running(STACK, Duration.ofMinutes(30));
        store.update(STACK, new ChallengeUpdate(SOLVED, "Maya", 1, false));
        assertThat(stored(STACK).hoursSpent()).isEqualTo(1.5);

        assertThat(store.timers(EventStore.LIVE_EVENT_ID)).isEmpty();
    }

    @Test
    void anotherChangeLeavesTheTimerAlone() {
        running(BABY_RSA, Duration.ofMinutes(30));

        assertThat(patch(BABY_RSA, "{\"status\":\"STUCK\"}").hoursSpent()).isEqualTo(2);
        assertThat(store.timers(EventStore.LIVE_EVENT_ID)).containsKey(BABY_RSA);
    }

    @Test
    void anAncientLoadedTimerIsRefusedAndNotAnError() {
        loadTimer(BABY_RSA, Instant.MIN);

        refused(() -> count(BABY_RSA, false, null), TOO_MANY);
    }

    @Test
    void aCountedStopSurvivesARestart() {
        String file = folder.resolve("hub-state.json").toString();
        EventStore first = new EventStore(CLOCK, file);
        first.startTimer(BABY_RSA, "Maya", NOW.minus(Duration.ofMinutes(30)));
        first.startTimer(6, "Maya", NOW.minus(Duration.ofMinutes(30)));
        first.countTimer(BABY_RSA, false, null);
        first.countTimer(6, true, null);

        EventStore second = new EventStore(CLOCK, file);

        assertThat(second.stateStatus().lastError()).isNull();
        assertThat(second.exportState()).isEqualTo(first.exportState());
        assertThat(second.countTimer(BABY_RSA, false, null).orElseThrow().added()).isZero();
    }
}
