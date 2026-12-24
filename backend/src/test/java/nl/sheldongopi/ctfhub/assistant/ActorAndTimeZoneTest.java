package nl.sheldongopi.ctfhub.assistant;

import static nl.sheldongopi.ctfhub.event.EventStore.LIVE_EVENT_ID;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.ZoneId;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.activity.Activity.Kind;
import nl.sheldongopi.ctfhub.event.HubState;

/** Answers from a log that knows who made a change, told in the reader's time zone. */
class ActorAndTimeZoneTest {

    private static final ZoneId AMSTERDAM = ZoneId.of("Europe/Amsterdam");

    private final TestHub hub = new TestHub();

    /** Baby RSA is Sheldon's. The hub's clock says Saturday 16 January, 12:30 UTC. */
    @BeforeEach
    void loadLog() {
        HubState demo = hub.store.exportState();
        hub.store.importState(new HubState(demo.version(), demo.events(), demo.players(), demo.challenges(),
                demo.notes(), List.of(
                        entry(1, "2027-01-15T23:30:00Z", Kind.STARTED, "Sheldon", "Sheldon started Baby RSA", null),
                        entry(2, "2027-01-16T09:00:00Z", Kind.STUCK, "Sheldon", "Sheldon is stuck on Baby RSA", "Jax"),
                        entry(3, "2027-01-16T10:00:00Z", Kind.NOTE_CHANGED, "Sheldon",
                                "Note on Baby RSA changed by Maya", "Maya"),
                        entry(4, "2027-01-16T11:30:00Z", Kind.UNSTUCK, "Sheldon",
                                "Sheldon got Baby RSA moving again", "Sheldon")),
                demo.noteDetails(), demo.pins(), demo.timers(), demo.formerPlayers()));
    }

    private static Activity entry(long id, String time, Kind kind, String player, String text, String actor) {
        return new Activity(id, LIVE_EVENT_ID, Instant.parse(time), kind, 5, "Baby RSA", player, text, actor);
    }

    private String ask(String question, String asker, ZoneId zone) {
        return hub.ruleBased.ask(LIVE_EVENT_ID, question, asker, zone).text();
    }

    @Test
    void whatSomebodyDidGoesByWhoMadeTheChange() {
        assertThat(ask("What did Jax do?", null, null))
                .isEqualTo("Jax, newest first (UTC):\nSat 09:00 Sheldon is stuck on Baby RSA (by Jax)");
        // The oldest entry has no actor, so there the player counts.
        assertThat(ask("What did I do?", "Sheldon", null)).isEqualTo("""
                Sheldon, newest first (UTC):
                Sat 11:30 Sheldon got Baby RSA moving again
                Fri 23:30 Sheldon started Baby RSA""");
    }

    @Test
    void whatSomebodyMissedStartsAtTheirOwnLastChange() {
        assertThat(ask("What did I miss?", "Jax", null)).isEqualTo("""
                Since your last entry on Sat 09:00, newest first (UTC):
                Sat 11:30 Sheldon got Baby RSA moving again
                Sat 10:00 Note on Baby RSA changed by Maya""");
        assertThat(ask("What did I miss?", "Sheldon", AMSTERDAM)).isEqualTo(
                "Nothing is logged by others since your last entry on Sat 12:30 (Europe/Amsterdam).");
    }

    @Test
    void theStoryOfAChallengeNamesSomebodyElseOnlyOnce() {
        assertThat(ask("What happened on Baby RSA?", null, AMSTERDAM)).isEqualTo("""
                Baby RSA, oldest first (Europe/Amsterdam):
                Sat 00:30 Sheldon started Baby RSA
                Sat 10:00 Sheldon is stuck on Baby RSA (by Jax)
                Sat 11:00 Note on Baby RSA changed by Maya
                Sat 12:30 Sheldon got Baby RSA moving again""");
    }

    @Test
    void todayIsTheDayOfTheReader() {
        // The first entry is on Friday in UTC and on Saturday in Amsterdam.
        assertThat(ask("What happened today?", null, null)).startsWith("Today, newest first (UTC):")
                .doesNotContain("started");
        assertThat(ask("What happened today?", null, AMSTERDAM)).contains("Sat 00:30 Sheldon started Baby RSA");
        // In Auckland it is already Sunday, since 11:00 UTC.
        assertThat(ask("What happened today?", null, ZoneId.of("Pacific/Auckland"))).isEqualTo("""
                Today, newest first (Pacific/Auckland):
                Sun 00:30 Sheldon got Baby RSA moving again""");
    }

    @Test
    void theEndpointFallsBackToUtcForAnythingThatIsNotAZone() {
        AssistantController controller = new AssistantController(hub.ruleBased, hub.store);
        for (String zone : new String[] { null, "", "  ", "Mars/Olympus", "../etc", "x".repeat(5000) }) {
            assertThat(answer(controller, zone)).as("zone %s", zone).startsWith("Today, newest first (UTC):");
        }
        assertThat(answer(controller, "Europe/Amsterdam")).startsWith("Today, newest first (Europe/Amsterdam):");
    }

    private static String answer(AssistantController controller, String zone) {
        return controller.ask(LIVE_EVENT_ID,
                new AssistantController.Question("What happened today?", null, zone)).text();
    }
}
