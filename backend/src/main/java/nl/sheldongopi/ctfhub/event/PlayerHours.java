package nl.sheldongopi.ctfhub.event;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

/** The new available hours of a player. Boxed, so a missing value is rejected instead of read as 0. */
public record PlayerHours(@NotNull @DecimalMin("0") @DecimalMax("48") Double availableHours) {
}
