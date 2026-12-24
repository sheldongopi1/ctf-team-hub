package nl.sheldongopi.ctfhub.event;

import java.time.Instant;

/**
 * Whether the data is being kept. Anyone who reaches the hub can read this, so it never names the file.
 *
 * @param file      true when a state file is set
 * @param lastSaved last successful write of this run; null when there was none
 * @param lastError why the data is not on disk now; null when nothing is wrong
 */
public record StateStatus(boolean file, Instant lastSaved, String lastError) {
}
