package nl.sheldongopi.ctfhub.event;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.ChallengePatch;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;
import tools.jackson.databind.json.JsonMapper;

/** That no worked time gets lost with a removed player, and that only a change writes the file. */
class HoursAndSavesTest {

    private static final Instant NOW = Instant.parse("2027-01-16T12:00:00Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
    /** In progress, by Sheldon, 2 hours. */
    private static final long BABY_RSA = 5;
    /** In progress, by Noor, half an hour. */
    private static final long LOG_JAM = 7;
    /** Open, by nobody. */
    private static final long STACK = 10;

    @TempDir
    Path folder;

    private Path file() {
        return folder.resolve("hub-state.json");
    }

    private Path backup() {
        return folder.resolve("hub-state.json.bak");
    }

    private static Challenge challenge(EventStore store, long id) {
        return store.exportState().challenges().stream().filter(c -> c.id() == id).findFirst().orElseThrow();
    }

    private static ChallengePatch patch(String json) {
        return ChallengePatch.from(new JsonMapper().readTree(json));
    }

    private static void start(EventStore store, long id, String player, int minutesAgo) {
        store.startTimer(id, player, NOW.minus(Duration.ofMinutes(minutesAgo)));
    }

    @Test
    void removingAPlayerCountsTheirTimersInOneWrite() throws IOException {
        EventStore store = new EventStore(CLOCK, file().toString());
        start(store, LOG_JAM, "Noor", 30);
        // On a challenge of somebody else, and on one of nobody.
        start(store, BABY_RSA, "Noor", 60);
        start(store, STACK, "Noor", 15);
        // Somebody else's timer on a challenge of Noor keeps running.
        start(store, 8, "Maya", 30);
        String before = Files.readString(file());

        assertThat(store.removePlayer("Noor")).contains(new PlayerRemoval(3, 3));

        assertThat(challenge(store, LOG_JAM)).extracting(Challenge::status, Challenge::hoursSpent)
                .containsExactly(OPEN, 1.0);
        assertThat(challenge(store, BABY_RSA)).extracting(Challenge::assignee, Challenge::hoursSpent)
                .containsExactly("Sheldon", 3.0);
        assertThat(challenge(store, STACK).hoursSpent()).isEqualTo(0.25);
        assertThat(challenge(store, 8).hoursSpent()).isEqualTo(5);
        assertThat(store.timers(EventStore.LIVE_EVENT_ID)).containsOnlyKeys(8L);
        assertThat(backup()).hasContent(before);
    }

    @Test
    void aTimerThatWouldPassTheLimitDoesNotBlockARemoval() {
        EventStore store = new EventStore(CLOCK);
        store.patch(LOG_JAM, patch("{\"hoursSpent\":999.9}"));
        start(store, LOG_JAM, "Noor", 30);

        assertThat(store.removePlayer("Noor")).isPresent();

        assertThat(challenge(store, LOG_JAM).hoursSpent()).isEqualTo(1000);
        assertThat(store.timers(EventStore.LIVE_EVENT_ID)).isEmpty();
    }

    @Test
    void aDeletedChallengeOrEventTakesItsTimersAlong() {
        EventStore store = new EventStore(CLOCK, file().toString());
        start(store, STACK, "Maya", 30);
        // A challenge of the past event that is not solved.
        start(store, 16, "Maya", 30);

        store.delete(STACK);
        store.deleteEvent(EventStore.PAST_EVENT_ID);

        assertThat(store.exportState().timers()).isEmpty();
        assertThat(new EventStore(CLOCK, file().toString()).exportState().timers()).isEmpty();
    }

    @Test
    void aCallThatChangesNothingWritesNothing() throws IOException {
        MovingClock clock = new MovingClock();
        EventStore store = new EventStore(clock, file().toString());
        store.setPin(1, "Meet at 14:00", "Jax");
        store.setNote(STACK, "seen", "Maya");
        String saved = Files.readString(file());
        String previous = Files.readString(backup());
        StateStatus status = store.stateStatus();
        HubState before = store.exportState();

        repeatEverything(store);

        assertThat(store.exportState()).isEqualTo(before);
        assertThat(file()).hasContent(saved);
        assertThat(backup()).hasContent(previous);
        assertThat(store.stateStatus()).isEqualTo(status);

        // The same holds for what was loaded from the file.
        EventStore restarted = new EventStore(clock, file().toString());
        repeatEverything(restarted);
        assertThat(backup()).hasContent(previous);
        assertThat(restarted.stateStatus().lastSaved()).isNull();
    }

    @Test
    void aRemovedFileComesBackAtACallThatChangesNothing() throws IOException {
        EventStore store = new EventStore(CLOCK, file().toString());
        store.setAvailableHours("Maya", 7);
        store.setAvailableHours("Maya", 6);
        String previous = Files.readString(backup());
        Files.delete(file());

        store.setAvailableHours("Maya", 6);

        assertThat(new EventStore(CLOCK, file().toString()).exportState()).isEqualTo(store.exportState());
        // There was no file to copy, so the backup still holds the version before the last change.
        assertThat(backup()).hasContent(previous);
        assertThat(store.stateStatus().lastError()).isNull();
    }

    @Test
    void aRemovedFileComesBackWhenTheCurrentStateIsImportedAgain() throws IOException {
        new EventStore(CLOCK, file().toString()).setAvailableHours("Maya", 7);
        // Loaded, not written, by this one.
        EventStore store = new EventStore(CLOCK, file().toString());
        Files.delete(file());

        store.importState(store.exportState());

        assertThat(new EventStore(CLOCK, file().toString()).exportState()).isEqualTo(store.exportState());
    }

    /** Every call that can reach a save, with the values that are there already. */
    private static void repeatEverything(EventStore store) {
        Challenge c = challenge(store, BABY_RSA);
        CtfEvent event = store.event(1).orElseThrow();
        EventDetails period = new EventDetails(event.name(), event.start(), event.end());
        store.update(BABY_RSA, new ChallengeUpdate(c.status(), c.assignee(), c.hoursSpent(), c.firstBlood()));
        // Not the details: saving those logs "was edited", so that does change the state.
        store.patch(BABY_RSA, patch("{\"status\":\"IN_PROGRESS\",\"assignee\":\"Sheldon\",\"hoursSpent\":2}"));
        store.setNote(STACK, " seen ", "Maya");
        store.setNote(BABY_RSA, "", null);
        store.setPin(1, "Meet at 14:00", "Jax");
        store.setPin(2, "", null);
        store.editEvent(1, period);
        store.patchEvent(1, EventPatch.from(new JsonMapper().createObjectNode().put("name", event.name())));
        store.setAvailableHours("Maya", 8);
        store.renamePlayer("Maya", "Maya");
        store.stopTimer(BABY_RSA);
        store.countTimer(BABY_RSA, false, null);
        store.importState(store.exportState());
    }

    @Test
    void aPatchOfBoardAndDetailsIsOneWrite() throws IOException {
        EventStore store = new EventStore(CLOCK, file().toString());
        store.setAvailableHours("Maya", 7);
        String before = Files.readString(file());

        store.patch(BABY_RSA, patch("{\"status\":\"STUCK\",\"points\":250}"));

        // Two writes would leave a half applied patch here, and the version before it would be gone.
        assertThat(backup()).hasContent(before);
        assertThat(new EventStore(CLOCK, file().toString()).exportState()).isEqualTo(store.exportState());
    }

    @Test
    void afterAFailedSaveANoOpTriesAgain() throws IOException {
        EventStore store = new EventStore(CLOCK, file().toString());
        store.setAvailableHours("Maya", 7);
        // A folder with something in it where the backup belongs: that move fails on every system.
        Path inTheWay = Files.writeString(Files.createDirectory(backup()).resolve("x"), "");
        store.setAvailableHours("Maya", 6);

        store.setAvailableHours("Maya", 6);
        assertThat(store.stateStatus().lastError()).isNotNull();

        Files.delete(inTheWay);
        Files.delete(backup());
        store.setAvailableHours("Maya", 6);

        assertThat(store.stateStatus().lastError()).isNull();
        assertThat(new EventStore(CLOCK, file().toString()).players()).contains(new Player("Maya", 6));
    }

    /** A second later at every look, so a time that is set again cannot go unnoticed. */
    private static final class MovingClock extends Clock {

        private Instant now = NOW;

        @Override
        public Instant instant() {
            now = now.plusSeconds(1);
            return now;
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }
    }
}
