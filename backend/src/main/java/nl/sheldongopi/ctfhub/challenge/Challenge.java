package nl.sheldongopi.ctfhub.challenge;

import java.time.Instant;

/**
 * One challenge from a CTF event, as the team sees it on the board.
 *
 * @param assignee      who on the team is working on it; null while nobody has picked it up
 * @param estimateHours how long the team expects it to take (used for capacity planning)
 * @param hoursSpent    hours the team has put in so far
 * @param solvedAt      when it was solved; null while it is not solved
 * @param firstBlood    true when our team was the first of all teams to solve it
 * @param link          where the challenge lives on the organisers' site; null when not known
 * @param flag          the flag the team found, as plain text; null when none is kept
 */
public record Challenge(long id, long eventId, String name, Category category, int points, Status status,
        String assignee, double estimateHours, double hoursSpent, Instant solvedAt, boolean firstBlood, String link,
        String flag) {

    public static final int MAX_FLAG_LENGTH = 200;

    public enum Category { WEB, CRYPTO, PWN, REVERSING, FORENSICS, MISC }

    public enum Status { OPEN, IN_PROGRESS, STUCK, SOLVED }

    // A blank value in a hand-edited state file means no link or no flag.
    public Challenge {
        link = link == null || link.isBlank() ? null : link;
        flag = flag == null || flag.isBlank() ? null : flag.strip();
        // Turns -0.0 into 0. A saved -0.0 counts as negative when the state file is loaded again.
        hoursSpent += 0.0;
    }

    /** A challenge without a flag. */
    public Challenge(long id, long eventId, String name, Category category, int points, Status status,
            String assignee, double estimateHours, double hoursSpent, Instant solvedAt, boolean firstBlood,
            String link) {
        this(id, eventId, name, category, points, status, assignee, estimateHours, hoursSpent, solvedAt, firstBlood,
                link, null);
    }

    /** A challenge without a link. */
    public Challenge(long id, long eventId, String name, Category category, int points, Status status,
            String assignee, double estimateHours, double hoursSpent, Instant solvedAt, boolean firstBlood) {
        this(id, eventId, name, category, points, status, assignee, estimateHours, hoursSpent, solvedAt, firstBlood,
                null);
    }

    /** Returns a copy that keeps this flag; null or blank keeps none. */
    public Challenge withFlag(String newFlag) {
        return new Challenge(id, eventId, name, category, points, status, assignee, estimateHours, hoursSpent,
                solvedAt, firstBlood, link, newFlag);
    }

    /** Returns a copy with new details; status, assignee, logged work and flag stay as they are. */
    public Challenge withDetails(ChallengeDetails details) {
        return new Challenge(id, eventId, details.name(), details.category(), details.points(), status, assignee,
                details.estimateHours(), hoursSpent, solvedAt, firstBlood, details.link(),
                flag);
    }

    /**
     * Returns a copy with the update applied. The board rules live here, so they are the same
     * for every caller and can be tested without Spring.
     *
     * @throws IllegalArgumentException when the update breaks a board rule
     */
    public Challenge apply(ChallengeUpdate update, Instant now) {
        Status newStatus = update.status();
        // An open challenge belongs to nobody, so going back to open drops the assignee.
        String newAssignee = newStatus == Status.OPEN ? null : update.assignee();
        if (newAssignee == null && (newStatus == Status.IN_PROGRESS || newStatus == Status.SOLVED)) {
            throw new IllegalArgumentException("Pick an assignee before setting this status");
        }
        boolean solved = newStatus == Status.SOLVED;
        // Keep the first solve time when a solved challenge is only edited (for example its hours).
        Instant newSolvedAt = !solved ? null : (solvedAt != null ? solvedAt : now);
        return new Challenge(id, eventId, name, category, points, newStatus, newAssignee, estimateHours,
                update.hoursSpent(), newSolvedAt, solved && update.firstBlood(), link, flag);
    }
}
