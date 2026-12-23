package nl.sheldongopi.ctfhub.event;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Category.*;
import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.*;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.stereotype.Component;

import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;

/**
 * Keeps all hub data in memory, filled with invented demo data at startup. Everything is lost
 * on restart. This is the only class that knows where data lives, so a real database can
 * replace it later without touching the controllers.
 */
@Component
public class EventStore {

    public static final long LIVE_EVENT_ID = 1;
    public static final long PAST_EVENT_ID = 2;

    private final Clock clock;
    private final List<CtfEvent> events;
    private final List<Player> players = new ArrayList<>(List.of(
            new Player("Sheldon", 10),
            new Player("Maya", 8),
            new Player("Jax", 6),
            new Player("Noor", 12)));
    private final Map<Long, Challenge> challenges = new LinkedHashMap<>();
    // Only counts up, so the id of a deleted challenge is never given to another one.
    private long lastId;

    public EventStore(Clock clock) {
        this.clock = clock;
        // The demo event is placed around "now", so it is always running when you start the app.
        Instant liveStart = clock.instant().truncatedTo(ChronoUnit.HOURS).minus(Duration.ofHours(10));
        Instant pastStart = liveStart.minus(Duration.ofDays(30));
        events = List.of(
                new CtfEvent(LIVE_EVENT_ID, "Nebula Nights CTF", liveStart, liveStart.plus(Duration.ofHours(24))),
                new CtfEvent(PAST_EVENT_ID, "Winter Warmup CTF", pastStart, pastStart.plus(Duration.ofHours(12))));

        seed(LIVE_EVENT_ID, "Sanity Check", MISC, 50, SOLVED, "Maya", 0.5, 0.5, liveStart.plus(Duration.ofMinutes(20)), true);
        seed(LIVE_EVENT_ID, "Cookie Monster", WEB, 100, SOLVED, "Sheldon", 1, 1, liveStart.plus(Duration.ofHours(1)), false);
        seed(LIVE_EVENT_ID, "Packet Soup", FORENSICS, 200, SOLVED, "Noor", 2, 2, liveStart.plus(Duration.ofHours(4)), false);
        seed(LIVE_EVENT_ID, "Template Trouble", WEB, 250, SOLVED, "Jax", 3, 2.5, liveStart.plus(Duration.ofHours(6)), false);
        seed(LIVE_EVENT_ID, "Baby RSA", CRYPTO, 200, IN_PROGRESS, "Sheldon", 3, 2, null, false);
        seed(LIVE_EVENT_ID, "Hidden in Plain Sight", FORENSICS, 150, IN_PROGRESS, "Maya", 2, 1.5, null, false);
        seed(LIVE_EVENT_ID, "Log Jam", MISC, 100, IN_PROGRESS, "Noor", 1.5, 0.5, null, false);
        seed(LIVE_EVENT_ID, "Padding Oracle", CRYPTO, 350, STUCK, "Noor", 4, 5, null, false);
        seed(LIVE_EVENT_ID, "Heap of Trouble", PWN, 400, STUCK, "Jax", 6, 3, null, false);
        seed(LIVE_EVENT_ID, "Stack Smash", PWN, 300, OPEN, null, 5, 0, null, false);
        seed(LIVE_EVENT_ID, "Crackme 1", REVERSING, 250, OPEN, null, 4, 0, null, false);
        seed(LIVE_EVENT_ID, "Lattice Lunch", CRYPTO, 450, OPEN, null, 6, 0, null, false);

        seed(PAST_EVENT_ID, "Hello Flag", MISC, 50, SOLVED, "Jax", 0.5, 0.5, pastStart.plus(Duration.ofMinutes(15)), false);
        seed(PAST_EVENT_ID, "Caesar Salad", CRYPTO, 100, SOLVED, "Sheldon", 1, 1, pastStart.plus(Duration.ofHours(2)), true);
        seed(PAST_EVENT_ID, "Login Bypass", WEB, 200, SOLVED, "Maya", 2, 3, pastStart.plus(Duration.ofHours(5)), false);
        seed(PAST_EVENT_ID, "Tiny Overflow", PWN, 300, STUCK, "Noor", 4, 6, null, false);
    }

    private void seed(long eventId, String name, Category category, int points, Status status, String assignee,
            double estimateHours, double hoursSpent, Instant solvedAt, boolean firstBlood) {
        long id = ++lastId;
        challenges.put(id, new Challenge(id, eventId, name, category, points, status, assignee, estimateHours,
                hoursSpent, solvedAt, firstBlood));
    }

    public List<CtfEvent> events() {
        return events;
    }

    public synchronized List<Player> players() {
        // A copy, so a reader never sees the list change halfway through a calculation.
        return List.copyOf(players);
    }

    public Optional<CtfEvent> event(long eventId) {
        return events.stream().filter(e -> e.id() == eventId).findFirst();
    }

    public synchronized List<Challenge> challenges(long eventId) {
        return challenges.values().stream().filter(c -> c.eventId() == eventId).toList();
    }

    /** @return the new open challenge, or empty when the event does not exist */
    public synchronized Optional<Challenge> add(long eventId, ChallengeDetails details) {
        if (event(eventId).isEmpty()) {
            return Optional.empty();
        }
        long id = ++lastId;
        Challenge added = new Challenge(id, eventId, details.name(), details.category(), details.points(),
                Status.OPEN, null, details.estimateHours(), 0, null, false);
        challenges.put(id, added);
        return Optional.of(added);
    }

    /** @return the edited challenge, or empty when the id does not exist */
    public synchronized Optional<Challenge> edit(long challengeId, ChallengeDetails details) {
        return Optional.ofNullable(
                challenges.computeIfPresent(challengeId, (id, current) -> current.withDetails(details)));
    }

    /** @return false when the id does not exist */
    public synchronized boolean delete(long challengeId) {
        return challenges.remove(challengeId) != null;
    }

    /** @return the changed player, or empty when nobody has this name */
    public synchronized Optional<Player> setAvailableHours(String name, double availableHours) {
        for (int i = 0; i < players.size(); i++) {
            if (players.get(i).name().equals(name)) {
                Player changed = new Player(name, availableHours);
                players.set(i, changed);
                return Optional.of(changed);
            }
        }
        return Optional.empty();
    }

    /**
     * Applies an update to one challenge.
     *
     * @return the updated challenge, or empty when the id does not exist
     * @throws IllegalArgumentException when the update breaks a board rule
     */
    public synchronized Optional<Challenge> update(long challengeId, ChallengeUpdate update) {
        Challenge current = challenges.get(challengeId);
        if (current == null) {
            return Optional.empty();
        }
        if (update.assignee() != null && players.stream().noneMatch(p -> p.name().equals(update.assignee()))) {
            throw new IllegalArgumentException("Unknown player: " + update.assignee());
        }
        Challenge updated = current.apply(update, clock.instant());
        challenges.put(challengeId, updated);
        return Optional.of(updated);
    }
}
