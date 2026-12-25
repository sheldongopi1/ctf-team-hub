package nl.sheldongopi.ctfhub.assistant;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.stream.IntStream;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;
import nl.sheldongopi.ctfhub.event.EventDetails;
import nl.sheldongopi.ctfhub.event.HubState;

/** "today" and "yesterday" in questions about solves, and the flag that says a list was cut. */
class SolvedDayAndCutTest {

    private static final ZoneId AMSTERDAM = ZoneId.of("Europe/Amsterdam");

    private final TestHub hub = new TestHub();
    private final long event = hub.store
            .addEvent(new EventDetails("Night CTF", TestHub.NOW.minus(Duration.ofHours(30)),
                    TestHub.NOW.plus(Duration.ofHours(10))))
            .id();

    private long add(String name, Category category) {
        return hub.store.add(event, new ChallengeDetails(name, category, 100, 1)).orElseThrow().id();
    }

    private void solve(String name, String player) {
        hub.store.update(add(name, Category.WEB), new ChallengeUpdate(Status.SOLVED, player, 1, false));
    }

    /** The store stamps a solve with its own clock, so the time is set afterwards. */
    private void solvedAt(String name, String player, String time) {
        solve(name, player);
        HubState state = hub.store.exportState();
        var challenges = state.challenges().stream()
                .map(c -> !c.name().equals(name) ? c
                        : new Challenge(c.id(), c.eventId(), c.name(), c.category(), c.points(), c.status(),
                                c.assignee(), c.estimateHours(), c.hoursSpent(), Instant.parse(time), c.firstBlood(),
                                c.link()))
                .toList();
        hub.store.importState(new HubState(state.version(), state.events(), state.players(), challenges, state.notes(),
                state.activities(), state.noteDetails(), state.pins(), state.timers(), state.formerPlayers()));
    }

    private String ask(String question, String asker, ZoneId zone) {
        return hub.ruleBased.ask(event, question, asker, zone).text();
    }

    private String ask(String question) {
        return ask(question, null, null);
    }

    @Test
    void theDayEndsAtMidnightOfTheReader() {
        // The clock says 16 January. Midnight in Amsterdam is 23:00 UTC.
        solvedAt("Before", "Maya", "2027-01-15T22:59:00Z");
        solvedAt("After", "Maya", "2027-01-15T23:01:00Z");

        assertThat(ask("What was solved today?", null, AMSTERDAM))
                .startsWith("1 challenge was solved today:\n- After (").doesNotContain("Before");
        assertThat(ask("What did we solve yesterday?", null, AMSTERDAM))
                .startsWith("1 challenge was solved yesterday:\n- Before (").doesNotContain("After");
        assertThat(ask("What was solved today?")).isEqualTo("Nothing was solved today.");
        assertThat(ask("Yesterday, what did we solve?", null, ZoneOffset.UTC))
                .startsWith("2 challenges were solved yesterday:");
    }

    @Test
    void onePlayersDay() {
        solvedAt("Old One", "Maya", "2027-01-15T10:00:00Z");
        solve("New One", "Maya");

        assertThat(ask("What did Maya solve today?"))
                .isEqualTo("Maya solved 1 challenge today for 100 points:\n- New One (WEB, 100 points)");
        assertThat(ask("What did I solve yesterday?", "Maya", null)).contains("Old One").doesNotContain("New One");
        assertThat(ask("What did I solve yesterday?")).isEqualTo(RuleBasedAssistant.SAY_WHO_YOU_ARE);
        assertThat(ask("What did Noor solve today?")).isEqualTo("Noor solved nothing today.");
        assertThat(ask("Which crypto challenges were solved today?")).isEqualTo("Nothing was solved today.");
        // Without a day word every solve still counts.
        assertThat(ask("What did Maya solve?")).startsWith("Maya solved 2 challenges for 200 points:");
    }

    @Test
    void aDayWordInAChallengeNameDoesNotCount() {
        solvedAt("Not Today", "Maya", "2027-01-15T10:00:00Z");

        assertThat(ask("Is Not Today solved?")).startsWith("Not Today (WEB, 100 points) is solved");
    }

    @Test
    void theDayFollowsTheClock() {
        solve("Late One", "Maya");
        var tomorrow = new RuleBasedAssistant(hub.api, Clock.fixed(Instant.parse("2027-01-17T00:01:00Z"), ZoneOffset.UTC));

        assertThat(tomorrow.ask(event, "What was solved today?").text()).isEqualTo("Nothing was solved today.");
        assertThat(tomorrow.ask(event, "What was solved yesterday?").text()).contains("Late One");
    }

    @Test
    void theAnswerSaysWhetherAListWasCut() {
        IntStream.rangeClosed(1, 10).forEach(n -> add("Web " + n, Category.WEB));
        assertThat(hub.ruleBased.ask(event, "What is open?").cut()).isFalse();

        add("Web 11", Category.WEB);
        assertThat(hub.ruleBased.ask(event, "What is open?").cut()).isTrue();
        assertThat(hub.ruleBased.ask(event, "What is open? Show all").cut()).isFalse();
    }

    @Test
    void aCutDayListIsFlagged() {
        IntStream.rangeClosed(1, 11).forEach(n -> solve("Web " + n, "Maya"));

        for (String question : new String[] { "What was solved today?", "What did Maya solve today?" }) {
            assertThat(hub.ruleBased.ask(event, question).cut()).as(question).isTrue();
            assertThat(hub.ruleBased.ask(event, question + " show all").cut()).as(question).isFalse();
        }
    }
}
