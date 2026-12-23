package nl.sheldongopi.ctfhub.event;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;

class EventStoreTest {

    private static final Instant NOW = Instant.parse("2027-01-16T12:30:00Z");

    private final EventStore store = new EventStore(Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    void theDemoEventIsRunningNow() {
        var live = store.event(EventStore.LIVE_EVENT_ID).orElseThrow();

        assertThat(live.start()).isBefore(NOW);
        assertThat(live.end()).isAfter(NOW);
    }

    @Test
    void demoDataFollowsTheBoardRules() {
        for (var event : store.events()) {
            var challenges = store.challenges(event.id());

            assertThat(challenges).isNotEmpty();
            assertThat(challenges).allSatisfy(c -> assertThat(c.eventId()).isEqualTo(event.id()));
            assertThat(challenges).filteredOn(c -> c.status() == OPEN)
                    .allSatisfy(c -> assertThat(c.assignee()).isNull());
            assertThat(challenges).filteredOn(c -> c.status() == SOLVED)
                    .allSatisfy(c -> assertThat(c.solvedAt()).isBetween(event.start(), event.end()));
            assertThat(challenges).filteredOn(c -> c.status() != SOLVED)
                    .allSatisfy(c -> assertThat(c.solvedAt()).isNull());
        }
    }

    @Test
    void anUpdateIsStoredAndStampedWithTheClock() {
        Challenge open = store.challenges(EventStore.LIVE_EVENT_ID).stream()
                .filter(c -> c.status() == OPEN).findFirst().orElseThrow();

        store.update(open.id(), new ChallengeUpdate(SOLVED, "Maya", 1.5, false));

        Challenge stored = store.challenges(EventStore.LIVE_EVENT_ID).stream()
                .filter(c -> c.id() == open.id()).findFirst().orElseThrow();
        assertThat(stored.status()).isEqualTo(SOLVED);
        assertThat(stored.assignee()).isEqualTo("Maya");
        assertThat(stored.solvedAt()).isEqualTo(NOW);
    }

    @Test
    void anUnknownPlayerIsRejected() {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> store.update(1, new ChallengeUpdate(IN_PROGRESS, "Mallory", 0, false)))
                .withMessageContaining("Mallory");
    }

    @Test
    void anUnknownChallengeGivesEmpty() {
        assertThat(store.update(999, new ChallengeUpdate(OPEN, null, 0, false))).isEmpty();
    }
}
