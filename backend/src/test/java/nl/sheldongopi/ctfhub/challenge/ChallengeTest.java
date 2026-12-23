package nl.sheldongopi.ctfhub.challenge;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import java.time.Instant;

import org.junit.jupiter.api.Test;

class ChallengeTest {

    private static final Instant NOW = Instant.parse("2027-01-16T12:00:00Z");
    private static final Instant LATER = NOW.plusSeconds(3600);

    private final Challenge open = new Challenge(1, 1, "Baby RSA", Challenge.Category.CRYPTO, 200, OPEN, null, 3, 0,
            null, false);

    @Test
    void solvingStampsTheSolveTime() {
        var solved = open.apply(new ChallengeUpdate(SOLVED, "Sheldon", 2, true), NOW);

        assertThat(solved.status()).isEqualTo(SOLVED);
        assertThat(solved.solvedAt()).isEqualTo(NOW);
        assertThat(solved.firstBlood()).isTrue();
        assertThat(solved.hoursSpent()).isEqualTo(2);
    }

    @Test
    void editingASolvedChallengeKeepsTheFirstSolveTime() {
        var solved = open.apply(new ChallengeUpdate(SOLVED, "Sheldon", 2, false), NOW);

        var edited = solved.apply(new ChallengeUpdate(SOLVED, "Sheldon", 2.5, false), LATER);

        assertThat(edited.solvedAt()).isEqualTo(NOW);
        assertThat(edited.hoursSpent()).isEqualTo(2.5);
    }

    @Test
    void reopeningClearsSolveTimeFirstBloodAndAssignee() {
        var solved = open.apply(new ChallengeUpdate(SOLVED, "Sheldon", 2, true), NOW);

        var reopened = solved.apply(new ChallengeUpdate(OPEN, "Sheldon", 2, true), LATER);

        assertThat(reopened.solvedAt()).isNull();
        assertThat(reopened.firstBlood()).isFalse();
        assertThat(reopened.assignee()).isNull();
    }

    @Test
    void firstBloodOnlyCountsWhenSolved() {
        var stuck = open.apply(new ChallengeUpdate(STUCK, "Sheldon", 1, true), NOW);

        assertThat(stuck.firstBlood()).isFalse();
    }

    @Test
    void inProgressAndSolvedNeedAnAssignee() {
        assertThatIllegalArgumentException().isThrownBy(() -> open.apply(new ChallengeUpdate(IN_PROGRESS, null, 0, false), NOW));
        assertThatIllegalArgumentException().isThrownBy(() -> open.apply(new ChallengeUpdate(SOLVED, null, 0, false), NOW));
    }

    @Test
    void stuckMayBeLeftWithoutAnAssignee() {
        var stuck = open.apply(new ChallengeUpdate(STUCK, null, 1, false), NOW);

        assertThat(stuck.status()).isEqualTo(STUCK);
        assertThat(stuck.assignee()).isNull();
    }
}
