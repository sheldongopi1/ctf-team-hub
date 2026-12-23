package nl.sheldongopi.ctfhub.event;

/**
 * A team member.
 *
 * @param availableHours how many hours this player can spend during an event
 */
public record Player(String name, double availableHours) {
}
