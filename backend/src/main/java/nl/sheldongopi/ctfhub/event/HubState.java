package nl.sheldongopi.ctfhub.event;

import java.util.List;
import java.util.Map;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.challenge.Challenge;

/**
 * Everything the hub knows, as one file an admin can save and load again, because a restart
 * forgets it. Challenges, notes and activities cover all events.
 *
 * @param version the file format; null when the file does not say
 * @param notes   challenge id to note
 */
public record HubState(Integer version, List<CtfEvent> events, List<Player> players, List<Challenge> challenges,
        Map<Long, String> notes, List<Activity> activities) {

    static final int VERSION = 1;
}
