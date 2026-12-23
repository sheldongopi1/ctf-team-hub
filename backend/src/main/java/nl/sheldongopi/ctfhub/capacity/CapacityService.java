package nl.sheldongopi.ctfhub.capacity;

import java.util.List;

import org.springframework.stereotype.Service;

import nl.sheldongopi.ctfhub.capacity.Capacity.Line;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.event.EventStore;
import nl.sheldongopi.ctfhub.event.Player;

/** Works out planned versus remaining hours. The board UI and the assistant both read it here. */
@Service
public class CapacityService {

    private final EventStore store;

    public CapacityService(EventStore store) {
        this.store = store;
    }

    public Capacity forEvent(long eventId) {
        return calculate(store.players(), store.challenges(eventId));
    }

    /** The calculation itself, without Spring or the store, so it is easy to test. */
    static Capacity calculate(List<Player> players, List<Challenge> challenges) {
        List<Line> lines = players.stream().map(player -> {
            List<Challenge> mine = challenges.stream().filter(c -> player.name().equals(c.assignee())).toList();
            double spent = mine.stream().mapToDouble(Challenge::hoursSpent).sum();
            double planned = mine.stream()
                    .filter(c -> c.status() != Challenge.Status.SOLVED)
                    .mapToDouble(c -> Math.max(c.estimateHours() - c.hoursSpent(), 0))
                    .sum();
            return Line.of(player.name(), player.availableHours(), spent, planned);
        }).toList();

        Line team = Line.of("Team",
                lines.stream().mapToDouble(Line::availableHours).sum(),
                lines.stream().mapToDouble(Line::spentHours).sum(),
                lines.stream().mapToDouble(Line::plannedHours).sum());
        return new Capacity(lines, team);
    }
}
