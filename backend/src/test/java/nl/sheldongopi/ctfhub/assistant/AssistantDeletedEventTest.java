package nl.sheldongopi.ctfhub.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.util.NoSuchElementException;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import nl.sheldongopi.ctfhub.event.EventStore;

/** A failure while answering is a 404 only when the event has gone in the meantime. */
class AssistantDeletedEventTest {

    private final EventStore store = new EventStore(Clock.systemUTC());
    private final AssistantController.Question question = new AssistantController.Question("Score?", null, null);

    @Test
    void anEventDeletedWhileAnsweringGivesA404() {
        AssistantController controller = new AssistantController((id, text, asker, zone) -> {
            store.deleteEvent(id);
            throw new NoSuchElementException();
        }, store);

        assertThatThrownBy(() -> controller.ask(1, question))
                .isInstanceOfSatisfying(ResponseStatusException.class, e -> {
                    assertThat(e.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
                    assertThat(e.getReason()).isEqualTo("Event 1 does not exist.");
                });
    }

    @Test
    void anotherFailureStaysWhatItIs() {
        AssistantController controller = new AssistantController((id, text, asker, zone) -> {
            throw new NoSuchElementException();
        }, store);

        assertThatThrownBy(() -> controller.ask(1, question)).isInstanceOf(NoSuchElementException.class);
    }
}
