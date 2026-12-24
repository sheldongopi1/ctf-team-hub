package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;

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

/** The retry of a failed save, and the tidying of temporary files at start. */
@ExtendWith(OutputCaptureExtension.class)
class StateRetryTest {

    private static final Clock CLOCK = Clock.fixed(Instant.parse("2027-01-16T12:30:00Z"), ZoneOffset.UTC);

    @TempDir
    Path folder;

    private Path file() {
        return folder.resolve("hub-state.json");
    }

    private EventStore store() {
        return new EventStore(CLOCK, file().toString());
    }

    private static void change(EventStore store) {
        store.add(EventStore.LIVE_EVENT_ID, new ChallengeDetails("New one", Category.WEB, 100, 1)).orElseThrow();
    }

    @Test
    void aFailedSaveIsTriedAgainWithoutAnotherChange(CapturedOutput output) throws IOException {
        EventStore store = store();
        change(store);
        // A folder with something in it where the backup belongs: that move fails on every system.
        Path backup = Files.createDirectory(folder.resolve("hub-state.json.bak"));
        Path inTheWay = Files.writeString(backup.resolve("x"), "");
        change(store);

        store.retrySave();
        store.retrySave();

        assertThat(store.stateStatus().lastError()).isNotNull();
        assertThat(output.getOut()).containsOnlyOnce("Could not save the state");

        Files.delete(inTheWay);
        Files.delete(backup);
        store.retrySave();

        assertThat(store.stateStatus().lastError()).isNull();
        assertThat(store().exportState()).isEqualTo(store.exportState());
    }

    @Test
    void afterASavedChangeThereIsNothingToRetry() throws IOException {
        EventStore store = store();
        change(store);
        Files.delete(file());

        store.retrySave();

        assertThat(file()).doesNotExist();
    }

    @Test
    void anUnreadableFileIsNotRetried() throws IOException {
        Files.writeString(file(), "not json");
        EventStore store = store();

        store.retrySave();

        assertThat(file()).hasContent("not json");
    }

    @Test
    void leftoverTemporaryFilesAreRemovedAtStartAndNothingElse() throws IOException {
        List<String> others = List.of("hub-state.json.tmp", "hub-state.json.old.tmp", "hub-state.json2.tmp",
                "other.json.123.tmp", "hub-state.json.123.tmp.keep", "hub-state.json.bak-20270101-000000");
        for (String name : others) {
            Files.writeString(folder.resolve(name), "");
        }
        Files.writeString(folder.resolve("hub-state.json.123.tmp"), "");
        Files.writeString(folder.resolve("hub-state.json.bak.456.tmp"), "");

        store();

        try (Stream<Path> files = Files.list(folder)) {
            assertThat(files.map(p -> p.getFileName().toString())).containsExactlyInAnyOrderElementsOf(others);
        }
    }

    @Test
    void nextToAnUnreadableFileNothingIsRemoved() throws IOException {
        Files.writeString(file(), "not json");
        Path leftover = Files.writeString(folder.resolve("hub-state.json.123.tmp"), "");

        store();

        assertThat(leftover).exists();
    }
}
