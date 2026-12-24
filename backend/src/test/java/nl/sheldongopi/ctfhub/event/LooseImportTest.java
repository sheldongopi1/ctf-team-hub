package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;

/** Imports that the hub could never have written itself, and a blank name for a timer. */
class LooseImportTest {

    private static final Instant NOW = Instant.parse("2027-01-16T12:30:00Z");

    private final EventStore store = new EventStore(Clock.fixed(NOW, ZoneOffset.UTC));

    private HubState with(List<Player> players, List<Challenge> challenges) {
        return new HubState(1, store.events(), players, challenges, Map.of(), List.of());
    }

    private void refused(HubState state, String message) {
        HubState before = store.exportState();

        assertThatIllegalArgumentException().isThrownBy(() -> store.importState(state)).withMessage(message);

        assertThat(store.exportState()).isEqualTo(before);
    }

    @ParameterizedTest
    @CsvSource({"Ren\u00e9, ren\u00e9", "Maya, ' MAYA '", "Ren\u00e9, Rene\u0301"})
    void theSameNameTwiceIsRefused(String first, String second) {
        String one = first;
        String two = second;

        refused(with(List.of(new Player(one, 1), new Player(two, 1)), List.of()),
                "Player " + two + ": This name is in the file twice.");
    }

    @ParameterizedTest
    @ValueSource(strings = {"a/b", "..", "\u200b\u00a0"})
    void aNameTheApiRefusesIsRefused(String escaped) {
        String name = escaped;

        refused(with(List.of(new Player(name, 1)), List.of()), "Player " + name
                + ": Give the player a name of 1 to 40 characters, without line breaks or slashes and not just dots.");
    }

    @Test
    void anUnsolvedChallengeWithASolveTimeIsRefused() {
        Challenge stray = new Challenge(70, 1, "Stray", Category.WEB, 100, Status.OPEN, null, 1, 0, NOW, false);

        refused(with(store.players(), List.of(stray)), "Challenge Stray: Only a solved challenge has a solve time.");
    }

    @Test
    void theOwnExportStillLoadsAfterASolveIsTakenBack() {
        Challenge solved = store.challenges(1).getFirst();
        store.update(solved.id(), new nl.sheldongopi.ctfhub.challenge.ChallengeUpdate(Status.IN_PROGRESS,
                solved.assignee(), solved.hoursSpent(), false));

        store.importState(store.exportState());

        assertThat(store.challenges(1).getFirst().solvedAt()).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   "})
    void aTimerForABlankNameIsRefusedWithAClearText(String blank) {
        assertThatIllegalArgumentException().isThrownBy(() -> store.startTimer(10, blank, null))
                .withMessage("The player name is empty. Pick a player, or leave it out.");
        assertThat(store.timers(1)).isEmpty();
    }
}
