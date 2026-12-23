package nl.sheldongopi.ctfhub.progress;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Category.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.event.CtfEvent;
import nl.sheldongopi.ctfhub.progress.Progress.Point;

class ProgressServiceTest {

    private static final Instant START = Instant.parse("2027-01-16T09:00:00Z");
    private static final CtfEvent EVENT = new CtfEvent(1, "Test CTF", START, START.plus(Duration.ofHours(4)));

    private long nextId = 1;

    private static Instant at(int minutes) {
        return START.plus(Duration.ofMinutes(minutes));
    }

    private Challenge solved(Category category, int points, int minutesAfterStart) {
        return new Challenge(nextId++, 1, "c", category, points, Status.SOLVED, "Sheldon", 1, 1,
                at(minutesAfterStart), false);
    }

    private Challenge open(Category category, int points) {
        return new Challenge(nextId++, 1, "c", category, points, Status.OPEN, null, 1, 0, null, false);
    }

    @Test
    void totalsCountEveryChallengeSolvedOrNot() {
        var progress = ProgressService.calculate(EVENT,
                List.of(solved(WEB, 100, 30), open(WEB, 250), open(CRYPTO, 200)), at(60));

        assertThat(progress.totalPoints()).isEqualTo(550);
        assertThat(progress.totalByCategory()).isEqualTo(Map.of(WEB, 350, CRYPTO, 200));
    }

    @Test
    void pointsAreCumulativePerHourAndPerCategory() {
        var progress = ProgressService.calculate(EVENT,
                List.of(solved(WEB, 100, 30), solved(CRYPTO, 200, 90), solved(WEB, 250, 120), open(PWN, 300)),
                at(180));

        assertThat(progress.points()).extracting(Point::time).containsExactly(at(0), at(60), at(120), at(180));
        assertThat(progress.points()).extracting(Point::solvedPoints).containsExactly(0, 100, 550, 550);
        // A solve exactly on the hour counts for that hour.
        assertThat(progress.points().get(2).solvedByCategory()).isEqualTo(Map.of(WEB, 350, CRYPTO, 200, PWN, 0));
    }

    @Test
    void whileTheEventRunsTheLastPointIsNowSoAFreshSolveShowsUpAtOnce() {
        var progress = ProgressService.calculate(EVENT, List.of(solved(WEB, 100, 80)), at(85));

        assertThat(progress.points()).extracting(Point::time).containsExactly(at(0), at(60), at(85));
        assertThat(progress.points()).extracting(Point::solvedPoints).containsExactly(0, 0, 100);
    }

    @Test
    void afterTheEventTheLineStopsAtTheEnd() {
        var progress = ProgressService.calculate(EVENT, List.of(solved(WEB, 100, 30)), at(60 * 48));

        assertThat(progress.points()).hasSize(5);
        assertThat(progress.points().getLast().time()).isEqualTo(EVENT.end());
    }

    @Test
    void beforeTheEventThereIsOnlyTheStartPoint() {
        var progress = ProgressService.calculate(EVENT, List.of(open(WEB, 100)), at(-120));

        assertThat(progress.points()).extracting(Point::time).containsExactly(START);
        assertThat(progress.points().getFirst().solvedPoints()).isZero();
    }
}
