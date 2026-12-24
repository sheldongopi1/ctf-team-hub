package nl.sheldongopi.ctfhub.assistant;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Component;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.attention.AttentionItem;
import nl.sheldongopi.ctfhub.attention.AttentionService;
import nl.sheldongopi.ctfhub.capacity.Capacity;
import nl.sheldongopi.ctfhub.capacity.CapacityService;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.event.EventStore;
import nl.sheldongopi.ctfhub.game.Game;
import nl.sheldongopi.ctfhub.game.GameService;
import nl.sheldongopi.ctfhub.plan.Plan;
import nl.sheldongopi.ctfhub.plan.PlanService;
import nl.sheldongopi.ctfhub.progress.Progress;
import nl.sheldongopi.ctfhub.progress.ProgressService;

/**
 * The only door from an assistant to the hub data: eight read-only functions. There is no
 * write method and no query language here, so an adapter cannot change or dig up anything else.
 */
@Component
public class HubReadApi {

    private final EventStore store;
    private final CapacityService capacityService;
    private final ProgressService progressService;
    private final GameService gameService;
    private final AttentionService attentionService;
    private final PlanService planService;

    public HubReadApi(EventStore store, CapacityService capacityService, ProgressService progressService,
            GameService gameService, AttentionService attentionService, PlanService planService) {
        this.store = store;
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
            return store.challenges(eventId);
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
            return store.activity(eventId).stream().limit(EventStore.FEED_SIZE).toList();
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

        public List<String> used() {
            return List.copyOf(used);
        }
    }
}
