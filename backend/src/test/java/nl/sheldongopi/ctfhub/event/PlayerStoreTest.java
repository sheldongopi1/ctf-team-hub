package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.tuple;

import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.activity.Activity.Kind;
import nl.sheldongopi.ctfhub.capacity.Capacity;
import nl.sheldongopi.ctfhub.capacity.CapacityService;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;
import nl.sheldongopi.ctfhub.game.Game;
import nl.sheldongopi.ctfhub.game.Game.PlayerScore;
import nl.sheldongopi.ctfhub.game.GameService;
import nl.sheldongopi.ctfhub.progress.ProgressService;

/**
 * Adding, renaming and removing players. In the demo data Noor solved Packet Soup (3), works on
 * Log Jam (7), is stuck on Padding Oracle (8), wrote its note, and is stuck on Tiny Overflow (16)
 * in the past event.
 */
class PlayerStoreTest {

    private static final Clock CLOCK = Clock.fixed(Instant.parse("2027-01-16T12:30:00Z"), ZoneOffset.UTC);

    private final EventStore store = new EventStore(CLOCK);

    private Challenge challenge(EventStore from, long id) {
        return from.exportState().challenges().stream().filter(c -> c.id() == id).findFirst().orElseThrow();
    }

    private Challenge challenge(long id) {
        return challenge(store, id);
    }

    /** Gives Noor a reference of every kind, and the Unstuck badge, which comes from the log. */
    private void busyNoor() {
        store.update(8, new ChallengeUpdate(Status.IN_PROGRESS, "Noor", 5, false));
        store.update(8, new ChallengeUpdate(Status.STUCK, "Noor", 5, false));
        store.startTimer(7, "Noor", null);
        // On a challenge of somebody else.
        store.startTimer(5, "Noor", null);
        store.startTimer(6, "Maya", null);
        store.setPin(1, "Pinned", "Noor");
    }

    private static void refused(Runnable change, String reason) {
        assertThatIllegalArgumentException().isThrownBy(change::run).withMessage(reason);
    }

    @Test
    void anAddedPlayerCanTakeAChallenge() {
        assertThat(store.addPlayer("Robin", 4)).isEqualTo(new Player("Robin", 4));

        assertThat(store.players()).last().isEqualTo(new Player("Robin", 4));
        assertThat(store.update(10, new ChallengeUpdate(Status.IN_PROGRESS, "Robin", 0, false))).isPresent();
    }

    @Test
    void aTakenNameIsRefusedIgnoringCase() {
        refused(() -> store.addPlayer("maya", 4), "Maya is already a player.");
        refused(() -> store.renamePlayer("Noor", "MAYA"), "Maya is already a player.");
        assertThat(store.players()).extracting(Player::name).containsExactly("Sheldon", "Maya", "Jax", "Noor");
    }

    @Test
    void theTeamHasAtMostHundredPlayers() {
        for (int i = store.players().size(); i < 100; i++) {
            store.addPlayer("Player " + i, 1);
        }

        refused(() -> store.addPlayer("One more", 1), "The team can have at most 100 players.");
        assertThat(store.players()).hasSize(100);
    }

    @Test
    void aRenameReachesEveryReference() {
        busyNoor();
        List<String> sentences = store.activity(1).stream().map(Activity::text).toList();

        assertThat(store.renamePlayer("Noor", "Robin")).contains(new Player("Robin", 12));

        HubState after = store.exportState();
        assertThat(after.players()).extracting(Player::name).containsExactly("Sheldon", "Maya", "Jax", "Robin");
        assertThat(List.of(3L, 7L, 8L, 16L)).allSatisfy(id -> assertThat(challenge(id).assignee()).isEqualTo("Robin"));
        assertThat(after.timers().get(7L).player()).isEqualTo("Robin");
        assertThat(after.timers().get(5L).player()).isEqualTo("Robin");
        assertThat(after.timers().get(6L).player()).isEqualTo("Maya");
        assertThat(after.pins().get(1L).author()).isEqualTo("Robin");
        assertThat(after.noteDetails().get(8L).author()).isEqualTo("Robin");
        assertThat(after.formerPlayers()).isEmpty();
        // The log still says what was written at the time, in the same order.
        assertThat(after.activities()).extracting(Activity::player).contains("Robin").doesNotContain("Noor");
        assertThat(store.activity(1)).extracting(Activity::text).isEqualTo(sentences).anyMatch(t -> t.contains("Noor"));
        // Nothing but the names differs.
        store.renamePlayer("Robin", "Noor");
        store.renamePlayer("Noor", "Robin");
        assertThat(store.exportState()).isEqualTo(after);
    }

    @Test
    void aRenamedPlayerKeepsTheSameFigures() {
        busyNoor();
        CapacityService capacity = new CapacityService(store);
        GameService games = new GameService(store);
        // Maya has the first blood of the live event, Noor the badge that comes from the log.
        for (String name : List.of("Maya", "Noor")) {
            for (long event : List.of(1L, 2L)) {
                Capacity.Line line = line(capacity, event, name);
                PlayerScore score = score(games, event, name);
                Capacity.Line team = capacity.forEvent(event).team();
                List<Game.Milestone> milestones = games.forEvent(event).milestones();

                store.renamePlayer(name, "Robin");

                assertThat(line(capacity, event, "Robin")).usingRecursiveComparison().ignoringFields("name")
                        .isEqualTo(line);
                assertThat(score(games, event, "Robin")).usingRecursiveComparison().ignoringFields("name")
                        .isEqualTo(score);
                assertThat(capacity.forEvent(event).team()).isEqualTo(team);
                assertThat(games.forEvent(event).milestones()).isEqualTo(milestones);
                store.renamePlayer("Robin", name);
            }
        }
        assertThat(score(games, 1, "Maya").firstBloods()).isEqualTo(1);
        assertThat(score(games, 1, "Noor").badges()).extracting(Game.BadgeInfo::code).contains("UNSTUCK");
    }

    private static Capacity.Line line(CapacityService capacity, long event, String name) {
        return capacity.forEvent(event).players().stream().filter(l -> l.name().equals(name)).findFirst().orElseThrow();
    }

    private static PlayerScore score(GameService games, long event, String name) {
        return games.forEvent(event).leaderboard().stream().filter(s -> s.name().equals(name)).findFirst()
                .orElseThrow();
    }

    @Test
    void aRenameMayOnlyChangeTheCase() {
        assertThat(store.renamePlayer("Noor", "NOOR")).contains(new Player("NOOR", 12));
        assertThat(challenge(3).assignee()).isEqualTo("NOOR");
    }

    @Test
    void aRenameCannotTakeOverTheHistoryOfARemovedPlayer() {
        store.removePlayer("Noor");

        refused(() -> store.renamePlayer("Maya", "noor"),
                "noor is a removed player who is still in the history. Pick another name.");
        // Coming back is something else: the solve is theirs again.
        store.addPlayer("Noor", 3);
        assertThat(score(new GameService(store), 1, "Noor").solves()).isEqualTo(1);
    }

    @Test
    void removingAPlayerFreesTheirWorkInEveryEvent() {
        busyNoor();

        assertThat(store.removePlayer("Noor")).contains(new PlayerRemoval(3, 2));

        assertThat(store.players()).extracting(Player::name).containsExactly("Sheldon", "Maya", "Jax");
        assertThat(challenge(7)).extracting(Challenge::status, Challenge::assignee, Challenge::hoursSpent)
                .containsExactly(Status.OPEN, null, 0.5);
        assertThat(challenge(8)).extracting(Challenge::status, Challenge::assignee, Challenge::hoursSpent)
                .containsExactly(Status.STUCK, null, 5.0);
        assertThat(challenge(16)).extracting(Challenge::status, Challenge::assignee, Challenge::hoursSpent)
                .containsExactly(Status.STUCK, null, 6.0);
        // Baby RSA is Sheldon's; only Noor's timer on it stops.
        assertThat(challenge(5)).extracting(Challenge::assignee, Challenge::hoursSpent).containsExactly("Sheldon", 2.0);
        assertThat(store.timers(1)).containsOnlyKeys(6L);
        assertThat(store.activity(1).stream().limit(2)).extracting(Activity::kind, Activity::challengeId)
                .containsExactly(tuple(Kind.UNASSIGNED, 8L),
                        tuple(Kind.REOPENED, 7L));
    }

    @Test
    void solvesScoresAndHistoryKeepTheNameOfARemovedPlayer() {
        busyNoor();
        ProgressService progress = new ProgressService(store, CLOCK);
        GameService games = new GameService(store);
        var points = progress.forEvent(1);
        var milestones = games.forEvent(1).milestones();
        Challenge solved = challenge(3);
        List<Activity> log = store.activity(1);

        store.removePlayer("Noor");

        assertThat(challenge(3)).isEqualTo(solved);
        assertThat(progress.forEvent(1)).isEqualTo(points);
        assertThat(games.forEvent(1).milestones()).isEqualTo(milestones);
        assertThat(games.forEvent(1).leaderboard()).extracting(PlayerScore::name).doesNotContain("Noor");
        assertThat(store.activity(1)).containsAll(log);
        assertThat(store.noteDetails(1).get(8L).author()).isEqualTo("Noor");
        assertThat(store.pin(1).orElseThrow().author()).isEqualTo("Noor");
    }

    @Test
    void aSolveOfARemovedPlayerCanStillBeCorrected() {
        store.removePlayer("Noor");

        assertThat(store.update(3, new ChallengeUpdate(Status.SOLVED, "Noor", 4, true)).orElseThrow().hoursSpent())
                .isEqualTo(4);
        refused(() -> store.update(3, new ChallengeUpdate(Status.IN_PROGRESS, "Noor", 4, false)),
                "Unknown player: Noor");
        refused(() -> store.update(4, new ChallengeUpdate(Status.SOLVED, "Noor", 4, false)), "Unknown player: Noor");
        assertThat(store.update(3, new ChallengeUpdate(Status.OPEN, null, 4, false))).isPresent();
    }

    @Test
    void theLastPlayerStays() {
        Stream.of("Sheldon", "Maya", "Jax").forEach(store::removePlayer);

        refused(() -> store.removePlayer("Noor"),
                "The last player cannot be removed. Add or rename a player instead.");
        assertThat(store.players()).hasSize(1);
    }

    @Test
    void anUnknownPlayerChangesNothing() {
        HubState before = store.exportState();

        assertThat(store.renamePlayer("Mallory", "Robin")).isEmpty();
        assertThat(store.removePlayer("Mallory")).isEmpty();
        assertThat(store.exportState()).isEqualTo(before);
    }

    @Test
    void theHubStartsAgainWithTheStateAfterTheseChanges(@TempDir Path folder) {
        String file = folder.resolve("hub-state.json").toString();
        EventStore first = new EventStore(CLOCK, file);
        first.addPlayer("Robin", 4);
        first.renamePlayer("Maya", "Mia");
        first.setPin(1, "Pinned", "Noor");
        first.startTimer(7, "Noor", null);
        first.removePlayer("Noor");
        first.removePlayer("Jax");

        EventStore second = new EventStore(CLOCK, file);

        assertThat(second.stateStatus().lastError()).isNull();
        assertThat(second.exportState()).isEqualTo(first.exportState());
        assertThat(second.exportState().formerPlayers()).containsExactly("Jax", "Noor");
        assertThat(challenge(second, 3).assignee()).isEqualTo("Noor");
    }

    @Test
    void aFileMayNameAFormerPlayerOnlyInItsHistory() {
        HubState demo = store.exportState();
        List<Player> others = demo.players().stream().filter(p -> !p.name().equals("Noor")).toList();

        // Noor still has unfinished work in it.
        refused(() -> store.importState(new HubState(1, demo.events(), others, demo.challenges(), Map.of(), List.of(),
                null, null, null, List.of("Noor"))), "Challenge Log Jam: Unknown player: Noor");
        // Without the list the name on a solve is as unknown as before.
        refused(() -> store.importState(new HubState(1, demo.events(), others, List.of(challenge(3)), Map.of(),
                List.of())), "Challenge Packet Soup: Unknown player: Noor");
        refused(() -> store.importState(new HubState(1, demo.events(), others, List.of(), Map.of(), List.of(),
                null, null, null, List.of("n".repeat(41)))),
                "Player " + "n".repeat(41) + ": A player name has at most 40 characters.");
    }
}
