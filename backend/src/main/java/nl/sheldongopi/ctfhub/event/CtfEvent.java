package nl.sheldongopi.ctfhub.event;

import java.time.Instant;

/** One CTF competition with a fixed start and end, like a planning interval. */
public record CtfEvent(long id, String name, Instant start, Instant end) {
}
