package nl.sheldongopi.ctfhub.event;

import java.time.Instant;

/** The one message pinned on an event; the author and time are null when unknown. */
public record Pin(String text, String author, Instant updatedAt) {
}
