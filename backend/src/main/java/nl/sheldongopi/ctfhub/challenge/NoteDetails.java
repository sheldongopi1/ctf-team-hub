package nl.sheldongopi.ctfhub.challenge;

import java.time.Instant;

/** A note with who wrote it last and when; the last two are null when unknown. */
public record NoteDetails(String text, String author, Instant updatedAt) {
}
