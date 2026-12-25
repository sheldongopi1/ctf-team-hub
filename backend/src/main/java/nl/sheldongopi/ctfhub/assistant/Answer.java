package nl.sheldongopi.ctfhub.assistant;

import java.util.List;

/**
 * @param text    the answer in plain text; lines are separated by a newline
 * @param sources the read-only functions the answer is based on, for example "getCapacity"
 * @param adapter which adapter produced the answer, so the UI can show it
 * @param cut     whether a list in the text was shortened, so the UI can offer "show all"
 */
public record Answer(String text, List<String> sources, String adapter, boolean cut) {

    /** An answer with nothing left out. */
    public Answer(String text, List<String> sources, String adapter) {
        this(text, sources, adapter, false);
    }
}
