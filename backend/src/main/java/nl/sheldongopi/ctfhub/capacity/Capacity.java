package nl.sheldongopi.ctfhub.capacity;

import java.util.List;

/**
 * Capacity of one event: one line per player plus the team total.
 *
 * @param team the sum of all players; its name is "Team"
 */
public record Capacity(List<Line> players, Line team) {

    /**
     * @param availableHours hours this player (or the team) has for the event
     * @param spentHours     hours already logged on their challenges, solved ones included
     * @param plannedHours   work still to do on their unsolved challenges: estimate minus hours
     *                       already spent, never below zero
     * @param remainingHours available minus spent; negative when they logged more than they had
     * @param overloaded     true when the planned work does not fit in the remaining hours
     */
    public record Line(String name, double availableHours, double spentHours, double plannedHours,
            double remainingHours, boolean overloaded) {

        /** Hours are doubles, so work that fits exactly must not lose on a rounding error. */
        public static final double ROUNDING = 1e-9;

        static Line of(String name, double available, double spent, double planned) {
            double remaining = available - spent;
            return new Line(name, available, spent, planned, remaining, planned - remaining > ROUNDING);
        }
    }
}
