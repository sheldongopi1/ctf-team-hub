package nl.sheldongopi.ctfhub.event;

import jakarta.validation.constraints.Size;

/**
 * A team member.
 *
 * @param availableHours how many hours this player can spend during an event
 */
public record Player(@Size(max = 40) String name, double availableHours) {
}
