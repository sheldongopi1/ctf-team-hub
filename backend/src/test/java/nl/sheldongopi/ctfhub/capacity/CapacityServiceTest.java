package nl.sheldongopi.ctfhub.capacity;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.capacity.Capacity.Line;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.event.Player;

class CapacityServiceTest {

    private static final List<Player> PLAYERS = List.of(new Player("Sheldon", 10), new Player("Jax", 6));

    private long nextId = 1;

    private Challenge challenge(Status status, String assignee, double estimate, double spent) {
        Instant solvedAt = status == SOLVED ? Instant.parse("2027-01-16T12:00:00Z") : null;
        return new Challenge(nextId++, 1, "c", Challenge.Category.MISC, 100, status, assignee, estimate, spent,
                solvedAt, false);
    }

    @Test
    void aPlayerWithoutChallengesHasAllHoursLeft() {
        var capacity = CapacityService.calculate(PLAYERS, List.of());

        assertThat(capacity.players()).containsExactly(
                new Line("Sheldon", 10, 0, 0, 10, false),
                new Line("Jax", 6, 0, 0, 6, false));
    }

    @Test
    void spentCountsEveryChallengeButPlannedOnlyUnsolvedWorkLeft() {
        var capacity = CapacityService.calculate(PLAYERS, List.of(
                challenge(SOLVED, "Sheldon", 1, 1.5),
                challenge(IN_PROGRESS, "Sheldon", 3, 2),
                challenge(STUCK, "Sheldon", 4, 0.5)));

        // spent 1.5 + 2 + 0.5, planned (3 - 2) + (4 - 0.5)
        assertThat(capacity.players().getFirst()).isEqualTo(new Line("Sheldon", 10, 4, 4.5, 6, false));
    }

    @Test
    void aChallengeOverItsEstimatePlansNoNegativeHours() {
        var capacity = CapacityService.calculate(PLAYERS, List.of(challenge(STUCK, "Sheldon", 4, 5)));

        assertThat(capacity.players().getFirst().plannedHours()).isZero();
    }

    @Test
    void workThatFitsExactlyIsNotOverloadedByARoundingError() {
        // 0.1 + 0.2 is a little more than 0.3 as a double.
        var capacity = CapacityService.calculate(List.of(new Player("Jax", 0.3)), List.of(
                challenge(STUCK, "Jax", 0.1, 0),
                challenge(STUCK, "Jax", 0.2, 0)));

        assertThat(capacity.players().getFirst().plannedHours()).isGreaterThan(0.3);
        assertThat(capacity.players().getFirst().overloaded()).isFalse();
        assertThat(capacity.team().overloaded()).isFalse();
    }

    @Test
    void aPlayerIsOverloadedWhenPlannedWorkDoesNotFitInTheHoursLeft() {
        var capacity = CapacityService.calculate(PLAYERS, List.of(
                challenge(SOLVED, "Jax", 3, 2.5),
                challenge(STUCK, "Jax", 6, 3)));

        // 6 available, 5.5 spent, so 0.5 left for 3 hours of planned work
        assertThat(capacity.players().get(1)).isEqualTo(new Line("Jax", 6, 5.5, 3, 0.5, true));
    }

    @Test
    void workThatExactlyFitsIsNotOverloaded() {
        var capacity = CapacityService.calculate(PLAYERS, List.of(challenge(IN_PROGRESS, "Jax", 6, 0)));

        assertThat(capacity.players().get(1).overloaded()).isFalse();
    }

    @Test
    void theTeamLineIsTheSumAndIgnoresUnassignedChallenges() {
        var capacity = CapacityService.calculate(PLAYERS, List.of(
                challenge(IN_PROGRESS, "Sheldon", 3, 2),
                challenge(STUCK, "Jax", 6, 3),
                challenge(OPEN, null, 5, 0)));

        assertThat(capacity.team()).isEqualTo(new Line("Team", 16, 5, 4, 11, false));
    }
}
