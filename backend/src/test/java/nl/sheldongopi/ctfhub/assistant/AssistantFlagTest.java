package nl.sheldongopi.ctfhub.assistant;

import static nl.sheldongopi.ctfhub.event.EventStore.LIVE_EVENT_ID;
import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;

import com.sun.net.httpserver.HttpServer;

import nl.sheldongopi.ctfhub.challenge.ChallengePatch;
import tools.jackson.databind.json.JsonMapper;

/** Answers can be shown on a shared screen, so no flag may reach the assistant. */
class AssistantFlagTest {

    private static final String FLAG = "BIG{do_not_show}";

    private final TestHub hub = new TestHub();
    private final JsonMapper json = JsonMapper.builder().build();

    private TestHub withFlag() {
        hub.store.patch(5, ChallengePatch.from(json.readTree("{\"flag\":\"" + FLAG + "\"}")));
        return hub;
    }

    @Test
    void theRuleBasedAnswersDoNotMentionIt() {
        withFlag();
        for (String question : List.of("Tell me about Baby RSA", "What is the flag of Baby RSA?",
                "What happened with Baby RSA?", "What happened today?", "What happened recently?",
                "What did Sheldon do?")) {
            assertThat(hub.ruleBased.ask(LIVE_EVENT_ID, question).text())
                    .as(question)
                    .doesNotContain(FLAG, "saved the flag", "flag for Baby RSA");
        }
    }

    @Test
    void theOllamaPromptDoesNotHoldIt() throws IOException {
        withFlag();
        AtomicReference<String> received = new AtomicReference<>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/chat", exchange -> {
            received.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] bytes = "{\"message\":{\"content\":\"ok\"}}".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        try {
            String url = "http://127.0.0.1:" + server.getAddress().getPort();
            new OllamaAssistant(hub.api, hub.ruleBased, json, url, "test-model", Duration.ofSeconds(5))
                    .ask(LIVE_EVENT_ID, "What happened?");
        } finally {
            server.stop(0);
        }

        // The demo pin and notes may say "flag"; the field and the log entries must not be there.
        assertThat(received.get()).contains("Baby RSA")
                .doesNotContain(FLAG, "\\\"flag\\\"", "flag for Baby RSA", "FLAG_SAVED");
    }
}
