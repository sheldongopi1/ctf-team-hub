package nl.sheldongopi.ctfhub.challenge;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

/**
 * The fields a team member can change on the board. The client always sends all of them,
 * so a null assignee clearly means "nobody" and not "field left out".
 */
public record ChallengeUpdate(@NotNull Challenge.Status status, String assignee, @PositiveOrZero double hoursSpent,
        boolean firstBlood) {
}
