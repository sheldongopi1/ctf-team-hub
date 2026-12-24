package nl.sheldongopi.ctfhub.plan;

import java.util.List;

/**
 * Who could take which open challenge. A suggestion only: nothing is assigned.
 *
 * @param leftOver open challenges that nobody has time for
 */
public record Plan(List<Suggestion> suggestions, List<LeftOver> leftOver) {

    /** @param reason one sentence a player can check */
    public record Suggestion(long challengeId, String challenge, String player, int points, double estimateHours,
            String reason) {
    }

    public record LeftOver(long challengeId, String challenge, String reason) {
    }
}
