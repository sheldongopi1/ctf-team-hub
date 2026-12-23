package nl.sheldongopi.ctfhub.game;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Category.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.event.Player;
import nl.sheldongopi.ctfhub.game.Game.BadgeInfo;
import nl.sheldongopi.ctfhub.game.Game.Milestone;
import nl.sheldongopi.ctfhub.game.Game.PlayerScore;

class GameServiceTest {

    private static final Instant START = Instant.parse("2027-01-16T09:00:00Z");
    private static final List<Player> PLAYERS = List.of(new Player("Sheldon", 10), new Player("Maya", 8),
            new Player("Jax", 6));

    private long nextId = 1;

    /** A solved challenge: estimate 2 hours, spent as given, solved the given number of hours in. */
    private Challenge solved(String who, Category category, int points, double spent, int hourSolved,
            boolean firstBlood) {
        return new Challenge(nextId++, 1, "c", category, points, Status.SOLVED, who, 2, spent,
                START.plusSeconds(hourSolved * 3600L), firstBlood);
    }

    private Challenge open(int points) {
        return new Challenge(nextId++, 1, "c", MISC, points, Status.OPEN, null, 2, 0, null, false);
    }

    private static PlayerScore scoreOf(Game game, String name) {
        return game.leaderboard().stream().filter(s -> s.name().equals(name)).findFirst().orElseThrow();
    }

    private static List<String> badgesOf(Game game, String name) {
        return scoreOf(game, name).badges().stream().map(BadgeInfo::code).toList();
    }

    @Test
    void xpIsSolvedPointsPlusAFirstBloodBonusAndUnsolvedWorkGivesNothing() {
        var inProgress = new Challenge(99, 1, "c", WEB, 500, Status.IN_PROGRESS, "Sheldon", 2, 9, null, false);
        var game = GameService.calculate(PLAYERS,
                List.of(solved("Sheldon", WEB, 100, 2, 1, false), solved("Sheldon", CRYPTO, 50, 2, 2, true), inProgress), List.of());

        PlayerScore sheldon = scoreOf(game, "Sheldon");
        assertThat(sheldon.xp()).isEqualTo(100 + 50 + GameService.FIRST_BLOOD_BONUS);
        assertThat(sheldon.solves()).isEqualTo(2);
        assertThat(sheldon.firstBloods()).isEqualTo(1);
    }

    @Test
    void aLevelIsGainedEveryTwoHundredXp() {
        var game = GameService.calculate(PLAYERS, List.of(solved("Sheldon", WEB, 199, 2, 1, false),
                solved("Maya", WEB, 200, 2, 2, false), solved("Jax", WEB, 450, 2, 3, false)), List.of());

        assertThat(scoreOf(game, "Sheldon")).extracting(PlayerScore::level, PlayerScore::xpIntoLevel).containsExactly(1, 199);
        assertThat(scoreOf(game, "Maya")).extracting(PlayerScore::level, PlayerScore::xpIntoLevel).containsExactly(2, 0);
        assertThat(scoreOf(game, "Jax")).extracting(PlayerScore::level, PlayerScore::xpIntoLevel).containsExactly(3, 50);
    }

    @Test
    void theLeaderboardIsSortedByXpAndEqualXpSharesARank() {
        var game = GameService.calculate(PLAYERS, List.of(solved("Maya", WEB, 300, 2, 1, false),
                solved("Sheldon", WEB, 100, 2, 2, false), solved("Jax", WEB, 100, 2, 3, false)), List.of());

        assertThat(game.leaderboard()).extracting(PlayerScore::name).containsExactly("Maya", "Jax", "Sheldon");
        assertThat(game.leaderboard()).extracting(PlayerScore::rank).containsExactly(1, 2, 2);
    }

    @Test
    void aPlayerWithoutSolvesIsStillOnTheBoardAtLevelOne() {
        var game = GameService.calculate(PLAYERS, List.of(open(100)), List.of());

        assertThat(game.leaderboard()).hasSize(3).allSatisfy(score -> {
            assertThat(score.xp()).isZero();
            assertThat(score.level()).isEqualTo(1);
            assertThat(score.rank()).isEqualTo(1);
            assertThat(score.badges()).isEmpty();
        });
    }

    @Test
    void badgesAreEarnedFromTheBoard() {
        var game = GameService.calculate(PLAYERS, List.of(
                // Sheldon: first blood, and three categories
                solved("Sheldon", WEB, 100, 2, 1, true), solved("Sheldon", CRYPTO, 100, 2, 2, false),
                solved("Sheldon", PWN, 100, 3, 3, false),
                // Maya: faster than the 2 hour estimate, and two solves in one category
                solved("Maya", MISC, 100, 1.5, 4, false), solved("Maya", MISC, 100, 2, 5, false),
                // Jax: logged no time at all, which is not a speedrun
                solved("Jax", WEB, 100, 0, 6, false)), List.of());

        assertThat(badgesOf(game, "Sheldon")).containsExactly("FIRST_BLOOD", "ALL_ROUNDER");
        assertThat(badgesOf(game, "Maya")).containsExactly("SPEEDRUNNER", "SPECIALIST");
        assertThat(badgesOf(game, "Jax")).isEmpty();
    }

    private static Activity entry(Activity.Kind kind, String player) {
        return new Activity(1, 1, START, kind, 1, "c", player, "text");
    }

    @Test
    void gettingSomethingUnstuckEarnsABadgeFromTheLog() {
        var game = GameService.calculate(PLAYERS, List.of(solved("Maya", WEB, 100, 1, 1, false)),
                List.of(entry(Activity.Kind.UNSTUCK, "Maya"), entry(Activity.Kind.STUCK, "Jax"),
                        entry(Activity.Kind.UNSTUCK, "Mallory"), entry(Activity.Kind.UNSTUCK, null)));

        assertThat(badgesOf(game, "Maya")).containsExactly("SPEEDRUNNER", "UNSTUCK");
        assertThat(badgesOf(game, "Jax")).isEmpty();
        assertThat(badgesOf(game, "Sheldon")).isEmpty();
        assertThat(game.leaderboard()).hasSize(3);
    }

    @Test
    void milestonesAreReachedInSolveOrderAndRoundedUp() {
        // 650 points in total: 25% needs 163 points, 50% needs 325.
        var game = GameService.calculate(PLAYERS, List.of(solved("Maya", WEB, 200, 2, 5, false),
                solved("Sheldon", WEB, 100, 2, 1, false), solved("Jax", WEB, 50, 2, 8, false), open(300)), List.of());

        assertThat(game.milestones()).extracting(Milestone::percent).containsExactly(25, 50, 75, 100);
        assertThat(game.milestones()).extracting(Milestone::points).containsExactly(163, 325, 488, 650);
        assertThat(game.milestones()).extracting(Milestone::reached).containsExactly(true, true, false, false);
        // 100 points after one hour is not enough; the 200 points at hour five pass 25%.
        assertThat(game.milestones().get(0).reachedAt()).isEqualTo(START.plusSeconds(5 * 3600));
        assertThat(game.milestones().get(1).reachedAt()).isEqualTo(START.plusSeconds(8 * 3600));
    }

    @Test
    void anEventWithoutPointsReachesNothing() {
        var game = GameService.calculate(PLAYERS, List.of(), List.of());

        assertThat(game.milestones()).allSatisfy(m -> assertThat(m.reached()).isFalse());
    }
}
