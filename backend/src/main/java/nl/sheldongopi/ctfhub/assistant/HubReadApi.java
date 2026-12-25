package nl.sheldongopi.ctfhub.assistant;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

import org.springframework.stereotype.Component;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.attention.AttentionItem;
import nl.sheldongopi.ctfhub.attention.AttentionService;
import nl.sheldongopi.ctfhub.capacity.Capacity;
import nl.sheldongopi.ctfhub.capacity.CapacityService;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.event.EventStore;
import nl.sheldongopi.ctfhub.event.Timer;
import nl.sheldongopi.ctfhub.game.Game;
import nl.sheldongopi.ctfhub.game.GameService;
import nl.sheldongopi.ctfhub.plan.Plan;
import nl.sheldongopi.ctfhub.plan.PlanService;
import nl.sheldongopi.ctfhub.progress.Progress;
import nl.sheldongopi.ctfhub.progress.ProgressService;

/**
 * The only door from an assistant to the hub data: eleven read-only functions. There is no
 * write method and no query language here, so an adapter cannot change or dig up anything else.
 * Flags are left out, and the log entries about them: answers can be shown on a shared screen.
 */
@Component
public class HubReadApi {

    /** A running work timer with the name of its challenge; player is null when nobody was picked. */
    public record RunningTimer(String challenge, String player, Instant startedAt, long minutes) {
    }

    private final EventStore store;
    private final Clock clock;
    private final CapacityService capacityService;
    private final ProgressService progressService;
    private final GameService gameService;
    private final AttentionService attentionService;
    private final PlanService planService;

    public HubReadApi(EventStore store, CapacityService capacityService, ProgressService progressService,
            GameService gameService, AttentionService attentionService, PlanService planService, Clock clock) {
        this.store = store;
        this.clock = clock;
        this.capacityService = capacityService;
        this.progressService = progressService;
        this.gameService = gameService;
        this.attentionService = attentionService;
        this.planService = planService;
    }

    /** Starts the reading for one question about one event. */
    public Session forEvent(long eventId) {
        return new Session(eventId);
    }

    /**
     * Remembers which functions were called, so the list of sources shown to the user is
     * recorded by the system and not claimed by the adapter.
     */
    public final class Session {

        private final long eventId;
        private final Set<String> used = new LinkedHashSet<>();

        private Session(long eventId) {
            this.eventId = eventId;
        }

        public List<Challenge> getChallenges() {
            used.add("getChallenges");
            return store.challenges(eventId).stream().map(c -> c.withFlag(null)).toList();
        }

        public Capacity getCapacity() {
            used.add("getCapacity");
            return capacityService.forEvent(eventId);
        }

        public Progress getProgress() {
            used.add("getProgress");
            return progressService.forEvent(eventId).orElseThrow();
        }

        public Game getGame() {
            used.add("getGame");
            return gameService.forEvent(eventId);
        }

        /** The newest entries only, so the prompt of a model stays small. */
        public List<Activity> getActivity() {
            used.add("getActivity");
            return withoutFlags(store.activity(eventId)).limit(EventStore.FEED_SIZE).toList();
        }

        /** Everything the log still has about the event, newest first: for questions about a player or a period. */
        public List<Activity> getActivityLog() {
            used.add("getActivityLog");
            return withoutFlags(store.activity(eventId)).toList();
        }

        /** Everything the log still has about one challenge, newest first. */
        public List<Activity> getChallengeActivity(long challengeId) {
            used.add("getChallengeActivity");
            return withoutFlags(store.challengeActivity(challengeId).orElse(List.of())).toList();
        }

        /** Challenge id to note, only for challenges that have one. */
        public Map<Long, String> getNotes() {
            used.add("getNotes");
            return store.notes(eventId);
        }

        public List<AttentionItem> getAttention() {
            used.add("getAttention");
            return attentionService.forEvent(eventId).orElseThrow();
        }

        public Plan getPlan() {
            used.add("getPlan");
            return planService.forEvent(eventId).orElseThrow();
        }

        /** Longest running first. The minutes are worked out here, so an adapter needs no clock. */
        public List<RunningTimer> getTimers() {
            used.add("getTimers");
            Map<Long, Timer> running = store.timers(eventId);
            Instant now = clock.instant();
            return store.challenges(eventId).stream()
                    .filter(c -> running.containsKey(c.id()))
                    .map(c -> {
                        Timer timer = running.get(c.id());
                        return new RunningTimer(c.name(), timer.player(), timer.startedAt(),
                                Duration.between(timer.startedAt(), now).toMinutes());
                    })
                    .sorted(Comparator.comparing(RunningTimer::startedAt))
                    .toList();
        }

        private Stream<Activity> withoutFlags(List<Activity> log) {
            return log.stream()
                    .filter(a -> a.kind() != Activity.Kind.FLAG_SAVED && a.kind() != Activity.Kind.FLAG_REMOVED);
        }

        public List<String> used() {
            return List.copyOf(used);
        }
    }
}
