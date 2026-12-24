package nl.sheldongopi.ctfhub.attention;

import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

import org.springframework.stereotype.Service;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.attention.AttentionItem.Kind;
import nl.sheldongopi.ctfhub.capacity.Capacity;
import nl.sheldongopi.ctfhub.capacity.CapacityService;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.event.CtfEvent;
import nl.sheldongopi.ctfhub.event.EventStore;
import nl.sheldongopi.ctfhub.event.Timer;

/** Decides what needs the team's attention. It only reads. */
@Service
public class AttentionService {

    /** A stuck challenge without news for longer than this needs help. */
    static final Duration STUCK_TOO_LONG = Duration.ofHours(2);
    /** From this long before the end, unfinished work is worth a warning. */
    static final Duration ENDING_SOON = Duration.ofHours(2);
    /** A timer running longer than this is probably forgotten. */
    static final Duration TIMER_TOO_LONG = Duration.ofHours(4);
    /** A short list of open challenges gets picked up; a long one gets skipped. */
    static final int MAX_UNASSIGNED = 3;

    private final EventStore store;
    private final CapacityService capacityService;
    private final Clock clock;

    public AttentionService(EventStore store, CapacityService capacityService, Clock clock) {
        this.store = store;
        this.capacityService = capacityService;
        this.clock = clock;
    }

    /** @return empty when the event does not exist */
    public Optional<List<AttentionItem>> forEvent(long eventId) {
        return store.event(eventId).map(event -> calculate(event, store.challenges(eventId),
                store.activity(eventId), capacityService.forEvent(eventId), store.timers(eventId), clock.instant()));
    }

    /**
     * The rules themselves, without Spring or the store, so they are easy to test.
     *
     * @param activities the log of this event, newest first
     * @param timers     challenge id to its running work timer
     */
    static List<AttentionItem> calculate(CtfEvent event, List<Challenge> challenges, List<Activity> activities,
            Capacity capacity, Map<Long, Timer> timers, Instant now) {
        // Before the start and after the end there is nothing the team can act on.
        if (now.isBefore(event.start()) || !now.isBefore(event.end())) {
            return List.of();
        }
        List<AttentionItem> items = new ArrayList<>();
        addStuck(items, challenges, activities, now);
        addOverloaded(items, capacity);
        addLongTimers(items, challenges, timers, now);
        addUnassigned(items, challenges);
        addEndingSoon(items, event, challenges, now);
        return items;
    }

    private static void addStuck(List<AttentionItem> items, List<Challenge> challenges, List<Activity> activities,
            Instant now) {
        for (Challenge c : challenges) {
            if (c.status() != Challenge.Status.STUCK) {
                continue;
            }
            Optional<Duration> quiet = activities.stream()
                    .filter(a -> a.challengeId() == c.id())
                    .findFirst()
                    .map(a -> Duration.between(a.time(), now));
            if (quiet.isPresent() && quiet.get().compareTo(STUCK_TOO_LONG) <= 0) {
                continue;
            }
            // Without a log entry nobody knows since when, so no number is made up.
            String howLong = quiet.map(d -> d.toHours() + " h").orElse("a while");
            String who = c.assignee() == null ? "" : " (" + c.assignee() + ")";
            items.add(new AttentionItem(Kind.STUCK_LONG, c.name(),
                    "%s has been stuck for %s%s.".formatted(c.name(), howLong, who)));
        }
    }

    private static void addOverloaded(List<AttentionItem> items, Capacity capacity) {
        for (Capacity.Line line : capacity.players()) {
            if (line.overloaded()) {
                items.add(new AttentionItem(Kind.OVERLOADED, line.name(), "%s is %s h over capacity."
                        .formatted(line.name(), number(line.plannedHours() - line.remainingHours()))));
            }
        }
    }

    private static void addLongTimers(List<AttentionItem> items, List<Challenge> challenges, Map<Long, Timer> timers,
            Instant now) {
        for (Challenge c : challenges) {
            Timer timer = timers.get(c.id());
            if (timer == null) {
                continue;
            }
            Duration running = Duration.between(timer.startedAt(), now);
            if (running.compareTo(TIMER_TOO_LONG) > 0) {
                items.add(new AttentionItem(Kind.LONG_TIMER, c.name(),
                        "%s's timer on %s has been running for %d h. Still working, or forgotten?".formatted(
                                timer.player() == null ? "Somebody" : timer.player(), c.name(), running.toHours())));
            }
        }
    }

    private static void addUnassigned(List<AttentionItem> items, List<Challenge> challenges) {
        Comparator<Challenge> pointsPerHour = Comparator.comparingDouble(c -> c.points() / c.estimateHours());
        challenges.stream()
                .filter(c -> c.status() == Challenge.Status.OPEN && c.assignee() == null)
                .sorted(pointsPerHour.reversed())
                .limit(MAX_UNASSIGNED)
                .forEach(c -> items.add(new AttentionItem(Kind.UNASSIGNED_VALUE, c.name(),
                        "%s is open: %d points for an estimated %s h."
                                .formatted(c.name(), c.points(), number(c.estimateHours())))));
    }

    private static void addEndingSoon(List<AttentionItem> items, CtfEvent event, List<Challenge> challenges,
            Instant now) {
        long busy = challenges.stream().filter(c -> c.status() == Challenge.Status.IN_PROGRESS).count();
        if (busy > 0 && Duration.between(now, event.end()).compareTo(ENDING_SOON) <= 0) {
            items.add(new AttentionItem(Kind.ENDING_SOON, event.name(),
                    "%s ends within %d h with %d %s still in progress.".formatted(event.name(), ENDING_SOON.toHours(),
                            busy, busy == 1 ? "challenge" : "challenges")));
        }
    }

    /** At most two decimals and no trailing zeros, like the capacity panel. */
    private static String number(double value) {
        DecimalFormat format = new DecimalFormat("0.##", DecimalFormatSymbols.getInstance(Locale.ROOT));
        format.setRoundingMode(RoundingMode.HALF_UP);
        return format.format(value);
    }
}
