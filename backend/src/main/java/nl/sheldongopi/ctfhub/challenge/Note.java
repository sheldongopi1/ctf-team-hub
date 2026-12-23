package nl.sheldongopi.ctfhub.challenge;

/** The note of one challenge as it is stored; an empty text means there is no note. */
public record Note(long challengeId, String text) {
}
