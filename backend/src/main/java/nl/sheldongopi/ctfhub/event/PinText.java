package nl.sheldongopi.ctfhub.event;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** A new pinned message. A blank text removes it; the author is optional, as with notes. */
public record PinText(@NotNull @Size(max = 280) String text, String author) {

    // Trimmed before validation, so spaces around the text do not count towards the limit.
    public PinText {
        text = text == null ? null : text.strip();
    }
}
