package nl.sheldongopi.ctfhub.event;

import java.time.Instant;

/** A running work timer of one challenge; the player is null when nobody was picked. */
public record Timer(String player, Instant startedAt) {
}
