package nl.sheldongopi.ctfhub.event;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** The new name of a player. */
public record PlayerName(@NotNull @Size(min = 1, max = 40) @Pattern(regexp = ALLOWED) String name) {

    /**
     * No control characters or line breaks. Also no slashes and not just "." or "..": the name is
     * part of the address of a player, and a server or browser changes those on the way. Half an
     * emoji (Cs) cannot be put in an address at all, and a name needs something that can be seen.
     */
    static final String ALLOWED = "(?!\\.{1,2}$)(?=.*[^\\p{Z}\\p{Cf}])[^\\p{Cc}\\p{Cs}\\p{Zl}\\p{Zp}/\\\\]*";

    // Trimmed before validation, so spaces around the name do not count towards the limit.
    public PlayerName {
        name = name == null ? null : name.strip();
    }
}
