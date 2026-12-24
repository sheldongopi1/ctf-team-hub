package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatNoException;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.activity.Activity;

/** The limits that only a loaded state file can run into. */
class StateLimitsTest {

    private static final Instant NOW = Instant.parse("2027-03-01T12:00:00Z");

    private final EventStore store = new EventStore(Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    void aPlayerNameHasAtMost40Characters() {
        accepted(withPlayers(List.of(new Player("p".repeat(40), 1))));
        refused(withPlayers(List.of(new Player("p".repeat(41), 1))),
                "Player " + "p".repeat(41) + ": A player name has at most 40 characters.");
    }

    @Test
    void atMost100Players() {
        accepted(withPlayers(team(100)));
        refused(withPlayers(team(101)), "The file can hold at most 100 players.");
    }

    @Test
    void theTextsInTheLogAreLimited() {
        String wrong = "Log entry 7: The log entry is too long.";

        accepted(withLog(entry(7, 1, "c".repeat(80), "p".repeat(40), "t".repeat(300))));
        refused(withLog(entry(7, 1, "c".repeat(81), null, "t")), wrong);
        refused(withLog(entry(7, 1, "c", "p".repeat(41), "t")), wrong);
        refused(withLog(entry(7, 1, "c", null, "t".repeat(301))), wrong);
    }

    @Test
    void idsStayBelowABillion() {
        String wrong = "The file contains an id above 1000000000.";

        accepted(withLog(entry(1_000_000_000, 1_000_000_000, "c", null, "t")));
        refused(withLog(entry(1_000_000_001, 1, "c", null, "t")), wrong);
        refused(withLog(entry(1, Long.MAX_VALUE, "c", null, "t")), wrong);
        refused(new HubState(1, List.of(new CtfEvent(Long.MAX_VALUE, "E", NOW, NOW.plusSeconds(60))),
                team(1), List.of(), Map.of(), List.of()), wrong);
    }

    private static Activity entry(long id, long challengeId, String challengeName, String player, String text) {
        return new Activity(id, 1, NOW, Activity.Kind.ADDED, challengeId, challengeName, player, text);
    }

    private static List<Player> team(int size) {
        return IntStream.rangeClosed(1, size).mapToObj(i -> new Player("P" + i, 1)).toList();
    }

    /** The demo hub with another team; its own team is named on the board, so that is left out. */
    private HubState withPlayers(List<Player> players) {
        HubState demo = store.exportState();
        return new HubState(1, demo.events(), players, List.of(), Map.of(), List.of());
    }

    private HubState withLog(Activity entry) {
        return new HubState(1, store.events(), store.players(), List.of(), Map.of(), List.of(entry));
    }

    private void accepted(HubState state) {
        assertThatNoException().isThrownBy(() -> store.importState(state));
    }

    private void refused(HubState state, String message) {
        assertThatIllegalArgumentException().isThrownBy(() -> store.importState(state)).withMessage(message);
    }
}
