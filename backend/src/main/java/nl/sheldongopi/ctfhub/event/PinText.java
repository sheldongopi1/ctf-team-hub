package nl.sheldongopi.ctfhub.event;

import java.time.DateTimeException;
import java.time.Instant;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import nl.sheldongopi.ctfhub.ApiErrors;
import tools.jackson.databind.JsonNode;

/**
 * A new pinned message. A blank text removes it; the author is optional, as with notes.
 *
 * @param expected the time of the message the sender last saw, so a newer one is not overwritten
 *                 unseen; a JSON null when they saw none or one without a time. Left out, it is
 *                 null here and the message overwrites whatever is there. Raw JSON, because an
 *                 Instant or Optional would look the same in both cases
 */
public record PinText(@NotNull @Size(max = 280) String text, String author, JsonNode expected) {

    // Trimmed before validation, so spaces around the text do not count towards the limit.
    public PinText {
        text = text == null ? null : text.strip();
    }

    /** A message that replaces whatever is there. */
    PinText(String text, String author) {
        this(text, author, null);
    }

    /** @return null for a sender who saw no message, or one without a time */
    Instant expectedTime() {
        if (expected.isNull()) {
            return null;
        }
        try {
            return Instant.parse(expected.asString(""));
        } catch (DateTimeException e) {
            throw new IllegalArgumentException(ApiErrors.fieldText("pinText", "expected"));
        }
    }
}
