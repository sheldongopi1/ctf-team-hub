package nl.sheldongopi.ctfhub.event;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.activity.Activity.Kind;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;

class ActivityLogTest {

    private static final Instant NOW = Instant.parse("2027-01-16T12:30:00Z");
    // Demo ids: 5 is in progress (Sheldon), 9 is stuck (Jax), 10 is open.
    private static final long BABY_RSA = 5;
    private static final long HEAP = 9;
    private static final long STACK = 10;

    private final EventStore store = new EventStore(Clock.fixed(NOW, ZoneOffset.UTC));
    private final int seeded = live().size();

    private List<Activity> live() {
        return store.activity(EventStore.LIVE_EVENT_ID);
    }

    /** What was recorded since the start, newest first. */
    private List<Activity> recorded() {
        return live().subList(0, live().size() - seeded);
    }

    private void update(long id, Status status, String assignee, boolean firstBlood) {
        store.update(id, new ChallengeUpdate(status, assignee, 1, firstBlood));
    }

    @Test
    void theDemoSolvesAreAlreadyInTheFeedNewestFirst() {
        assertThat(live()).extracting(Activity::text).containsExactly(
                "Jax solved Template Trouble (+250 points)", "Noor solved Packet Soup (+200 points)",
                "Sheldon solved Cookie Monster (+100 points)", "First blood on Sanity Check by Maya",
                "Maya solved Sanity Check (+50 points)");
        assertThat(store.activity(EventStore.PAST_EVENT_ID)).hasSize(4)
                .allSatisfy(a -> assertThat(a.eventId()).isEqualTo(EventStore.PAST_EVENT_ID));
    }

    @Test
    void startingAndGettingStuckAreRecorded() {
        update(STACK, IN_PROGRESS, "Maya", false);
        update(STACK, STUCK, "Maya", false);

        assertThat(recorded()).extracting(Activity::kind).containsExactly(Kind.STUCK, Kind.STARTED);
        assertThat(recorded()).extracting(Activity::text)
                .containsExactly("Maya is stuck on Stack Smash", "Maya started Stack Smash");
        assertThat(recorded().getFirst()).extracting(Activity::time, Activity::player, Activity::challengeId)
                .containsExactly(NOW, "Maya", STACK);
    }

    @Test
    void leavingStuckIsUnstuckAndSolvingItIsAlsoASolve() {
        update(HEAP, IN_PROGRESS, "Jax", false);
        update(HEAP, STUCK, "Jax", false);
        update(HEAP, SOLVED, "Jax", true);

        assertThat(recorded()).extracting(Activity::kind)
                .containsExactly(Kind.FIRST_BLOOD, Kind.SOLVED, Kind.UNSTUCK, Kind.STUCK, Kind.UNSTUCK);
    }

    @Test
    void goingBackFromSolvedOrToOpenIsAReopen() {
        update(1, IN_PROGRESS, "Maya", false);
        update(HEAP, OPEN, null, false);

        assertThat(recorded()).extracting(Activity::kind).containsExactly(Kind.REOPENED, Kind.REOPENED);
        assertThat(recorded().getFirst().player()).isNull();
    }

    @Test
    void anotherAssigneeWithoutAStatusChangeIsRecorded() {
        update(BABY_RSA, IN_PROGRESS, "Noor", false);

        assertThat(recorded()).extracting(Activity::kind, Activity::text)
                .containsExactly(tuple(Kind.ASSIGNED, "Noor picked up Baby RSA"));
    }

    @Test
    void takingTheAssigneeOffWithoutAStatusChangeIsRecorded() {
        update(HEAP, STUCK, null, false);

        assertThat(recorded()).extracting(Activity::kind, Activity::text, Activity::player)
                .containsExactly(tuple(Kind.UNASSIGNED, "Heap of Trouble is no longer assigned", null));
    }

    @Test
    void aChangedNoteIsRecordedWithTheAuthorWhenKnown() {
        store.setNote(STACK, "Try ret2libc", "Maya");
        store.setNote(STACK, "Canary is on");

        assertThat(recorded()).extracting(Activity::kind).containsOnly(Kind.NOTE_CHANGED);
        assertThat(recorded()).extracting(Activity::text)
                .containsExactly("Note on Stack Smash changed", "Note on Stack Smash changed by Maya");
        assertThat(recorded().getFirst()).extracting(Activity::time, Activity::challengeId)
                .containsExactly(NOW, STACK);
    }

    @Test
    void aClearedNoteIsRecorded() {
        // 9 has a seeded note.
        store.setNote(HEAP, " ", "Noor");

        assertThat(recorded()).extracting(Activity::kind, Activity::text)
                .containsExactly(tuple(Kind.NOTE_CLEARED, "Note on Heap of Trouble cleared by Noor"));
    }

    @Test
    void savingTheSameNoteOrClearingNoNoteRecordsNothing() {
        store.setNote(STACK, "", "Maya");
        store.setNote(STACK, "seen", "Maya");
        store.setNote(STACK, " seen ", "Jax");

        assertThat(recorded()).extracting(Activity::text).containsExactly("Note on Stack Smash changed by Maya");
    }

    @Test
    void startingAndAssigningInOneRequestIsOneEntry() {
        update(STACK, IN_PROGRESS, "Maya", false);

        assertThat(recorded()).extracting(Activity::kind, Activity::text)
                .containsExactly(tuple(Kind.STARTED, "Maya started Stack Smash"));
    }

    @Test
    void onlyChangingTheHoursRecordsNothing() {
        store.update(BABY_RSA, new ChallengeUpdate(IN_PROGRESS, "Sheldon", 7, false));

        assertThat(recorded()).isEmpty();
    }

    @Test
    void addingEditingAndDeletingAreRecordedWithTheName() {
        var details = new ChallengeDetails("New One", Category.WEB, 150, 2);
        long id = store.add(EventStore.LIVE_EVENT_ID, details).orElseThrow().id();
        store.edit(id, details);
        store.delete(id);

        assertThat(recorded()).extracting(Activity::kind).containsExactly(Kind.DELETED, Kind.EDITED, Kind.ADDED);
        assertThat(recorded()).extracting(Activity::challengeName).containsOnly("New One");
        assertThat(recorded()).extracting(Activity::text)
                .containsExactly("New One was deleted", "New One was edited", "New One was added (150 points)");
    }

    @Test
    void aFloodInOneEventLeavesTheLogOfAnotherAlone() {
        var details = new ChallengeDetails("New One", Category.WEB, 150, 2);
        store.edit(13, details); // 13 is the first challenge of the past event
        List<Activity> past = store.activity(EventStore.PAST_EVENT_ID);
        for (int i = 0; i < 250; i++) {
            store.edit(STACK, details);
        }

        assertThat(store.activity(EventStore.PAST_EVENT_ID)).isEqualTo(past);
    }

    @Test
    void noteChangesCountTowardsTheCapToo() {
        for (int i = 0; i < 250; i++) {
            store.setNote(STACK, "try " + i);
        }

        assertThat(live()).hasSize(EventStore.ACTIVITY_LIMIT)
                .allSatisfy(a -> assertThat(a.kind()).isEqualTo(Kind.NOTE_CHANGED));
    }

    @Test
    void onlyTheNewestTwoHundredEntriesAreKept() {
        var details = new ChallengeDetails("New One", Category.WEB, 150, 2);
        for (int i = 0; i < 250; i++) {
            store.edit(STACK, details);
        }

        // The demo entries are the oldest, so they are the first to go.
        assertThat(live()).hasSize(EventStore.ACTIVITY_LIMIT).allSatisfy(a -> assertThat(a.kind()).isEqualTo(Kind.EDITED));
        // The cap is per event, so the other event keeps its four demo entries.
        assertThat(store.activity(EventStore.PAST_EVENT_ID)).hasSize(4);
        assertThat(live().getFirst().id()).isGreaterThan(live().getLast().id());
    }
}
