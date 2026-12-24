package nl.sheldongopi.ctfhub.assistant;

import static nl.sheldongopi.ctfhub.event.EventStore.LIVE_EVENT_ID;
import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.ZoneId;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import com.sun.net.httpserver.HttpServer;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Runs the adapter against a small fake Ollama server, so no real model is needed. */
class OllamaAssistantTest {

    private final TestHub hub = new TestHub();
    private final JsonMapper json = JsonMapper.builder().build();
    private final AtomicReference<String> received = new AtomicReference<>();
    private HttpServer server;

    private OllamaAssistant assistantAnswering(int status, String responseBody) throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/chat", exchange -> {
            received.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] bytes = responseBody.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
        String url = "http://127.0.0.1:" + server.getAddress().getPort();
        return new OllamaAssistant(hub.api, hub.ruleBased, json, url, "test-model", Duration.ofSeconds(5));
    }

    @AfterEach
    void stopServer() {
        if (server != null) {
            server.stop(0);
        }
    }

    @Test
    void sendsTheHubDataAndReturnsTheModelAnswer() throws Exception {
        var assistant = assistantAnswering(200, """
                {"model": "test-model", "message": {"role": "assistant", "content": " Jax is overloaded.\\n"}, "done": true}""");

        Answer answer = assistant.ask(LIVE_EVENT_ID, "Is anyone overloaded?");

        assertThat(answer.text()).isEqualTo("Jax is overloaded.");
        assertThat(answer.adapter()).isEqualTo("ollama (test-model)");
        assertThat(answer.sources()).containsExactly("getChallenges", "getCapacity", "getProgress", "getGame",
                "getActivity", "getNotes", "getAttention", "getPlan");

        JsonNode request = json.readTree(received.get());
        assertThat(request.path("model").asString()).isEqualTo("test-model");
        assertThat(request.path("stream").asBoolean()).isFalse();
        String userMessage = request.path("messages").get(1).path("content").asString();
        assertThat(userMessage).contains("Question: Is anyone overloaded?", "\"getCapacity\"", "Heap of Trouble");
        assertThat(userMessage).contains("\"getNotes\"", "scripts/oracle.py");
    }

    @Test
    void sendsTheRunningTimers() throws Exception {
        var assistant = assistantAnswering(200, "{\"message\": {\"content\": \"ok\"}}");
        long id = hub.store.challenges(LIVE_EVENT_ID).stream().filter(c -> c.name().equals("Baby RSA")).findFirst()
                .orElseThrow().id();
        hub.store.startTimer(id, "Maya", TestHub.NOW.minus(Duration.ofMinutes(42)));

        Answer answer = assistant.ask(LIVE_EVENT_ID, "What is Maya doing?");

        assertThat(answer.sources()).contains("getTimers");
        assertThat(json.readTree(received.get()).path("messages").get(1).path("content").asString())
                .contains("\"getTimers\"", "\"minutes\":42");
    }

    @Test
    void tellsTheModelWhoAsks() throws Exception {
        var assistant = assistantAnswering(200, "{\"message\": {\"content\": \"ok\"}}");

        assistant.ask(LIVE_EVENT_ID, "What should I do next?", "Maya");
        assertThat(json.readTree(received.get()).path("messages").get(1).path("content").asString())
                .contains("\nThe person asking is Maya.\nQuestion: What should I do next?");

        assistant.ask(LIVE_EVENT_ID, "What should I do next?");
        assertThat(received.get()).doesNotContain("The person asking");
    }

    @Test
    void theTimeZoneReachesTheModelAndTheFallback() throws Exception {
        var assistant = assistantAnswering(500, "{}");
        ZoneId zone = ZoneId.of("Europe/Amsterdam");

        assertThat(assistant.ask(LIVE_EVENT_ID, "What happened today?", null, zone).text())
                .contains("(Europe/Amsterdam)");
        assertThat(json.readTree(received.get()).path("messages").get(1).path("content").asString())
                .contains("tell them in time zone Europe/Amsterdam.\nQuestion: ");
    }

    @Test
    void theFallbackAnswersForTheAsker() throws Exception {
        var assistant = assistantAnswering(500, "{}");

        assertThat(assistant.ask(LIVE_EVENT_ID, "What is on my plate?", "Jax").text()).startsWith("Jax is on:");
    }

    @Test
    void fallsBackToTheRuleBasedAnswerWhenOllamaReturnsAnError() throws Exception {
        var assistant = assistantAnswering(500, "{\"error\": \"model not found\"}");

        Answer answer = assistant.ask(LIVE_EVENT_ID, "Is anyone overloaded?");

        assertThat(answer.text()).isEqualTo("Jax is overloaded: 3 h of planned work but only 0.5 h left.");
        assertThat(answer.adapter()).isEqualTo("rule-based (Ollama did not answer)");
        assertThat(answer.sources()).containsExactly("getCapacity");
    }

    @Test
    void fallsBackWhenTheAnswerIsEmpty() throws Exception {
        var assistant = assistantAnswering(200, "{\"message\": {\"content\": \"  \"}}");

        assertThat(assistant.ask(LIVE_EVENT_ID, "Is anyone overloaded?").adapter()).startsWith("rule-based");
    }

    @Test
    void fallsBackWhenOllamaIsNotRunning() throws Exception {
        // Start and stop a server to get a port that nothing listens on.
        assistantAnswering(200, "{}");
        int port = server.getAddress().getPort();
        server.stop(0);
        var assistant = new OllamaAssistant(hub.api, hub.ruleBased, json, "http://127.0.0.1:" + port, "test-model",
                Duration.ofSeconds(5));

        Answer answer = assistant.ask(LIVE_EVENT_ID, "Who still has capacity?");

        assertThat(answer.text()).startsWith("3 players still have capacity:");
        assertThat(answer.adapter()).isEqualTo("rule-based (Ollama did not answer)");
    }
}
