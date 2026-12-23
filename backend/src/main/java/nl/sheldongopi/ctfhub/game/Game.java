package nl.sheldongopi.ctfhub.game;

import java.time.Instant;
import java.util.List;

/**
 * The game layer of one event: who earned what, and how far the team is. Everything here is
 * worked out from the board and its activity log, so no scores are stored.
 */
public record Game(List<PlayerScore> leaderboard, List<Milestone> milestones) {

    /**
     * @param rank          1 is the most XP; players with the same XP share a rank
     * @param xp            points of the challenges this player solved, plus the first blood bonus
     * @param level         starts at 1 and goes up every {@link GameService#XP_PER_LEVEL} XP
     * @param xpIntoLevel   XP earned inside the current level, for the progress bar
     * @param xpForNextLevel XP needed inside the current level to reach the next one
     */
    public record PlayerScore(int rank, String name, int xp, int level, int xpIntoLevel, int xpForNextLevel,
            int solves, int firstBloods, List<BadgeInfo> badges) {
    }

    /** A badge as the UI shows it. */
    public record BadgeInfo(String code, String title, String description) {

        static BadgeInfo of(Badge badge) {
            return new BadgeInfo(badge.name(), badge.title, badge.description);
        }
    }

    public enum Badge {
        FIRST_BLOOD("First Blood", "Solved a challenge before every other team"),
        SPEEDRUNNER("Speedrunner", "Solved a challenge in less time than estimated"),
        SPECIALIST("Specialist", "Solved two or more challenges in one category"),
        ALL_ROUNDER("All-rounder", "Solved challenges in three or more categories"),
        UNSTUCK("Unstuck", "Got a stuck challenge moving again");

        final String title;
        final String description;

        Badge(String title, String description) {
            this.title = title;
            this.description = description;
        }
    }

    /**
     * A share of the event's points that the whole team works towards.
     *
     * @param points    how many points the team needs for it
     * @param reachedAt when the team got there; null while not reached
     */
    public record Milestone(int percent, int points, boolean reached, Instant reachedAt) {
    }
}
