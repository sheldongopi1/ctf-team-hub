package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.assertThatNullPointerException;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;

class HubStateStoreTest {

    private static final Instant NOW = Instant.parse("2027-01-16T12:30:00Z");
    private static final CtfEvent EVENT = new CtfEvent(40, "Loaded CTF", NOW, NOW.plus(Duration.ofHours(8)));
    private static final Player PLAYER = new Player("Robin", 5);
    private static final ChallengeDetails DETAILS = new ChallengeDetails("New one", Category.WEB, 100, 1);

    private final EventStore store = newStore();

    private static EventStore newStore() {
        return new EventStore(Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private static Challenge challenge(long id, long eventId) {
        return new Challenge(id, eventId, "Loaded one", Category.PWN, 200, Challenge.Status.OPEN, null, 2, 0, null,
                false);
    }

    private static Activity entry(long id, long eventId, long challengeId) {
        return new Activity(id, eventId, NOW, Activity.Kind.ADDED, challengeId, "Loaded one", null, "added");
    }

    private static HubState state(List<CtfEvent> events, List<Player> players, List<Challenge> challenges) {
        return new HubState(1, events, players, challenges, null, null);
    }

    @Test
    void theExportCoversEveryEvent() {
        HubState exported = store.exportState();

        assertThat(exported.version()).isEqualTo(1);
        assertThat(exported.events()).isEqualTo(store.events());
        assertThat(exported.players()).isEqualTo(store.players());
        assertThat(exported.challenges()).hasSize(16);
        assertThat(exported.notes()).containsOnlyKeys(8L, 9L);
        assertThat(exported.activities()).extracting(Activity::eventId).contains(1L, 2L);
    }

    @Test
    void aLoadedExportGivesTheSameState() {
        // With history of a deleted challenge, which must survive the round trip too.
        store.delete(10);
        HubState exported = store.exportState();

        EventStore other = newStore();
        other.addEvent(new EventDetails("Gone after the load", NOW, NOW.plusSeconds(60)));
        other.importState(exported);

        assertThat(other.exportState()).isEqualTo(exported);
    }

    @Test
    void aLoadReplacesEverything() {
        store.importState(state(List.of(EVENT), List.of(PLAYER), null));

        assertThat(store.events()).containsExactly(EVENT);
        assertThat(store.players()).containsExactly(PLAYER);
        assertThat(store.exportState().challenges()).isEmpty();
        assertThat(store.exportState().notes()).isEmpty();
        assertThat(store.exportState().activities()).isEmpty();
    }

    @Test
    void idsGoOnAfterTheHighestLoadedOnes() {
        store.importState(new HubState(1, List.of(EVENT), List.of(PLAYER), List.of(challenge(70, 40)), Map.of(),
                List.of(entry(90, 40, 70))));

        assertThat(store.add(40, DETAILS).orElseThrow().id()).isEqualTo(71);
        assertThat(store.activity(40)).extracting(Activity::id).containsExactly(91L, 90L);
        assertThat(store.addEvent(new EventDetails("Next", NOW, NOW.plusSeconds(60))).id()).isEqualTo(41);
    }

    @Test
    void theIdOfADeletedChallengeIsNotUsedAgain() {
        long deleted = store.add(1, DETAILS).orElseThrow().id();
        store.delete(deleted);
        EventStore other = newStore();

        other.importState(store.exportState());

        assertThat(other.add(1, DETAILS).orElseThrow().id()).isGreaterThan(deleted);
    }

    @Test
    void orphanNotesAndActivitiesAreDropped() {
        store.importState(new HubState(1, List.of(EVENT), List.of(PLAYER), List.of(challenge(70, 40)),
                Map.of(70L, "kept", 8L, "dropped"), List.of(entry(1, 40, 70), entry(2, 1, 70))));

        assertThat(store.exportState().notes()).containsOnly(Map.entry(70L, "kept"));
        assertThat(store.exportState().activities()).containsExactly(entry(1, 40, 70));
    }

    @Test
    void aFileWithAMissingFieldChangesNothing() {
        List<CtfEvent> events = List.of(EVENT);
        List<Player> players = List.of(PLAYER);
        String damaged = "The file is damaged: an entry misses a field.";
        refused(state(List.of(new CtfEvent(40, "No end", NOW, null)), players, null), damaged);
        refused(state(events, List.of(new Player(" ", 4)), null), damaged);
        refused(state(events, players,
                List.of(new Challenge(1, 40, null, Category.WEB, 100, Challenge.Status.OPEN, null, 1, 0, null,
                        false))),
                damaged);
        // This one used to fail halfway, after the old state was already cleared.
        refused(new HubState(1, events, players, null, null,
                List.of(new Activity(1, 40, null, Activity.Kind.ADDED, 70, "Loaded one", null, "text"))), damaged);
    }

    @Test
    void aRefusedFileChangesNothing() {
        List<CtfEvent> events = List.of(EVENT);
        List<Player> players = List.of(PLAYER);
        refused(new HubState(2, events, players, null, null, null),
                "This file has version 2, this hub reads version 1.");
        refused(new HubState(null, events, players, null, null, null),
                "This file has no version, this hub reads version 1.");
        refused(state(null, players, null), "The file must contain at least one event.");
        refused(state(List.of(), players, null), "The file must contain at least one event.");
        refused(state(events, null, null), "The file must contain at least one player.");
        refused(state(events, List.of(), null), "The file must contain at least one player.");
        refused(state(events, players, List.of(challenge(1, 40), challenge(2, 99))),
                "Challenge Loaded one belongs to an event that is not in the file.");
        refused(state(List.of(EVENT, EVENT), players, null), "The file contains the same id twice.");
        refused(state(events, players, List.of(challenge(1, 40), challenge(1, 40))),
                "The file contains the same id twice.");
    }

    @Test
    void anEmptyEntryInAListChangesNothing() {
        HubState before = store.exportState();
        var withGap = new ArrayList<>(Arrays.asList(entry(1, 40, 1), null));

        assertThatNullPointerException().isThrownBy(() -> store.importState(
                new HubState(1, List.of(EVENT), List.of(PLAYER), null, null, withGap)));

        assertThat(store.exportState()).isEqualTo(before);
    }

    private void refused(HubState state, String message) {
        HubState before = store.exportState();

        assertThatIllegalArgumentException().isThrownBy(() -> store.importState(state)).withMessage(message);

        assertThat(store.exportState()).isEqualTo(before);
    }
}
