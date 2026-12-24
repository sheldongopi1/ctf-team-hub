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
 */
public record HubState(Integer version, List<CtfEvent> events, List<Player> players, List<Challenge> challenges,
        Map<Long, String> notes, List<Activity> activities, Map<Long, NoteStamp> noteDetails) {

    static final int VERSION = 1;

    /** A state without note details, like an old file. */
    HubState(Integer version, List<CtfEvent> events, List<Player> players, List<Challenge> challenges,
            Map<Long, String> notes, List<Activity> activities) {
        this(version, events, players, challenges, notes, activities, null);
    }
}
