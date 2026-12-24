package nl.sheldongopi.ctfhub.attention;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** REST endpoint for the "Needs attention" panel. */
@RestController
@RequestMapping("/api")
public class AttentionController {

    private final AttentionService attention;

    public AttentionController(AttentionService attention) {
        this.attention = attention;
    }

    @GetMapping("/events/{eventId}/attention")
    public List<AttentionItem> attention(@PathVariable long eventId) {
        return attention.forEvent(eventId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                        "Event %d does not exist.".formatted(eventId)));
    }
}
