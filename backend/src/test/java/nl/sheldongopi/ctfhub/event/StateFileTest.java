package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;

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
