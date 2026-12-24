package nl.sheldongopi.ctfhub.assistant;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import nl.sheldongopi.ctfhub.attention.AttentionService;
import nl.sheldongopi.ctfhub.capacity.CapacityService;
import nl.sheldongopi.ctfhub.event.EventStore;
import nl.sheldongopi.ctfhub.game.GameService;
import nl.sheldongopi.ctfhub.plan.PlanService;
import nl.sheldongopi.ctfhub.progress.ProgressService;

/** The demo data at a fixed moment, wired by hand so assistant tests need no Spring. */
final class TestHub {

    /** Ten and a half hours into the live demo event, which then has 13 h 30 min left. */
    static final Instant NOW = Instant.parse("2027-01-16T12:30:00Z");

    final Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
    final EventStore store = new EventStore(clock);
    private final CapacityService capacity = new CapacityService(store);
    final HubReadApi api = new HubReadApi(store, capacity, new ProgressService(store, clock), new GameService(store),
            new AttentionService(store, capacity, clock), new PlanService(store, capacity, clock), clock);
    final RuleBasedAssistant ruleBased = new RuleBasedAssistant(api, clock);
}
