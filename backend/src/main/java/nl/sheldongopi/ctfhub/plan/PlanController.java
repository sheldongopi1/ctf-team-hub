package nl.sheldongopi.ctfhub.plan;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** REST endpoint for the "Suggested plan" panel. */
@RestController
@RequestMapping("/api")
public class PlanController {

    private final PlanService plan;

    public PlanController(PlanService plan) {
        this.plan = plan;
    }

    @GetMapping("/events/{eventId}/plan")
    public Plan plan(@PathVariable long eventId) {
        return plan.forEvent(eventId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Event %d does not exist.".formatted(eventId)));
    }
}
