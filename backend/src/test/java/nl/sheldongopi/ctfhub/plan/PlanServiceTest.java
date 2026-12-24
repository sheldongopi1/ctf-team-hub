package nl.sheldongopi.ctfhub.plan;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Category.*;
import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.capacity.Capacity;
import nl.sheldongopi.ctfhub.capacity.Capacity.Line;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.event.CtfEvent;

class PlanServiceTest {

    private static final Instant START = Instant.parse("2027-01-16T09:00:00Z");
    private static final Instant NOW = START.plus(Duration.ofHours(10));
    private static final Instant END = START.plus(Duration.ofHours(24));
    private static final CtfEvent EVENT = new CtfEvent(1, "Nebula Nights CTF", START, END);

    private long nextId = 1;

    private Challenge open(String name, int points, double estimate) {
        return challenge(name, MISC, OPEN, null, points, estimate);
    }

    private Challenge challenge(String name, Challenge.Category category, Challenge.Status status, String assignee,
            int points, double estimate) {
        return new Challenge(nextId++, 1, name, category, points, status, assignee, estimate, 0, null, false);
    }

    private static Line line(String name, double remaining) {
        return new Line(name, remaining, 0, 0, remaining, false);
    }

    private static Plan plan(Instant now, List<Challenge> challenges, Line... players) {
        return PlanService.calculate(EVENT, challenges,
                new Capacity(List.of(players), line("Team", 0)), now);
    }

    @Test
    void theMostPointsPerHourGoFirstThenMorePointsThenTheLowerId() {
        var challenges = List.of(open("Slow", 100, 2), open("Small", 100, 1), open("Big", 200, 2),
                open("Small too", 100, 1), open("Best", 300, 1));

        assertThat(plan(NOW, challenges, line("Maya", 20)).suggestions())
                .extracting(Plan.Suggestion::challenge)
                .containsExactly("Best", "Big", "Small", "Small too", "Slow");
    }

    @Test
    void earlierSuggestionsUseUpTheHoursOfAPlayer() {
        var result = plan(NOW, List.of(open("First", 500, 4), open("Second", 300, 3), open("Third", 100, 3)),
                line("Maya", 6), line("Jax", 5));

        assertThat(result.suggestions()).containsExactly(
                new Plan.Suggestion(1, "First", "Maya", 500, 4, "Maya has the most time free (6 h)."),
                new Plan.Suggestion(2, "Second", "Jax", 300, 3, "Jax has the most time free (5 h)."));
        assertThat(result.leftOver()).containsExactly(
                new Plan.LeftOver(3, "Third", "Needs 3 h; nobody has that much free."));
    }

    @Test
    void aReasonSaysWhenTheHoursAreWhatEarlierSuggestionsLeft() {
        var result = plan(NOW, List.of(open("First", 500, 4), open("Second", 100, 1.5)), line("Maya", 6));

        assertThat(result.suggestions()).extracting(Plan.Suggestion::reason).containsExactly(
                "Maya has the most time free (6 h).",
                "Maya has the most time free (2 h after the suggestions above).");
    }

    @Test
    void someoneWhoSolvedTheSameCategoryComesBeforeSomeoneWithMoreTime() {
        var challenges = List.of(
                challenge("Caesar", CRYPTO, SOLVED, "Noor", 100, 1),
                // Only a solve makes a specialist, not work in progress.
                challenge("Busy", CRYPTO, IN_PROGRESS, "Maya", 100, 1),
                challenge("Lattice", CRYPTO, OPEN, null, 400, 4));

        assertThat(plan(NOW, challenges, line("Maya", 10), line("Noor", 6)).suggestions())
                .extracting(Plan.Suggestion::reason)
                .containsExactly("Noor has 6 h free and solved a crypto challenge before.");
    }

    @Test
    void aSpecialistWithoutEnoughTimeIsSkipped() {
        var challenges = List.of(
                challenge("Caesar", CRYPTO, SOLVED, "Noor", 100, 1),
                challenge("Lattice", CRYPTO, OPEN, null, 400, 4));

        assertThat(plan(NOW, challenges, line("Maya", 4), line("Noor", 3.5)).suggestions())
                .extracting(Plan.Suggestion::player)
                .containsExactly("Maya");
    }

    @Test
    void amongEqualsTheMostTimeAndThenTheNameDecides() {
        var one = List.of(open("A", 100, 1));

        assertThat(plan(NOW, one, line("Noor", 5), line("Jax", 5)).suggestions())
                .extracting(Plan.Suggestion::player).containsExactly("Jax");
        assertThat(plan(NOW, one, line("Jax", 5), line("Noor", 6)).suggestions())
                .extracting(Plan.Suggestion::player).containsExactly("Noor");
    }

    @Test
    void aChallengeNobodyHasTimeForIsLeftOver() {
        var result = plan(NOW, List.of(open("Huge", 900, 6)), line("Maya", 5.5), line("Jax", -1));

        assertThat(result.suggestions()).isEmpty();
        assertThat(result.leftOver()).containsExactly(
                new Plan.LeftOver(1, "Huge", "Needs 6 h; nobody has that much free."));
    }

    @Test
    void exactlyEnoughTimeCountsDespiteRounding() {
        var result = plan(NOW, List.of(open("A", 100, 0.1), open("B", 100, 0.2)), line("Maya", 0.3));

        assertThat(result.suggestions()).hasSize(2);
    }

    @Test
    void anEventThatIsNotRunningHasNoPlan() {
        var challenges = List.of(open("Free", 100, 1), open("Huge", 100, 50));
        var empty = new Plan(List.of(), List.of());

        assertThat(plan(START.minusSeconds(1), challenges, line("Maya", 5))).isEqualTo(empty);
        assertThat(plan(END, challenges, line("Maya", 5))).isEqualTo(empty);
    }

    @Test
    void onlyOpenChallengesWithoutAssigneeArePlanned() {
        var challenges = Stream.of(IN_PROGRESS, STUCK, SOLVED)
                .map(status -> challenge(status.name(), MISC, status, "Maya", 100, 1))
                .toList();

        assertThat(plan(NOW, challenges, line("Maya", 5))).isEqualTo(new Plan(List.of(), List.of()));
    }

    @Test
    void workThatIsAlreadyTheirsIsNotPlannedTwice() {
        // Maya has 6 h left, but 4 h of it is already taken by her own unsolved challenges.
        Line maya = new Line("Maya", 10, 4, 4, 6, false);

        var result = plan(NOW, List.of(open("Big", 500, 3), open("Small", 100, 2)), maya, line("Jax", 2.5));

        assertThat(result.suggestions()).extracting(Plan.Suggestion::player).containsExactly("Jax");
        assertThat(result.suggestions().getFirst().challenge()).isEqualTo("Small");
        assertThat(result.leftOver()).extracting(Plan.LeftOver::challenge).containsExactly("Big");
    }
}
