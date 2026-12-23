package nl.sheldongopi.ctfhub.challenge;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** The new note of a challenge. An empty text is allowed, because that is how a note is cleared. */
public record NoteText(@NotNull @Size(max = 2000) String text) {
}
