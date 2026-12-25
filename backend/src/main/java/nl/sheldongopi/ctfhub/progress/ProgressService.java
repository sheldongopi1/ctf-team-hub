package nl.sheldongopi.ctfhub.progress;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.stereotype.Service;

import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.event.CtfEvent;
import nl.sheldongopi.ctfhub.event.EventStore;
import nl.sheldongopi.ctfhub.progress.Progress.Point;

/** Builds the burn-up series. The chart and the assistant both read it here. */
@Service
public class ProgressService {

    private final EventStore store;
    private final Clock clock;

    public ProgressService(EventStore store, Clock clock) {
        this.store = store;
        this.clock = clock;
    }

    /** @return empty when the event does not exist */
    public Optional<Progress> forEvent(long eventId) {
        return store.event(eventId).map(event -> calculate(event, store.challenges(eventId), clock.instant()));
    }

    /** The calculation itself, without Spring or the store, so it is easy to test. */
    static Progress calculate(CtfEvent event, List<Challenge> challenges, Instant now) {
        Map<Category, Integer> totalByCategory = new EnumMap<>(Category.class);
        for (Challenge c : challenges) {
            totalByCategory.merge(c.category(), c.points(), Integer::sum);
        }

        // The line stops at "now" while the event runs, so it never claims to know the future.
        Instant last = now.isBefore(event.start()) ? event.start() : now.isAfter(event.end()) ? event.end() : now;
        List<Point> points = new ArrayList<>();
        for (Instant t = event.start(); t.isBefore(last); t = t.plus(Duration.ofHours(1))) {
            points.add(pointAt(t, t, challenges, totalByCategory));
        }
        // The last point of an ended event is its result, so it also counts what was marked solved
        // afterwards: teams tidy the board later, and the score counts those solves too.
        Instant countedUntil = now.isAfter(event.end()) ? Instant.MAX : last;
        points.add(pointAt(last, countedUntil, challenges, totalByCategory));

        int totalPoints = totalByCategory.values().stream().mapToInt(Integer::intValue).sum();
        return new Progress(event.start(), event.end(), totalPoints, totalByCategory, points);
    }

    private static Point pointAt(Instant time, Instant countedUntil, List<Challenge> challenges,
            Map<Category, Integer> totalByCategory) {
        Map<Category, Integer> solved = new EnumMap<>(Category.class);
        // Start every category of the event at zero, so each one has a value at each moment.
        totalByCategory.keySet().forEach(category -> solved.put(category, 0));
        for (Challenge c : challenges) {
            if (c.solvedAt() != null && !c.solvedAt().isAfter(countedUntil)) {
                solved.merge(c.category(), c.points(), Integer::sum);
            }
        }
        return new Point(time, solved.values().stream().mapToInt(Integer::intValue).sum(), solved);
    }
}
