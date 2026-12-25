package nl.sheldongopi.ctfhub.progress;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import nl.sheldongopi.ctfhub.challenge.Challenge.Category;

/**
 * Burn-up data of one event: how many points were solved at each moment, next to how many
 * points there are to get.
 *
 * @param totalPoints     all points in the event; the target line of the chart
 * @param totalByCategory the same per category, only for categories that have challenges
 * @param points          one sample at the start, one per full hour and one at "now" (or the end);
 *                        once the event has ended, the last one also counts later solves
 */
public record Progress(Instant start, Instant end, int totalPoints, Map<Category, Integer> totalByCategory,
        List<Point> points) {

    /** Cumulative points solved at one moment, in total and per category. */
    public record Point(Instant time, int solvedPoints, Map<Category, Integer> solvedByCategory) {
    }
}
