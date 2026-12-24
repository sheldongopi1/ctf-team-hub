package nl.sheldongopi.ctfhub.activity;

import java.time.Instant;

import jakarta.validation.constraints.Size;

/**
 * One change on the board. It keeps the challenge name, so the entry still reads well after the
 * challenge is deleted.
 *
 * @param player the assignee after the change; null when nobody is on it
 * @param text   a short English sentence for the feed
 */
public record Activity(long id, long eventId, Instant time, Kind kind, long challengeId,
        @Size(max = 80) String challengeName, @Size(max = 40) String player, @Size(max = 300) String text) {

    public enum Kind { ADDED, EDITED, DELETED, ASSIGNED, STARTED, STUCK, UNSTUCK, SOLVED, FIRST_BLOOD, REOPENED,
        // Added later. New kinds go at the end, so older state files keep loading.
        UNASSIGNED, NOTE_CHANGED, NOTE_CLEARED }
}
