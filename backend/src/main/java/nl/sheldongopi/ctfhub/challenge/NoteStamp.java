package nl.sheldongopi.ctfhub.challenge;

import java.time.Instant;

/**
 * Who wrote a note last and when. Kept next to the text, not in it, so a state file without
 * these still loads. Both are null when unknown.
 */
public record NoteStamp(String author, Instant updatedAt) {
}
