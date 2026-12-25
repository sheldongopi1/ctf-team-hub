package nl.sheldongopi.ctfhub.event;

import nl.sheldongopi.ctfhub.challenge.Challenge;

/**
 * The answer to a stop that counts.
 *
 * @param challenge the challenge as it is stored now
 * @param added     the hours this stop put on top; 0 when no timer ran
 */
public record StoppedTimer(Challenge challenge, double added) {
}
