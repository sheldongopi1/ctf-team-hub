package nl.sheldongopi.ctfhub.game;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.SOLVED;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.event.EventStore;
import nl.sheldongopi.ctfhub.event.Player;
import nl.sheldongopi.ctfhub.game.Game.Badge;
import nl.sheldongopi.ctfhub.game.Game.BadgeInfo;
import nl.sheldongopi.ctfhub.game.Game.Milestone;
import nl.sheldongopi.ctfhub.game.Game.PlayerScore;

/**
 * Turns the board into XP, levels, badges and team milestones. It only rewards solving:
 * hours logged give no XP, because that would reward typing in big numbers.
 */
@Service
public class GameService {

    public static final int XP_PER_LEVEL = 200;
    public static final int FIRST_BLOOD_BONUS = 100;
    static final List<Integer> MILESTONE_PERCENTS = List.of(25, 50, 75, 100);

    private final EventStore store;

    public GameService(EventStore store) {
        this.store = store;
    }

    public Game forEvent(long eventId) {
        return calculate(store.players(), store.challenges(eventId), store.activity(eventId));
    }

    /** The calculation itself, without Spring or the store, so it is easy to test. */
    static Game calculate(List<Player> players, List<Challenge> challenges, List<Activity> activities) {
        List<Challenge> solved = challenges.stream().filter(c -> c.status() == SOLVED).toList();
        // The board only shows the current status, so who got something unstuck comes from the log.
        Set<String> unstuckers = activities.stream()
                .filter(a -> a.kind() == Activity.Kind.UNSTUCK && a.player() != null)
                .map(Activity::player)
                .collect(Collectors.toSet());
        return new Game(leaderboard(players, solved, unstuckers), milestones(challenges, solved));
    }

    private static List<PlayerScore> leaderboard(List<Player> players, List<Challenge> solved,
            Set<String> unstuckers) {
        record Row(String name, int xp, List<Challenge> mine) {
        }
        List<Row> rows = players.stream().map(player -> {
            List<Challenge> mine = solved.stream().filter(c -> player.name().equals(c.assignee())).toList();
            int xp = mine.stream().mapToInt(c -> c.points() + (c.firstBlood() ? FIRST_BLOOD_BONUS : 0)).sum();
            return new Row(player.name(), xp, mine);
        }).sorted(Comparator.comparingInt(Row::xp).reversed().thenComparing(Row::name)).toList();

        List<PlayerScore> scores = new ArrayList<>();
        for (int i = 0; i < rows.size(); i++) {
            Row row = rows.get(i);
            // The same XP as the player above means the same rank.
            int rank = i > 0 && rows.get(i - 1).xp() == row.xp() ? scores.get(i - 1).rank() : i + 1;
            scores.add(new PlayerScore(rank, row.name(), row.xp(), 1 + row.xp() / XP_PER_LEVEL,
                    row.xp() % XP_PER_LEVEL, XP_PER_LEVEL, row.mine().size(),
                    (int) row.mine().stream().filter(Challenge::firstBlood).count(), badges(row.mine(), unstuckers.contains(row.name()))));
        }
        return scores;
    }

    private static List<BadgeInfo> badges(List<Challenge> mine, boolean unstuck) {
        Map<Category, Long> perCategory = mine.stream()
                .collect(Collectors.groupingBy(Challenge::category, Collectors.counting()));
        List<Badge> badges = new ArrayList<>();
        if (mine.stream().anyMatch(Challenge::firstBlood)) {
            badges.add(Badge.FIRST_BLOOD);
        }
        // Zero hours means nobody logged time, which says nothing about speed.
        if (mine.stream().anyMatch(c -> c.hoursSpent() > 0 && c.hoursSpent() < c.estimateHours())) {
            badges.add(Badge.SPEEDRUNNER);
        }
        if (perCategory.values().stream().anyMatch(count -> count >= 2)) {
            badges.add(Badge.SPECIALIST);
        }
        if (perCategory.size() >= 3) {
            badges.add(Badge.ALL_ROUNDER);
        }
        if (unstuck) {
            badges.add(Badge.UNSTUCK);
        }
        return badges.stream().map(BadgeInfo::of).toList();
    }

    private static List<Milestone> milestones(List<Challenge> challenges, List<Challenge> solved) {
        int total = challenges.stream().mapToInt(Challenge::points).sum();
        List<Challenge> inSolveOrder = solved.stream().sorted(Comparator.comparing(Challenge::solvedAt)).toList();

        return MILESTONE_PERCENTS.stream().map(percent -> {
            // Round up, so 25% of 650 points needs 163 points and not 162.
            int needed = (int) Math.ceil(total * percent / 100.0);
            int running = 0;
            Instant reachedAt = null;
            for (Challenge c : inSolveOrder) {
                running += c.points();
                if (total > 0 && running >= needed) {
                    reachedAt = c.solvedAt();
                    break;
                }
            }
            return new Milestone(percent, needed, reachedAt != null, reachedAt);
        }).toList();
    }
}
