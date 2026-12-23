package nl.sheldongopi.ctfhub.event;

import java.time.Instant;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** What an admin fills in to add an event; the rules between start and end are checked by the store. */
public record EventDetails(@NotBlank @Size(max = 60) String name, @NotNull Instant start, @NotNull Instant end) {
}
