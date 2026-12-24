package nl.sheldongopi.ctfhub.event;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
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
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** The pinned message through the real controller and JSON. */
@SpringBootTest
// Pinning changes the shared demo data, so no other test may get the same application afterwards.
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class PinApiTest {

    @Autowired
    private WebApplicationContext context;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void theDemoEventHasAMessageByNobody() throws Exception {
        mvc.perform(get("/api/events/1/pin"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.text").value(
                        "Flag format: NEB{...}. Mark a challenge solved here after the organisers accept the flag."))
                .andExpect(jsonPath("$.author").value((Object) null))
                .andExpect(jsonPath("$.updatedAt").exists());
    }

    @Test
    void aMessageCanBeSetAndReadBackTrimmed() throws Exception {
        pin(2, "{\"text\": \"  Meet at 14:00\\nRoom 2  \", \"author\": \"Maya\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.text").value("Meet at 14:00\nRoom 2"));

        mvc.perform(get("/api/events/2/pin"))
                .andExpect(jsonPath("$.text").value("Meet at 14:00\nRoom 2"))
                .andExpect(jsonPath("$.author").value("Maya"))
                .andExpect(jsonPath("$.updatedAt").exists());
    }

    @Test
    void aBlankTextRemovesIt() throws Exception {
        pin(1, "{\"text\": \"   \"}").andExpect(status().isNoContent()).andExpect(content().string(""));

        mvc.perform(get("/api/events/1/pin")).andExpect(status().isNoContent()).andExpect(content().string(""));
    }

    @Test
    void theLimitCountsTheTrimmedText() throws Exception {
        pin(1, "{\"text\": \"  " + "a".repeat(280) + "  \"}").andExpect(status().isOk());

        refused("{\"text\": \"" + "a".repeat(281) + "\"}", "A pinned message must be text of at most 280 characters.");
        refused("{}", "A pinned message must be text of at most 280 characters.");
    }

    @Test
    void anUnknownAuthorIsRefused() throws Exception {
        refused("{\"text\": \"hi\", \"author\": \"Mallory\"}", "Unknown player: Mallory");
    }

    @Test
    void anUnknownEventIsNotFound() throws Exception {
        mvc.perform(get("/api/events/99/pin"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Event 99 does not exist."));
        pin(99, "{\"text\": \"hi\"}")
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Event 99 does not exist."));
    }

    @Test
    void aDeletedEventTakesItsMessageAlong() throws Exception {
        mvc.perform(delete("/api/events/1")).andExpect(status().isNoContent());

        mvc.perform(get("/api/state")).andExpect(jsonPath("$.pins.length()").value(0));
    }

    @Test
    void aLoadedFileWithABadMessageIsRefused() throws Exception {
        String file = """
                {"version": 1,
                 "events": [{"id": 5, "name": "Loaded CTF", "start": "2027-01-16T09:00:00Z",
                     "end": "2027-01-17T09:00:00Z"}],
                 "players": [{"name": "Robin", "availableHours": 5}],
                 "pins": {"5": {"text": "%s", "author": "%s", "updatedAt": null}}}""";

        load(file.formatted("a".repeat(281), "Robin")).andExpect(status().isBadRequest()).andExpect(
                jsonPath("$.detail").value("Event Loaded CTF: A pinned message must be text of at most 280 characters."));
        load(file.formatted("hi", "Mallory")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Event Loaded CTF: Unknown player: Mallory"));
        mvc.perform(get("/api/events/1/pin")).andExpect(status().isOk());

        load(file.formatted("hi", "Robin")).andExpect(status().isNoContent());
        mvc.perform(get("/api/events/5/pin")).andExpect(jsonPath("$.text").value("hi"));
    }

    private ResultActions pin(long eventId, String body) throws Exception {
        return mvc.perform(put("/api/events/" + eventId + "/pin").contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private ResultActions load(String body) throws Exception {
        return mvc.perform(put("/api/state").contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private void refused(String body, String detail) throws Exception {
        pin(1, body).andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value(detail));
    }
}
