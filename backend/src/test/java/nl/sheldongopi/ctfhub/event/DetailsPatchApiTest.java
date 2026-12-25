package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import tools.jackson.databind.json.JsonMapper;

/** What keeps two admins from overwriting each other, through the real controller and JSON. */
@SpringBootTest
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class DetailsPatchApiTest {

    private static final String PIN = "/api/events/1/pin";

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private JsonMapper mapper;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    private ResultActions send(MockHttpServletRequestBuilder request, String body) throws Exception {
        return mvc.perform(request.contentType(MediaType.APPLICATION_JSON).content(body));
    }

    /** Pins a text and gives its time, exactly as the page reads it. */
    private String pinned(String text, String author) throws Exception {
        String answer = send(put(PIN), "{\"text\":\"%s\",\"author\":\"%s\"}".formatted(text, author))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        // Every pin in a test needs a time of its own, also on a coarse system clock.
        Thread.sleep(20);
        return mapper.readTree(answer).path("updatedAt").stringValue();
    }

    private static String pin(String text, String expected) {
        return "{\"text\":\"%s\",\"expected\":%s}".formatted(text, expected);
    }

    private void nowPinned(String text) throws Exception {
        mvc.perform(get(PIN)).andExpect(jsonPath("$.text").value(text));
    }

    @Test
    void aChallengeAndAnEventAnswerWithTheWholeResult() throws Exception {
        send(patch("/api/challenges/5"), "{\"points\":250}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Baby RSA"))
                .andExpect(jsonPath("$.points").value(250))
                .andExpect(jsonPath("$.assignee").value("Sheldon"));
        send(patch("/api/events/1"), "{\"name\":\"Nebula Nights II\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(1))
                .andExpect(jsonPath("$.name").value("Nebula Nights II"))
                .andExpect(jsonPath("$.start").exists())
                .andExpect(jsonPath("$.end").exists());
        send(patch("/api/events/1"), "{\"end\":\"2000-01-01T00:00:00Z\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("The end must be after the start."));
        send(patch("/api/events/999"), "{\"name\":\"X\"}")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Event 999 does not exist."));
    }

    @Test
    void aPinWithTheTimeOfTheOneThatIsThereReplacesIt() throws Exception {
        String seen = pinned("First", "Maya");

        send(put(PIN), pin("Second", "\"" + seen + "\"")).andExpect(status().isOk())
                .andExpect(jsonPath("$.text").value("Second"));
        nowPinned("Second");
    }

    @Test
    void aPinWithAnOlderTimeIsRefusedWithTheOneThatIsThere() throws Exception {
        String seen = pinned("First", "Maya");
        String newer = pinned("Newer", "Maya");
        assertThat(newer).isNotEqualTo(seen);

        // A new text and a removal alike.
        for (String text : new String[] { "Mine", "" }) {
            send(put(PIN), pin(text, "\"" + seen + "\""))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.detail")
                            .value("Maya pinned something else meanwhile, so nothing was changed."))
                    .andExpect(jsonPath("$.pin.text").value("Newer"))
                    .andExpect(jsonPath("$.pin.author").value("Maya"))
                    .andExpect(jsonPath("$.pin.updatedAt").value(newer));
            nowPinned("Newer");
        }
        // The time from the refusal is the one to try again with.
        send(put(PIN), pin("Mine", "\"" + newer + "\"")).andExpect(status().isOk());
        nowPinned("Mine");
    }

    @Test
    void aPinWithoutAnExpectedTimeOverwritesAsBefore() throws Exception {
        pinned("First", "Maya");
        send(put(PIN), "{\"text\":\"Second\"}").andExpect(status().isOk());
        nowPinned("Second");
        send(put(PIN), "{\"text\":\"\"}").andExpect(status().isNoContent());
    }

    @Test
    void whoSawNoPinDoesNotOverwriteOneUnseen() throws Exception {
        send(put(PIN), "{\"text\":\"\"}").andExpect(status().isNoContent());
        send(put(PIN), pin("First", "null")).andExpect(status().isOk());

        send(put(PIN), pin("Second", "null")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("Somebody pinned something else meanwhile, so nothing was changed."))
                .andExpect(jsonPath("$.pin.text").value("First"));
        nowPinned("First");
    }

    @Test
    void whereNothingIsLostAnOldTimeIsFine() throws Exception {
        String old = "\"2020-01-01T00:00:00Z\"";
        pinned("Same", "Maya");
        send(put(PIN), pin("Same", old)).andExpect(status().isOk());

        // The message the sender saw was removed meanwhile.
        send(put(PIN), "{\"text\":\"\"}").andExpect(status().isNoContent());
        send(put(PIN), pin("", old)).andExpect(status().isNoContent());
        send(put(PIN), pin("Mine", old)).andExpect(status().isOk());
        nowPinned("Mine");
    }

    @Test
    void anExpectedTimeThatIsNoTimeIsRefused() throws Exception {
        send(put(PIN), pin("Mine", "\"yesterday\"")).andExpect(status().isBadRequest()).andExpect(
                jsonPath("$.detail").value("Expected must be the time of the pinned message you last saw."));
    }
}
