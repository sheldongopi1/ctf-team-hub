package nl.sheldongopi.ctfhub.event;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.entry;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;
import nl.sheldongopi.ctfhub.challenge.Note;

class EventStoreTest {

    private static final Instant NOW = Instant.parse("2027-01-16T12:30:00Z");

    private final EventStore store = new EventStore(Clock.fixed(NOW, ZoneOffset.UTC));

    @Test
    void theDemoEventIsRunningNow() {
        var live = store.event(EventStore.LIVE_EVENT_ID).orElseThrow();

        assertThat(live.start()).isBefore(NOW);
        assertThat(live.end()).isAfter(NOW);
    }

    @Test
    void demoDataFollowsTheBoardRules() {
        for (var event : store.events()) {
            var challenges = store.challenges(event.id());

            assertThat(challenges).isNotEmpty();
            assertThat(challenges).allSatisfy(c -> assertThat(c.eventId()).isEqualTo(event.id()));
            assertThat(challenges).filteredOn(c -> c.status() == OPEN)
                    .allSatisfy(c -> assertThat(c.assignee()).isNull());
            assertThat(challenges).filteredOn(c -> c.status() == SOLVED)
                    .allSatisfy(c -> assertThat(c.solvedAt()).isBetween(event.start(), event.end()));
            assertThat(challenges).filteredOn(c -> c.status() != SOLVED)
                    .allSatisfy(c -> assertThat(c.solvedAt()).isNull());
        }
    }

    @Test
    void anAddedEventComesLastWithANewIdAndNothingOnIt() {
        var before = store.events();

        CtfEvent added = store.addEvent(new EventDetails("Spring Fling CTF", NOW, NOW.plus(Duration.ofDays(7))));

        assertThat(added.id()).isEqualTo(3);
        assertThat(store.events()).hasSize(3).endsWith(added);
        assertThat(store.event(3)).contains(added);
        assertThat(store.challenges(3)).isEmpty();
        assertThat(store.activity(3)).isEmpty();
        // A list handed out earlier does not change under its reader.
        assertThat(before).hasSize(2);
        assertThat(store.add(3, DETAILS)).isPresent();
        assertThat(store.activity(3)).hasSize(1);
    }

    @Test
    void anEventWithAnImpossiblePeriodIsRejectedAndNotStored() {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> store.addEvent(new EventDetails("X", NOW, NOW)))
                .withMessage("The end must be after the start.");
        assertThatIllegalArgumentException()
                .isThrownBy(() -> store.addEvent(new EventDetails("X", NOW, NOW.plus(Duration.ofDays(7)).plusSeconds(1))))
                .withMessage("An event can last at most 7 days.");

        assertThat(store.events()).hasSize(2);
    }

    @Test
    void anEditedEventKeepsItsPlaceAndItsBoard() {
        var challenges = store.challenges(EventStore.LIVE_EVENT_ID);
        var notes = store.notes(EventStore.LIVE_EVENT_ID);
        var activity = store.activity(EventStore.LIVE_EVENT_ID);
        var details = new EventDetails("Renamed CTF", NOW, NOW.plus(Duration.ofDays(7)));

        CtfEvent edited = store.editEvent(EventStore.LIVE_EVENT_ID, details).orElseThrow();

        assertThat(edited).isEqualTo(
                new CtfEvent(EventStore.LIVE_EVENT_ID, "Renamed CTF", NOW, NOW.plus(Duration.ofDays(7))));
        assertThat(store.events()).hasSize(2).first().isEqualTo(edited);
        assertThat(store.challenges(EventStore.LIVE_EVENT_ID)).isEqualTo(challenges);
        assertThat(store.notes(EventStore.LIVE_EVENT_ID)).isEqualTo(notes);
        assertThat(store.activity(EventStore.LIVE_EVENT_ID)).isEqualTo(activity);
        assertThat(store.editEvent(999, details)).isEmpty();
    }

    @Test
    void anEditWithAnImpossiblePeriodChangesNothing() {
        var before = store.events();

        assertThatIllegalArgumentException()
                .isThrownBy(() -> store.editEvent(1, new EventDetails("X", NOW, NOW)))
                .withMessage("The end must be after the start.");
        assertThatIllegalArgumentException()
                .isThrownBy(() -> store.editEvent(1,
                        new EventDetails("X", NOW, NOW.plus(Duration.ofDays(7)).plusSeconds(1))))
                .withMessage("An event can last at most 7 days.");

        assertThat(store.events()).isEqualTo(before);
    }

    @Test
    void aDeletedEventTakesOnlyItsOwnDataWithIt() {
        // 13 is a challenge of the past event.
        store.setNote(13, "old");
        var liveChallenges = store.challenges(EventStore.LIVE_EVENT_ID);
        var liveNotes = store.notes(EventStore.LIVE_EVENT_ID);
        var liveActivity = store.activity(EventStore.LIVE_EVENT_ID);

        assertThat(store.deleteEvent(EventStore.PAST_EVENT_ID)).isTrue();

        assertThat(store.events()).extracting(CtfEvent::id).containsExactly(EventStore.LIVE_EVENT_ID);
        assertThat(store.challenges(EventStore.PAST_EVENT_ID)).isEmpty();
        assertThat(store.activity(EventStore.PAST_EVENT_ID)).isEmpty();
        // Gone for good, not just hidden: the challenge can no longer be reached.
        assertThat(store.setNote(13, "x")).isEmpty();
        assertThat(store.notes(EventStore.PAST_EVENT_ID)).isEmpty();
        assertThat(store.challenges(EventStore.LIVE_EVENT_ID)).isEqualTo(liveChallenges);
        assertThat(store.notes(EventStore.LIVE_EVENT_ID)).isEqualTo(liveNotes);
        assertThat(store.activity(EventStore.LIVE_EVENT_ID)).isEqualTo(liveActivity);
        assertThat(store.deleteEvent(EventStore.PAST_EVENT_ID)).isFalse();
    }

    @Test
    void theLastEventCannotBeDeleted() {
        store.deleteEvent(EventStore.PAST_EVENT_ID);

        assertThatIllegalArgumentException()
                .isThrownBy(() -> store.deleteEvent(EventStore.LIVE_EVENT_ID))
                .withMessage("The last event cannot be deleted.");

        assertThat(store.events()).hasSize(1);
        assertThat(store.challenges(EventStore.LIVE_EVENT_ID)).hasSize(12);
        // An unknown id stays "not found", also when only one event is left.
        assertThat(store.deleteEvent(999)).isFalse();
    }

    @Test
    void anUpdateIsStoredAndStampedWithTheClock() {
        Challenge open = store.challenges(EventStore.LIVE_EVENT_ID).stream()
                .filter(c -> c.status() == OPEN).findFirst().orElseThrow();

        store.update(open.id(), new ChallengeUpdate(SOLVED, "Maya", 1.5, false));

        Challenge stored = store.challenges(EventStore.LIVE_EVENT_ID).stream()
                .filter(c -> c.id() == open.id()).findFirst().orElseThrow();
        assertThat(stored.status()).isEqualTo(SOLVED);
        assertThat(stored.assignee()).isEqualTo("Maya");
        assertThat(stored.solvedAt()).isEqualTo(NOW);
    }

    @Test
    void anUnknownPlayerIsRejected() {
        assertThatIllegalArgumentException()
                .isThrownBy(() -> store.update(1, new ChallengeUpdate(IN_PROGRESS, "Mallory", 0, false)))
                .withMessageContaining("Mallory");
    }

    @Test
    void anUnknownChallengeGivesEmpty() {
        assertThat(store.update(999, new ChallengeUpdate(OPEN, null, 0, false))).isEmpty();
    }

    private static final ChallengeDetails DETAILS = new ChallengeDetails("New One", Category.WEB, 150, 2);

    @Test
    void anAddedChallengeStartsOpenWithAnIdThatWasNeverUsed() {
        // 16 is the highest demo id; deleting it must not free the number.
        assertThat(store.delete(16)).isTrue();

        Challenge added = store.add(EventStore.LIVE_EVENT_ID, DETAILS).orElseThrow();

        assertThat(added).isEqualTo(new Challenge(17, EventStore.LIVE_EVENT_ID, "New One", Category.WEB, 150,
                OPEN, null, 2, 0, null, false));
        assertThat(store.challenges(EventStore.LIVE_EVENT_ID)).contains(added);
        assertThat(store.add(999, DETAILS)).isEmpty();
    }

    @Test
    void editingDetailsKeepsTheProgress() {
        Challenge before = store.challenges(EventStore.LIVE_EVENT_ID).getFirst();

        Challenge edited = store.edit(before.id(), DETAILS).orElseThrow();

        assertThat(edited).isEqualTo(new Challenge(before.id(), before.eventId(), "New One", Category.WEB, 150,
                before.status(), before.assignee(), 2, before.hoursSpent(), before.solvedAt(),
                before.firstBlood()));
        assertThat(store.challenges(EventStore.LIVE_EVENT_ID).getFirst()).isEqualTo(edited);
        assertThat(store.edit(999, DETAILS)).isEmpty();
    }

    @Test
    void aDeletedChallengeIsGone() {
        assertThat(store.delete(1)).isTrue();

        assertThat(store.challenges(EventStore.LIVE_EVENT_ID)).noneMatch(c -> c.id() == 1);
        assertThat(store.delete(1)).isFalse();
    }

    @Test
    void availableHoursCanBeChangedAndAssigningStillWorks() {
        assertThat(store.setAvailableHours("Maya", 9)).contains(new Player("Maya", 9));

        assertThat(store.players()).extracting(Player::name).containsExactly("Sheldon", "Maya", "Jax", "Noor");
        assertThat(store.players()).contains(new Player("Maya", 9));
        assertThat(store.update(10, new ChallengeUpdate(IN_PROGRESS, "Maya", 0, false))).isPresent();
        assertThat(store.setAvailableHours("Mallory", 9)).isEmpty();
    }

    @Test
    void aNoteIsStoredTrimmed() {
        assertThat(store.setNote(1, "  see notes.txt \n")).contains(new Note(1, "see notes.txt"));

        assertThat(store.notes(EventStore.LIVE_EVENT_ID)).containsEntry(1L, "see notes.txt");
        assertThat(store.setNote(999, "x")).isEmpty();
    }

    @Test
    void aBlankNoteClearsIt() {
        assertThat(store.setNote(8, " \n ")).contains(new Note(8, ""));

        assertThat(store.notes(EventStore.LIVE_EVENT_ID)).containsOnlyKeys(9L);
    }

    @Test
    void deletingAChallengeRemovesItsNote() {
        store.delete(8);

        assertThat(store.notes(EventStore.LIVE_EVENT_ID)).containsOnlyKeys(9L);
        assertThat(store.setNote(8, "x")).isEmpty();
    }

    @Test
    void notesOfAnotherEventAreNotReturned() {
        // 13 is a challenge of the past event.
        store.setNote(13, "old");

        assertThat(store.notes(EventStore.LIVE_EVENT_ID)).containsOnlyKeys(8L, 9L);
        assertThat(store.notes(EventStore.PAST_EVENT_ID)).containsExactly(entry(13L, "old"));
    }
}
