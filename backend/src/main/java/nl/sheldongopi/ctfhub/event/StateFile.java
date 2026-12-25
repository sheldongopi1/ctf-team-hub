package nl.sheldongopi.ctfhub.event;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.function.Consumer;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import tools.jackson.databind.json.JsonMapper;

/**
 * The optional JSON file that lets the hub keep its data over a restart. Problems with the file
 * are logged and never thrown: the hub keeps working from memory. Not thread safe; the store
 * calls it under its own lock.
 */
class StateFile {

    private static final Logger LOG = LoggerFactory.getLogger(StateFile.class);
    // Without colons, which Windows does not allow in a file name.
    private static final DateTimeFormatter STAMP =
            DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss").withZone(ZoneOffset.UTC);

    private final Path file;
    private final Path backup;
    private final Clock clock;
    private final JsonMapper mapper = JsonMapper.builder().build();
    // Set when writing could destroy data; stays for the whole run.
    private boolean off;
    private Instant lastSaved;
    // What the file holds; null until this run has loaded or written it.
    private HubState onDisk;
    private String lastError;

    StateFile(Path file, Clock clock) {
        // Absolute, so there is always a folder for the temporary file and the log says where to look.
        this.file = file.toAbsolutePath();
        this.backup = this.file.resolveSibling(this.file.getFileName() + ".bak");
        this.clock = clock;
    }

    /**
     * Hands the saved state to the loader; does nothing when there is no file yet. A file that is
     * there but cannot be used is left as it is, and nothing is saved in this run.
     *
     * @return true when a saved state was loaded
     */
    boolean load(Consumer<HubState> loader) {
        if (Files.notExists(file)) {
            LOG.info("No state file yet at {}; starting with the demo data.", file);
            keepOrphanedBackup();
            removeLeftovers();
            return false;
        }
        try {
            loader.accept(mapper.readValue(Files.readAllBytes(file), HubState.class));
            LOG.info("Loaded the state from {}.", file);
            removeLeftovers();
            return true;
        } catch (IOException | RuntimeException e) {
            switchOff("The state file could not be read at start, so nothing is saved. See the server log.");
            LOG.warn("Cannot use the state file {}, starting with the demo data. "
                    + "Nothing is saved until this file is repaired or removed and the hub is restarted. "
                    + "The version before the last save, if any, is in {}. Reason: {}",
                    file, backup, e.toString());
            return false;
        }
    }

    /** Tells what the hub made of the loaded file, so that saving that again is skipped. */
    void holds(HubState state) {
        onDisk = state;
    }

    /**
     * A backup without its file means the file was removed or lost. The demo data would replace the
     * backup at the second save, so it gets another name first.
     */
    private void keepOrphanedBackup() {
        if (!Files.exists(backup)) {
            return;
        }
        Path kept = backup.resolveSibling(backup.getFileName() + "-" + STAMP.format(clock.instant()));
        try {
            Files.move(backup, kept);
            LOG.warn("There is no state file, but there was a backup of one. It is kept as {}.", kept);
        } catch (IOException e) {
            switchOff("An old backup could not be set aside, so nothing is saved. See the server log.");
            LOG.warn("Cannot set aside the backup {}, so nothing is saved. Reason: {}", backup, e.toString());
        }
    }

    /**
     * A crash during a save leaves its temporary file behind. Only names that {@link #write} makes
     * are removed. Not called for an unreadable file: then nothing next to it is touched.
     */
    private void removeLeftovers() {
        Pattern ours = Pattern.compile("(%s|%s)\\.\\d+\\.tmp".formatted(
                Pattern.quote(file.getFileName().toString()), Pattern.quote(backup.getFileName().toString())));
        try (DirectoryStream<Path> siblings = Files.newDirectoryStream(file.getParent())) {
            for (Path sibling : siblings) {
                if (ours.matcher(sibling.getFileName().toString()).matches()
                        && Files.isRegularFile(sibling, LinkOption.NOFOLLOW_LINKS)) {
                    delete(sibling);
                }
            }
        } catch (IOException | RuntimeException e) {
            // Only tidying up; a folder that is not there yet has nothing to remove.
        }
    }

    private static void delete(Path leftover) {
        try {
            Files.delete(leftover);
        } catch (IOException e) {
            // It does no harm, and the next start tries again.
        }
    }

    private void switchOff(String why) {
        off = true;
        lastError = why;
    }

    /** @return true when the last save failed and another try can help */
    boolean failed() {
        return !off && lastError != null;
    }

    StateStatus status() {
        return new StateStatus(true, lastSaved, lastError);
    }

    /**
     * Order: the new state is turned into bytes, the current file is copied to the backup, then the
     * new bytes replace the file. Each of the two is written to a temporary file and moved into
     * place, so a failure at any step leaves the file or the backup (or both) whole.
     * <p>
     * A state that is already in the file is not written again: that would make the backup a copy
     * of the file, and the version before the last change would be gone. After a failed save it is
     * always written, and so it is when the file was removed: the backup then stays as it is,
     * because there is nothing to copy.
     */
    void save(HubState state) {
        if (off || lastError == null && state.equals(onDisk) && Files.exists(file)) {
            return;
        }
        try {
            byte[] bytes = mapper.writeValueAsBytes(state);
            Files.createDirectories(file.getParent());
            if (Files.exists(file)) {
                write(backup, Files.readAllBytes(file));
            }
            write(file, bytes);
            if (lastError != null) {
                LOG.info("Saving the state to {} works again.", file);
            }
            onDisk = state;
            lastSaved = clock.instant();
            lastError = null;
        } catch (IOException | RuntimeException e) {
            // The change is already made in memory, so the request must not fail on this.
            // Logged only when it starts, or every change would repeat it.
            if (lastError == null) {
                LOG.warn("Could not save the state to {}; the changes are only in memory. Reason: {}",
                        file, e.toString());
            }
            // Only the kind of error: its message can hold the path.
            lastError = "Saving failed (%s). See the server log.".formatted(e.getClass().getSimpleName());
        }
    }

    private void write(Path target, byte[] bytes) throws IOException {
        // In the same folder, so the move does not cross file systems.
        // The dot sets the random part apart, so leftovers can be told from other files.
        Path temporary = Files.createTempFile(target.getParent(), target.getFileName() + ".", ".tmp");
        try {
            try (FileChannel channel = FileChannel.open(temporary, StandardOpenOption.WRITE)) {
                ByteBuffer buffer = ByteBuffer.wrap(bytes);
                while (buffer.hasRemaining()) {
                    channel.write(buffer);
                }
                // On the disk before the move, or a power cut could leave the new name with no content.
                channel.force(true);
            }
            replace(temporary, target);
        } finally {
            Files.deleteIfExists(temporary);
        }
    }

    private void replace(Path temporary, Path target) throws IOException {
        try {
            Files.move(temporary, target, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException e) {
            // Some file systems refuse atomic moves; a plain replace is the best they offer.
            Files.move(temporary, target, StandardCopyOption.REPLACE_EXISTING);
        }
    }
}
