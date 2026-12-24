package nl.sheldongopi.ctfhub.challenge;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

/** What an admin fills in to add or edit a challenge; the progress on it is not part of this. */
public record ChallengeDetails(@NotBlank @Size(max = 80) String name, @NotNull Challenge.Category category,
        @Min(1) @Max(1000) int points, @Positive @DecimalMax("48") double estimateHours, @WebLink String link) {

    // An empty form field means no link.
    public ChallengeDetails {
        link = link == null || link.isBlank() ? null : link;
    }

    /** Details without a link. */
    public ChallengeDetails(String name, Challenge.Category category, int points, double estimateHours) {
        this(name, category, points, estimateHours, null);
    }
}
