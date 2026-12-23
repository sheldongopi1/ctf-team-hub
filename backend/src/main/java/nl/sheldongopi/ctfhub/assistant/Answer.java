package nl.sheldongopi.ctfhub.assistant;

import java.util.List;

/**
 * @param text    the answer in plain text; lines are separated by a newline
 * @param sources the read-only functions the answer is based on, for example "getCapacity"
 * @param adapter which adapter produced the answer, so the UI can show it
 */
public record Answer(String text, List<String> sources, String adapter) {
}
