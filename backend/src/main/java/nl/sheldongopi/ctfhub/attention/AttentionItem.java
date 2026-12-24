package nl.sheldongopi.ctfhub.attention;

/**
 * One thing the team should look at now.
 *
 * @param subject the challenge, player or event it is about
 * @param text    a short English sentence for the panel
 */
public record AttentionItem(Kind kind, String subject, String text) {

    public enum Kind { STUCK_LONG, OVERLOADED, LONG_TIMER, UNASSIGNED_VALUE, ENDING_SOON }
}
