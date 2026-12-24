package nl.sheldongopi.ctfhub.assistant;

import java.time.DateTimeException;
import java.time.ZoneId;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import nl.sheldongopi.ctfhub.ApiErrors;
import nl.sheldongopi.ctfhub.event.EventStore;

/** The chat endpoint. It is a POST because a question can be long, but it changes nothing. */
@RestController
@RequestMapping("/api/events/{eventId}/assistant")
public class AssistantController {

    private final Assistant assistant;
    private final EventStore store;

    public AssistantController(Assistant assistant, EventStore store) {
        this.assistant = assistant;
        this.store = store;
    }

    /**
     * @param asker    the name of the player who asks; absent or blank when unknown
     * @param timeZone the IANA id of the reader's time zone, for the times in the answer; optional
     */
    public record Question(@NotBlank @Size(max = 500) String question, String asker, String timeZone) {
    }

    @PostMapping
    public Answer ask(@PathVariable long eventId, @Valid @RequestBody Question question) {
        requireEvent(eventId);
        String asker = question.asker() == null || question.asker().isBlank() ? null : question.asker();
        if (asker != null && store.players().stream().noneMatch(p -> p.name().equals(asker))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ApiErrors.fieldText("question", "asker"));
        }
        try {
            return assistant.ask(eventId, question.question(), asker, zone(question.timeZone()));
        } catch (RuntimeException e) {
            // The event can be deleted while the answer is being made; that is a 404, not a 500.
            requireEvent(eventId);
            throw e;
        }
    }

    /** An unknown zone is no reason to refuse a question: null keeps the zone of the server. */
    private static ZoneId zone(String id) {
        try {
            return id == null ? null : ZoneId.of(id);
        } catch (DateTimeException e) {
            return null;
        }
    }

    private void requireEvent(long eventId) {
        if (store.event(eventId).isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Event " + eventId + " does not exist.");
        }
    }
}
