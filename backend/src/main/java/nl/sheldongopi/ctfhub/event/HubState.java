package nl.sheldongopi.ctfhub.event;

import java.util.List;
import java.util.Map;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.NoteStamp;

/**
 * Everything the hub knows, as one file an admin can save and load again, because a restart
 * forgets it. Challenges, notes and activities cover all events.
 *
 * @param version     the file format; null when the file does not say
 * @param notes       challenge id to note
 * @param noteDetails challenge id to who wrote the note and when; optional, because files
 *                    saved before it existed do not have it
 * @param pins        event id to its pinned message; optional for the same reason
 * @param timers      challenge id to its running work timer; optional for the same reason
 * @param formerPlayers removed players whose name is still on a solve, a note or a pinned message;
 *                    without them such a file would name an unknown player; optional too
 */
public record HubState(Integer version, List<CtfEvent> events, List<Player> players, List<Challenge> challenges,
        Map<Long, String> notes, List<Activity> activities, Map<Long, NoteStamp> noteDetails,
        Map<Long, Pin> pins, Map<Long, Timer> timers, List<String> formerPlayers) {

    static final int VERSION = 1;

    /** A state without note details, like an old file. */
    HubState(Integer version, List<CtfEvent> events, List<Player> players, List<Challenge> challenges,
            Map<Long, String> notes, List<Activity> activities) {
        this(version, events, players, challenges, notes, activities, null);
    }

    /** A state without pinned messages, like an older file. */
    HubState(Integer version, List<CtfEvent> events, List<Player> players, List<Challenge> challenges,
            Map<Long, String> notes, List<Activity> activities, Map<Long, NoteStamp> noteDetails) {
        this(version, events, players, challenges, notes, activities, noteDetails, null);
    }

    /** A state without running timers, like an older file. */
    HubState(Integer version, List<CtfEvent> events, List<Player> players, List<Challenge> challenges,
            Map<Long, String> notes, List<Activity> activities, Map<Long, NoteStamp> noteDetails,
            Map<Long, Pin> pins) {
        this(version, events, players, challenges, notes, activities, noteDetails, pins, null, null);
    }
}
