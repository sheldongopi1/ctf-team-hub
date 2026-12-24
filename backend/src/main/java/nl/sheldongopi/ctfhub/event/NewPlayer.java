package nl.sheldongopi.ctfhub.event;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** A player to add, with the rules of {@link PlayerName} and {@link PlayerHours}. */
public record NewPlayer(@NotNull @Size(min = 1, max = 40) @Pattern(regexp = PlayerName.ALLOWED) String name,
        @NotNull @DecimalMin("0") @DecimalMax("48") Double availableHours) {

    public NewPlayer {
        name = name == null ? null : name.strip();
    }
}
