package nl.sheldongopi.ctfhub.event;

import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.function.Consumer;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import tools.jackson.databind.json.JsonMapper;

/**
 * The optional JSON file that lets the hub keep its data over a restart. Problems with the file
 * are logged and never thrown: the hub keeps working from memory.
 */
class StateFile {

    private static final Logger LOG = LoggerFactory.getLogger(StateFile.class);

    private final Path file;
    private final JsonMapper mapper = JsonMapper.builder().build();

    StateFile(Path file) {
        // Absolute, so there is always a folder for the temporary file and the log says where to look.
        this.file = file.toAbsolutePath();
    }

    /**
     * Hands the saved state to the loader; does nothing when there is no file yet. False when the
     * file is there but cannot be used: the caller must then not save, or it would destroy it.
     */
    boolean load(Consumer<HubState> loader) {
        if (Files.notExists(file)) {
            LOG.info("No state file yet at {}; starting with the demo data.", file);
            return true;
        }
        try {
            loader.accept(mapper.readValue(Files.readAllBytes(file), HubState.class));
            LOG.info("Loaded the state from {}.", file);
            return true;
        } catch (IOException | RuntimeException e) {
            LOG.warn("Cannot use the state file {}, starting with the demo data. "
                    + "Nothing is saved until this file is repaired or removed and the hub is restarted. Reason: {}",
                    file, e.toString());
            return false;
        }
    }

    void save(HubState state) {
        try {
            Path folder = file.getParent();
            Files.createDirectories(folder);
            // Written next to the real file and then moved, so a crash never leaves half a file.
            Path temporary = Files.createTempFile(folder, file.getFileName().toString(), ".tmp");
            try {
                Files.write(temporary, mapper.writeValueAsBytes(state));
                replace(temporary);
            } finally {
                Files.deleteIfExists(temporary);
            }
        } catch (IOException | RuntimeException e) {
            // The change is already made in memory, so the request must not fail on this.
            LOG.warn("Could not save the state to {}. Reason: {}", file, e.toString());
        }
    }

    private void replace(Path temporary) throws IOException {
        try {
            Files.move(temporary, file, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException e) {
            Files.move(temporary, file, StandardCopyOption.REPLACE_EXISTING);
        }
    }
}
