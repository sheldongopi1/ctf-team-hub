package nl.sheldongopi.ctfhub.plan;

import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

import org.springframework.stereotype.Service;

import nl.sheldongopi.ctfhub.capacity.Capacity;
import nl.sheldongopi.ctfhub.capacity.CapacityService;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.event.CtfEvent;
import nl.sheldongopi.ctfhub.event.EventStore;

/** Suggests who could take which open challenge. It only reads. */
@Service
public class PlanService {

    /** Hours are doubles, so a player with exactly enough time must not lose on a rounding error. */
    private static final double ROUNDING = 1e-9;

    private final EventStore store;
    private final CapacityService capacityService;
    private final Clock clock;

    public PlanService(EventStore store, CapacityService capacityService, Clock clock) {
        this.store = store;
        this.capacityService = capacityService;
        this.clock = clock;
    }

    /** @return empty when the event does not exist */
    public Optional<Plan> forEvent(long eventId) {
        return store.event(eventId).map(event -> calculate(event, store.challenges(eventId),
                capacityService.forEvent(eventId), clock.instant()));
    }

    /**
     * The rule itself, without Spring or the store, so it is easy to test. Greedy on purpose:
     * a player can follow each step by hand.
     */
    static Plan calculate(CtfEvent event, List<Challenge> challenges, Capacity capacity, Instant now) {
        // Before the start and after the end there is nothing to pick up.
        if (now.isBefore(event.start()) || !now.isBefore(event.end())) {
            return new Plan(List.of(), List.of());
        }
        Comparator<Challenge> bestValueFirst = Comparator
                .<Challenge>comparingDouble(c -> c.points() / c.estimateHours()).reversed()
                .thenComparing(Challenge::points, Comparator.reverseOrder())
                .thenComparingLong(Challenge::id);
        List<Challenge> open = challenges.stream()
                .filter(c -> c.status() == Challenge.Status.OPEN && c.assignee() == null)
                .sorted(bestValueFirst)
                .toList();

        // Free hours per player, going down with every suggestion. Work that is already theirs
        // is subtracted first, or accepting a suggestion could plan more than somebody has left.
        Map<String, Double> left = new HashMap<>();
        capacity.players().forEach(line -> left.put(line.name(), free(line)));

        List<Plan.Suggestion> suggestions = new ArrayList<>();
        List<Plan.LeftOver> leftOver = new ArrayList<>();
        for (Challenge c : open) {
            Comparator<Capacity.Line> bestPlayerFirst = Comparator
                    .<Capacity.Line, Boolean>comparing(line -> !solvedSame(challenges, line.name(), c.category()))
                    .thenComparing(line -> left.get(line.name()), Comparator.reverseOrder())
                    .thenComparing(Capacity.Line::name);
            Optional<Capacity.Line> pick = capacity.players().stream()
                    .filter(line -> left.get(line.name()) >= c.estimateHours() - ROUNDING)
                    .min(bestPlayerFirst);
            if (pick.isEmpty()) {
                leftOver.add(new Plan.LeftOver(c.id(), c.name(),
                        "Needs %s h; nobody has that much free.".formatted(number(c.estimateHours()))));
                continue;
            }
            String player = pick.get().name();
            double hours = left.get(player);
            // Say so when the number differs from the capacity panel, so it can still be checked.
            String after = hours < free(pick.get()) ? " after the suggestions above" : "";
            String reason = solvedSame(challenges, player, c.category())
                    ? "%s has %s h free%s and solved a %s challenge before."
                            .formatted(player, number(hours), after, c.category().name().toLowerCase(Locale.ROOT))
                    : "%s has the most time free (%s h%s).".formatted(player, number(hours), after);
            suggestions.add(new Plan.Suggestion(c.id(), c.name(), player, c.points(), c.estimateHours(), reason));
            left.put(player, hours - c.estimateHours());
        }
        return new Plan(suggestions, leftOver);
    }

    private static boolean solvedSame(List<Challenge> challenges, String player, Challenge.Category category) {
        return challenges.stream().anyMatch(c -> c.status() == Challenge.Status.SOLVED
                && c.category() == category && player.equals(c.assignee()));
    }

    /** At most two decimals and no trailing zeros, like the capacity panel. */
    private static String number(double value) {
        DecimalFormat format = new DecimalFormat("0.##", DecimalFormatSymbols.getInstance(Locale.ROOT));
        format.setRoundingMode(RoundingMode.HALF_UP);
        return format.format(value);
    }

    /** Hours somebody has left that are not yet taken by their own unsolved challenges. */
    private static double free(Capacity.Line line) {
        return line.remainingHours() - line.plannedHours();
    }
}
