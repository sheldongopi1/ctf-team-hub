package nl.sheldongopi.ctfhub.assistant;

/**
 * Answers a question about one event. The UI and the eval set only know this interface, so a
 * new adapter (for example a paid model later) can be added without changing them.
 */
public interface Assistant {

    Answer ask(long eventId, String question);
}
