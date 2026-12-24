package nl.sheldongopi.ctfhub.attention;

import static nl.sheldongopi.ctfhub.attention.AttentionItem.Kind.*;
import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.capacity.Capacity;
import nl.sheldongopi.ctfhub.capacity.Capacity.Line;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.event.CtfEvent;
import nl.sheldongopi.ctfhub.event.Timer;

class AttentionServiceTest {

    private static final Instant START = Instant.parse("2027-01-16T09:00:00Z");
    private static final Instant NOW = START.plus(Duration.ofHours(10));
    private static final Instant END = START.plus(Duration.ofHours(24));
    private static final CtfEvent EVENT = new CtfEvent(1, "Nebula Nights CTF", START, END);
    private static final Capacity NOBODY = new Capacity(List.of(), line("Team", 0, 0, 0));

    private long nextId = 1;

    private Challenge challenge(String name, Status status, String assignee, int points, double estimate) {
        return new Challenge(nextId++, 1, name, Challenge.Category.MISC, points, status, assignee, estimate, 0, null,
                false);
    }

    private static Line line(String name, double available, double spent, double planned) {
        return new Line(name, available, spent, planned, available - spent, planned > available - spent);
    }

    private static Activity entry(long challengeId, Duration ago) {
        return new Activity(1, 1, NOW.minus(ago), Activity.Kind.STUCK, challengeId, "c", null, "text");
    }

    private static List<AttentionItem> at(Instant now, List<Challenge> challenges, List<Activity> activities,
            Capacity capacity) {
        return AttentionService.calculate(EVENT, challenges, activities, capacity, Map.of(), now);
    }

    @Test
    void aChallengeStuckForMoreThanTwoHoursIsListed() {
        Challenge stuck = challenge("Padding Oracle", STUCK, "Noor", 350, 4);

        var items = at(NOW, List.of(stuck), List.of(entry(stuck.id(), Duration.ofMinutes(200))), NOBODY);

        assertThat(items).containsExactly(
                new AttentionItem(STUCK_LONG, "Padding Oracle", "Padding Oracle has been stuck for 3 h (Noor)."));
    }

    @Test
    void aFreshlyStuckChallengeIsNotListedUpToAndIncludingTwoHours() {
        Challenge stuck = challenge("Padding Oracle", STUCK, "Noor", 350, 4);

        assertThat(at(NOW, List.of(stuck), List.of(entry(stuck.id(), Duration.ofHours(2))), NOBODY)).isEmpty();
    }

    @Test
    void onlyTheNewestEntryOfAChallengeCounts() {
        Challenge stuck = challenge("Padding Oracle", STUCK, "Noor", 350, 4);
        var newestFirst = List.of(entry(stuck.id(), Duration.ofMinutes(5)), entry(stuck.id(), Duration.ofHours(8)));

        assertThat(at(NOW, List.of(stuck), newestFirst, NOBODY)).isEmpty();
    }

    @Test
    void aStuckChallengeWithoutALogEntryCountsAsStuckLong() {
        var items = at(NOW, List.of(challenge("Heap", STUCK, null, 400, 6)),
                List.of(entry(99, Duration.ZERO)), NOBODY);

        assertThat(items).extracting(AttentionItem::text).containsExactly("Heap has been stuck for a while.");
    }

    @Test
    void onlyOverloadedPlayersAreListed() {
        var capacity = new Capacity(
                List.of(line("Jax", 6, 5.5, 2), line("Maya", 8, 2, 6)), line("Team", 14, 7.5, 8));

        assertThat(at(NOW, List.of(), List.of(), capacity))
                .containsExactly(new AttentionItem(OVERLOADED, "Jax", "Jax is 1.5 h over capacity."));
    }

    @Test
    void atMostThreeOpenChallengesWithTheMostPointsPerHourAreListed() {
        var items = at(NOW, List.of(
                challenge("Slow", OPEN, null, 100, 4),
                challenge("Good", OPEN, null, 300, 4),
                challenge("Best", OPEN, null, 500, 4),
                challenge("Fine", OPEN, null, 200, 4),
                challenge("Taken", IN_PROGRESS, "Jax", 900, 1)), List.of(), NOBODY);

        assertThat(items).extracting(AttentionItem::kind).containsOnly(UNASSIGNED_VALUE);
        assertThat(items).extracting(AttentionItem::subject).containsExactly("Best", "Good", "Fine");
        assertThat(items.getFirst().text()).isEqualTo("Best is open: 500 points for an estimated 4 h.");
    }

    @Test
    void anEventEndingWithinTwoHoursNamesTheWorkStillInProgress() {
        var challenges = List.of(challenge("A", IN_PROGRESS, "Jax", 100, 1),
                challenge("B", IN_PROGRESS, "Maya", 100, 1));

        assertThat(at(END.minus(Duration.ofHours(2)), challenges, List.of(), NOBODY)).containsExactly(
                new AttentionItem(ENDING_SOON, "Nebula Nights CTF",
                        "Nebula Nights CTF ends within 2 h with 2 challenges still in progress."));
        assertThat(at(END.minus(Duration.ofMinutes(121)), challenges, List.of(), NOBODY)).isEmpty();
    }

    @Test
    void anEventEndingSoonWithNothingInProgressIsNotListed() {
        assertThat(at(END.minusSeconds(60), List.of(challenge("A", SOLVED, "Jax", 100, 1)), List.of(), NOBODY))
                .isEmpty();
    }

    @Test
    void theKindsComeInAFixedOrder() {
        var challenges = List.of(
                challenge("Busy", IN_PROGRESS, "Jax", 100, 1),
                challenge("Free", OPEN, null, 100, 1),
                challenge("Stuck", STUCK, "Jax", 100, 1));
        var capacity = new Capacity(List.of(line("Jax", 1, 0, 2)), line("Team", 1, 0, 2));

        assertThat(at(END.minusSeconds(60), challenges, List.of(), capacity)).extracting(AttentionItem::kind)
                .containsExactly(STUCK_LONG, OVERLOADED, UNASSIGNED_VALUE, ENDING_SOON);
    }

    @Test
    void aTimerRunningForMoreThanFourHoursIsListedBetweenTheWarningsAndTheOpenChallenges() {
        Challenge long_ = challenge("Hidden in Plain Sight", IN_PROGRESS, "Maya", 100, 1);
        Challenge nobody = challenge("Log Jam", IN_PROGRESS, null, 100, 1);
        Challenge fresh = challenge("Baby RSA", IN_PROGRESS, "Jax", 100, 1);
        Challenge open = challenge("Free", OPEN, null, 100, 1);
        var capacity = new Capacity(List.of(line("Jax", 1, 0, 2)), line("Team", 1, 0, 2));
        var timers = Map.of(
                long_.id(), new Timer("Maya", NOW.minus(Duration.ofMinutes(330))),
                nobody.id(), new Timer(null, NOW.minus(Duration.ofMinutes(241))),
                fresh.id(), new Timer("Jax", NOW.minus(Duration.ofHours(4))));

        var items = AttentionService.calculate(EVENT, List.of(long_, nobody, fresh, open), List.of(), capacity,
                timers, NOW);

        assertThat(items).extracting(AttentionItem::kind)
                .containsExactly(OVERLOADED, LONG_TIMER, LONG_TIMER, UNASSIGNED_VALUE);
        assertThat(items).extracting(AttentionItem::text).contains(
                "Maya's timer on Hidden in Plain Sight has been running for 5 h. Still working, or forgotten?",
                "Somebody's timer on Log Jam has been running for 4 h. Still working, or forgotten?");
    }

    @Test
    void anEventThatHasNotStartedOrHasEndedNeedsNoAttention() {
        var challenges = List.of(challenge("Free", OPEN, null, 100, 1), challenge("Stuck", STUCK, "Jax", 100, 1));
        var capacity = new Capacity(List.of(line("Jax", 1, 0, 2)), line("Team", 1, 0, 2));

        assertThat(at(START.minusSeconds(1), challenges, List.of(), capacity)).isEmpty();
        assertThat(at(END, challenges, List.of(), capacity)).isEmpty();
    }
}
