package nl.sheldongopi.ctfhub.assistant;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** Integration tests for the chat endpoint, with the default (rule-based) adapter. */
@SpringBootTest(properties = "assistant.adapter=rule-based")
class AssistantApiTest {

    @Autowired
    private WebApplicationContext context;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    private static String question(String text) {
        return "{\"question\": \"" + text + "\"}";
    }

    @Test
    void answersWithTextSourcesAndAdapter() throws Exception {
        mvc.perform(post("/api/events/1/assistant").contentType(MediaType.APPLICATION_JSON)
                        .content(question("Which crypto challenges are stuck?")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.text", containsString("Padding Oracle")))
                .andExpect(jsonPath("$.sources[0]").value("getChallenges"))
                .andExpect(jsonPath("$.adapter").value("rule-based"));
    }

    private static String question(String text, String asker) {
        return "{\"question\": \"" + text + "\", \"asker\": " + asker + "}";
    }

    @Test
    void passesTheAskerOn() throws Exception {
        mvc.perform(post("/api/events/1/assistant").contentType(MediaType.APPLICATION_JSON)
                        .content(question("What should I do next?", "\"Maya\"")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.text", containsString("Maya, the plan has")));
    }

    @Test
    void aNullOrBlankAskerIsUnknown() throws Exception {
        for (String asker : new String[] { "null", "\"  \"" }) {
            mvc.perform(post("/api/events/1/assistant").contentType(MediaType.APPLICATION_JSON)
                            .content(question("What is on my plate?", asker)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.text", containsString("Set \"I am\"")));
        }
    }

    @Test
    void theTimeZoneOfTheReaderIsUsed() throws Exception {
        mvc.perform(post("/api/events/1/assistant").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\": \"What happened on Sanity Check?\", \"timeZone\": \"Europe/Amsterdam\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.text", containsString("(Europe/Amsterdam)")));
    }

    @Test
    void anAskerWhoIsNotAPlayerIsRefused() throws Exception {
        mvc.perform(post("/api/events/1/assistant").contentType(MediaType.APPLICATION_JSON)
                        .content(question("What is on my plate?", "\"Bob\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Pick a player of the team as \"I am\", or leave it empty."));
    }

    @Test
    void anEmptyOrHugeQuestionIsABadRequest() throws Exception {
        mvc.perform(post("/api/events/1/assistant").contentType(MediaType.APPLICATION_JSON).content(question(" ")))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/events/1/assistant").contentType(MediaType.APPLICATION_JSON)
                        .content(question("a".repeat(501))))
                .andExpect(status().isBadRequest());
    }

    @Test
    void anUnknownEventIsNotFound() throws Exception {
        mvc.perform(post("/api/events/999/assistant").contentType(MediaType.APPLICATION_JSON)
                        .content(question("Who still has capacity?")))
                .andExpect(status().isNotFound());
    }
}
