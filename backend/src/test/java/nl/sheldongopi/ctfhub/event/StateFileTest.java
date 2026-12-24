package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;
import nl.sheldongopi.ctfhub.challenge.NoteDetails;

class StateFileTest {

    private static final Instant NOW = Instant.parse("2027-01-16T12:30:00Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
    private static final ChallengeDetails DETAILS = new ChallengeDetails("New one", Category.WEB, 100, 1);

    @TempDir
    Path folder;

    private Path file() {
        return folder.resolve("hub-state.json");
    }

    private static EventStore storeOn(Path file) {
        return new EventStore(CLOCK, file.toString());
    }

    private static HubState demo() {
        return new EventStore(CLOCK).exportState();
    }

    @Test
    void withoutAFileTheDemoDataIsUsedAndTheFirstChangeCreatesIt() {
        EventStore store = storeOn(file());

        assertThat(store.exportState()).isEqualTo(demo());
        assertThat(file()).doesNotExist();

        store.add(EventStore.LIVE_EVENT_ID, DETAILS);

        assertThat(file()).exists();
        // No temporary file stays behind.
        assertThat(folder).isDirectoryContaining(file()::equals).isDirectoryNotContaining(p -> !p.equals(file()));
    }

    @Test
    void aNoteHoursAndAnEventSurviveARestart() {
        EventStore store = storeOn(file());
        store.setNote(10, "Try ret2libc");
        store.setAvailableHours("Maya", 3.5);
        CtfEvent added = store.addEvent(new EventDetails("Spring CTF", NOW, NOW.plusSeconds(3600)));

        EventStore restarted = storeOn(file());

        assertThat(restarted.notes(EventStore.LIVE_EVENT_ID)).containsEntry(10L, "Try ret2libc");
        assertThat(restarted.players()).contains(new Player("Maya", 3.5));
        assertThat(restarted.events()).contains(added);
        assertThat(restarted.exportState()).isEqualTo(store.exportState());
    }

    @Test
    void theAuthorAndTimeOfANoteSurviveARestart() {
        storeOn(file()).setNote(10, "Try ret2libc", "Jax");

        assertThat(storeOn(file()).noteDetails(EventStore.LIVE_EVENT_ID))
                .containsEntry(10L, new NoteDetails("Try ret2libc", "Jax", NOW));
    }

    @Test
    void aStateFileFromBeforeNoteDetailsStillLoads() throws IOException {
        Files.writeString(file(), """
                {"version": 1,
                 "events": [{"id": 5, "name": "Old", "start": "2027-01-16T09:00:00Z", "end": "2027-01-17T09:00:00Z"}],
                 "players": [{"name": "Robin", "availableHours": 5}],
                 "challenges": [{"id": 20, "eventId": 5, "name": "Loaded one", "category": "WEB", "points": 100,
                     "status": "OPEN", "assignee": null, "estimateHours": 1, "hoursSpent": 0, "solvedAt": null,
                     "firstBlood": false}],
                 "notes": {"20": "old note"}}""");

        assertThat(storeOn(file()).noteDetails(5))
                .containsExactly(Map.entry(20L, new NoteDetails("old note", null, null)));
    }

    @Test
    void aPinnedMessageSurvivesARestartAndGoesWithItsEvent() {
        EventStore store = storeOn(file());
        store.setPin(EventStore.PAST_EVENT_ID, "Meet at 14:00", "Jax");

        assertThat(storeOn(file()).pin(EventStore.PAST_EVENT_ID)).contains(new Pin("Meet at 14:00", "Jax", NOW));

        store.deleteEvent(EventStore.PAST_EVENT_ID);

        assertThat(storeOn(file()).exportState().pins()).containsOnlyKeys(EventStore.LIVE_EVENT_ID);
    }

    @Test
    void aStateFileFromBeforePinnedMessagesStillLoads() throws IOException {
        Files.writeString(file(), """
                {"version": 1,
                 "events": [{"id": 1, "name": "Old", "start": "2027-01-16T09:00:00Z", "end": "2027-01-17T09:00:00Z"}],
                 "players": [{"name": "Robin", "availableHours": 5}]}""");

        EventStore store = storeOn(file());

        assertThat(store.events()).extracting(CtfEvent::name).containsExactly("Old");
        // The demo message must not stay behind on a loaded event with the same id.
        assertThat(store.pin(1)).isEmpty();
    }

    @Test
    void aRunningTimerSurvivesARestart() {
        storeOn(file()).startTimer(10, "Jax", null);

        EventStore restarted = storeOn(file());
        assertThat(restarted.timers(EventStore.LIVE_EVENT_ID))
                .containsExactly(Map.entry(10L, new Timer("Jax", NOW)));

        restarted.stopTimer(10);
        assertThat(storeOn(file()).timers(EventStore.LIVE_EVENT_ID)).isEmpty();
    }

    @Test
    void aStateFileFromBeforeTimersStillLoads() throws IOException {
        Files.writeString(file(), """
                {"version": 1,
                 "events": [{"id": 1, "name": "Old", "start": "2027-01-16T09:00:00Z", "end": "2027-01-17T09:00:00Z"}],
                 "players": [{"name": "Robin", "availableHours": 5}]}""");

        EventStore store = storeOn(file());

        assertThat(store.events()).extracting(CtfEvent::name).containsExactly("Old");
        assertThat(store.exportState().timers()).isEmpty();
    }

    @Test
    void aStateFileWithAnOlderLogStillLoadsAndGrows() throws IOException {
        Files.writeString(file(), """
                {"version": 1,
                 "events": [{"id": 5, "name": "Old", "start": "2027-01-16T09:00:00Z", "end": "2027-01-17T09:00:00Z"}],
                 "players": [{"name": "Robin", "availableHours": 5}],
                 "challenges": [{"id": 20, "eventId": 5, "name": "Loaded one", "category": "WEB", "points": 100,
                     "status": "OPEN", "assignee": null, "estimateHours": 1, "hoursSpent": 0, "solvedAt": null,
                     "firstBlood": false}],
                 "activities": [{"id": 3, "eventId": 5, "time": "2027-01-16T10:00:00Z", "kind": "REOPENED",
                     "challengeId": 20, "challengeName": "Loaded one", "player": null,
                     "text": "Loaded one was reopened"}]}""");
        EventStore store = storeOn(file());

        store.setNote(20, "new note", "Robin");

        assertThat(store.activity(5)).extracting(Activity::text)
                .containsExactly("Note on Loaded one changed by Robin", "Loaded one was reopened");
        // The new kind is written and read back too.
        assertThat(storeOn(file()).activity(5)).isEqualTo(store.activity(5));
    }

    @Test
    void everyKindOfChangeIsWritten() {
        EventStore store = storeOn(file());

        long id = store.add(EventStore.LIVE_EVENT_ID, DETAILS).orElseThrow().id();
        assertSaved(store);
        store.edit(id, new ChallengeDetails("Renamed", Category.PWN, 200, 2));
        assertSaved(store);
        store.update(id, new ChallengeUpdate(Challenge.Status.IN_PROGRESS, "Jax", 1, false));
        assertSaved(store);
        store.delete(id);
        assertSaved(store);
        long eventId = store.addEvent(new EventDetails("Spring CTF", NOW, NOW.plusSeconds(60))).id();
        store.editEvent(eventId, new EventDetails("Autumn CTF", NOW, NOW.plusSeconds(120)));
        assertSaved(store);
        store.deleteEvent(eventId);
        assertSaved(store);
        store.importState(demo());
        assertSaved(store);
    }

    private void assertSaved(EventStore store) {
        assertThat(storeOn(file()).exportState()).isEqualTo(store.exportState());
    }

    @Test
    void aBrokenFileGivesTheDemoDataAndIsLeftAlone() throws IOException {
        // Not JSON, refused by the store, and JSON that says nothing.
        for (String broken : new String[] { "{\"version\": 1, \"events\": [", "{\"version\": 2}", "null" }) {
            Files.writeString(file(), broken);

            EventStore store = storeOn(file());

            assertThat(store.exportState()).isEqualTo(demo());
            assertThat(file()).hasContent(broken);

            // A change does not overwrite it either: saving is off until the file is repaired.
            store.add(EventStore.LIVE_EVENT_ID, DETAILS);
            assertThat(file()).hasContent(broken);
        }
    }

    @Test
    void aFailedWriteDoesNotFailTheChange() throws IOException {
        // A file where the folder should be, so nothing can be written.
        Path blocker = Files.writeString(folder.resolve("blocker"), "");
        EventStore store = storeOn(blocker.resolve("hub-state.json"));

        assertThat(store.add(EventStore.LIVE_EVENT_ID, DETAILS)).isPresent();
    }

    @Test
    void withoutASettingNothingIsWritten() {
        new EventStore(CLOCK, "").add(EventStore.LIVE_EVENT_ID, DETAILS);
        new EventStore(CLOCK).add(EventStore.LIVE_EVENT_ID, DETAILS);

        assertThat(folder).isEmptyDirectory();
    }
}
