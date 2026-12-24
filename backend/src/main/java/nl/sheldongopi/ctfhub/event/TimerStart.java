package nl.sheldongopi.ctfhub.event;

import java.time.Instant;

/**
 * Asks to start a timer. Both are optional. The start time is only for a timer that an older
 * version of the page kept in the browser.
 */
public record TimerStart(String player, Instant startedAt) {
}
