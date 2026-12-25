package nl.sheldongopi.ctfhub.event;

import java.time.DateTimeException;
import java.time.Instant;
import java.util.Set;

import nl.sheldongopi.ctfhub.ApiErrors;
import nl.sheldongopi.ctfhub.challenge.ChallengePatch;
import tools.jackson.databind.JsonNode;

/** Only the fields of an event that somebody changed, like {@link ChallengePatch}. Null means "not sent". */
public record EventPatch(String name, Instant start, Instant end) {

    private static final Set<String> FIELDS = Set.of("name", "start", "end");

    /** @throws IllegalArgumentException when the body has a wrong, unknown or no field */
    public static EventPatch from(JsonNode body) {
        ChallengePatch.checkShape(body, FIELDS);
        return new EventPatch(text(body, "name"), time(body, "start"), time(body, "end"));
    }

    /** The full details this means for the event as it is stored now; their rules are not checked yet. */
    EventDetails on(CtfEvent current) {
        return new EventDetails(name != null ? name : current.name(), start != null ? start : current.start(),
                end != null ? end : current.end());
    }

    private static String text(JsonNode body, String field) {
        JsonNode value = body.path(field);
        if (value.isMissingNode()) {
            return null;
        }
        if (!value.isString()) {
            throw wrong(field);
        }
        return value.stringValue();
    }

    private static Instant time(JsonNode body, String field) {
        String text = text(body, field);
        try {
            return text == null ? null : Instant.parse(text);
        } catch (DateTimeException e) {
            throw wrong(field);
        }
    }

    private static IllegalArgumentException wrong(String field) {
        return new IllegalArgumentException(ApiErrors.fieldText("eventDetails", field));
    }
}
