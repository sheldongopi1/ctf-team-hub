package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;

/** That an unlucky moment cannot destroy the state file, and that a problem with it shows. */
@ExtendWith(OutputCaptureExtension.class)
class StateFileSafetyTest {

    private static final Instant NOW = Instant.parse("2027-01-16T12:30:00Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
    private static final ChallengeDetails DETAILS = new ChallengeDetails("New one", Category.WEB, 100, 1);

    @TempDir
    Path folder;

    private Path file() {
        return folder.resolve("hub-state.json");
    }

    private Path backup() {
        return folder.resolve("hub-state.json.bak");
    }

    private EventStore store() {
        return new EventStore(CLOCK, file().toString());
    }

    private static void change(EventStore store) {
        store.add(EventStore.LIVE_EVENT_ID, DETAILS).orElseThrow();
    }

    private List<String> names() throws IOException {
        try (Stream<Path> files = Files.list(folder)) {
            return files.map(p -> p.getFileName().toString()).sorted().toList();
        }
    }

    @Test
    void theBackupHoldsThePreviousVersionAndNoTemporaryFileStays() throws IOException {
        EventStore store = store();
        change(store);
        assertThat(names()).containsExactly("hub-state.json");

        for (int i = 0; i < 2; i++) {
            String previous = Files.readString(file());
            change(store);

            assertThat(backup()).hasContent(previous);
            assertThat(names()).containsExactly("hub-state.json", "hub-state.json.bak");
        }
        assertThat(store.stateStatus()).isEqualTo(new StateStatus(true, NOW, null));
    }

    @Test
    void aFailedWriteKeepsTheOldFileAndShowsUntilSavingWorksAgain(CapturedOutput output) throws IOException {
        EventStore store = store();
        change(store);
        String saved = Files.readString(file());
        // A folder with something in it where the backup belongs: that move fails on every system.
        Path inTheWay = Files.writeString(Files.createDirectory(backup()).resolve("x"), "");
        int before = store.challenges(EventStore.LIVE_EVENT_ID).size();

        change(store);
        change(store);

        assertThat(store.challenges(EventStore.LIVE_EVENT_ID)).hasSize(before + 2);
        assertThat(file()).hasContent(saved);
        assertThat(names()).containsExactly("hub-state.json", "hub-state.json.bak");
        assertThat(store.stateStatus().lastSaved()).isEqualTo(NOW);
        assertThat(store.stateStatus().lastError()).startsWith("Saving failed")
                .doesNotContain(folder.getFileName().toString());
        assertThat(output.getOut()).containsOnlyOnce("Could not save the state");

        Files.delete(inTheWay);
        Files.delete(backup());
        change(store);

        assertThat(store.stateStatus().lastError()).isNull();
        assertThat(store().exportState()).isEqualTo(store.exportState());
    }

    @Test
    void aWriteThatCannotStartShowsInTheStatus() throws IOException {
        // A file where the folder should be, so nothing can be written.
        Path blocker = Files.writeString(folder.resolve("blocker"), "");
        EventStore store = new EventStore(CLOCK, blocker.resolve("hub-state.json").toString());

        change(store);

        assertThat(store.stateStatus().file()).isTrue();
        assertThat(store.stateStatus().lastSaved()).isNull();
        assertThat(store.stateStatus().lastError()).isNotNull().doesNotContain("blocker");
    }

    @Test
    void anUnreadableFileAndItsBackupSurviveLaterChanges() throws IOException {
        Files.writeString(file(), "{\"version\": 1, \"events\": [");
        Files.writeString(backup(), "the last good one");

        EventStore store = store();
        change(store);
        change(store);

        assertThat(file()).hasContent("{\"version\": 1, \"events\": [");
        assertThat(backup()).hasContent("the last good one");
        assertThat(store.stateStatus().lastError()).contains("nothing is saved");
    }

    @Test
    void aBackupWithoutItsFileIsKeptUnderAnotherName() throws IOException {
        Files.writeString(backup(), "the last good one");

        EventStore store = store();
        change(store);
        change(store);

        assertThat(folder.resolve("hub-state.json.bak-20270116-123000")).hasContent("the last good one");
        assertThat(store.stateStatus().lastError()).isNull();
    }

    @Test
    void aRefusedImportLeavesMemoryAndFilesAsTheyWere() throws IOException {
        EventStore store = store();
        change(store);
        change(store);
        HubState before = store.exportState();
        String saved = Files.readString(file());
        String previous = Files.readString(backup());

        HubState wrong = new HubState(1, before.events(), List.of(new Player("p".repeat(41), 1)), List.of(),
                before.notes(), List.of());
        assertThatIllegalArgumentException().isThrownBy(() -> store.importState(wrong));

        assertThat(store.exportState()).isEqualTo(before);
        assertThat(file()).hasContent(saved);
        assertThat(backup()).hasContent(previous);
    }

    @Test
    void withoutAFileTheStatusSaysSo() {
        assertThat(new EventStore(CLOCK).stateStatus()).isEqualTo(new StateStatus(false, null, null));
    }
}
