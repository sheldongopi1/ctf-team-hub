package nl.sheldongopi.ctfhub.assistant;

import java.time.ZoneId;

/**
 * Answers a question about one event. The UI and the eval set only know this interface, so a
 * new adapter (for example a paid model later) can be added without changing them.
 */
public interface Assistant {

    /**
     * @param asker the player who asks, or null when unknown; "my" and "I" mean this player
     * @param zone  the time zone to tell times in, or null for the zone of the server
     */
    Answer ask(long eventId, String question, String asker, ZoneId zone);

    /** A question without a time zone. */
    default Answer ask(long eventId, String question, String asker) {
        return ask(eventId, question, asker, null);
    }

    /** A question from somebody who did not say who they are. */
    default Answer ask(long eventId, String question) {
        return ask(eventId, question, null);
    }
}
