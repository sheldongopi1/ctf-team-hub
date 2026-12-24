package nl.sheldongopi.ctfhub.event;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** Saving and loading the whole state through the real controller and JSON. */
@SpringBootTest
// A load replaces the demo data, so no other test may get the same application afterwards.
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class HubStateApiTest {

    private static final String SMALL = """
            {"version": 1,
             "events": [{"id": 5, "name": "Loaded CTF", "start": "2027-01-16T09:00:00Z", "end": "2027-01-17T09:00:00Z"}],
             "players": [{"name": "Robin", "availableHours": 5}],
             "challenges": [{"id": 20, "eventId": 5, "name": "Loaded one", "category": "WEB", "points": 100,
                 "status": "OPEN", "assignee": null, "estimateHours": 1, "hoursSpent": 0, "solvedAt": null,
                 "firstBlood": false}]}""";

    @Autowired
    private WebApplicationContext context;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void theStateHoldsTheDemoData() throws Exception {
        mvc.perform(get("/api/state"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.events", hasSize(2)))
                .andExpect(jsonPath("$.players", hasSize(4)))
                .andExpect(jsonPath("$.challenges", hasSize(16)))
                .andExpect(jsonPath("$.notes.length()").value(2))
                .andExpect(jsonPath("$.notes['8']").exists())
                .andExpect(jsonPath("$.activities[0].kind").exists());
    }

    @Test
    void theSavedStateCanBeLoadedAgain() throws Exception {
        String saved = state();
        load(SMALL).andExpect(status().isNoContent());

        load(saved).andExpect(status().isNoContent());

        mvc.perform(get("/api/state")).andExpect(content().json(saved, JsonCompareMode.STRICT));
    }

    @Test
    void aLoadedFileReplacesTheDemoData() throws Exception {
        load(SMALL).andExpect(status().isNoContent());

        mvc.perform(get("/api/events")).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(get("/api/events/5/challenges")).andExpect(jsonPath("$[0].name").value("Loaded one"));
        mvc.perform(get("/api/events/1/challenges")).andExpect(status().isNotFound());
    }

    @Test
    void anOldFileWithPlainNotesStillLoads() throws Exception {
        load(SMALL.replace("}]}", "}], \"notes\": {\"20\": \"old note\"}}")).andExpect(status().isNoContent());

        mvc.perform(get("/api/events/5/notes/details")).andExpect(content().json(
                "{\"20\": {\"text\": \"old note\", \"author\": null, \"updatedAt\": null}}",
                JsonCompareMode.STRICT));
    }

    @Test
    void anEmptyNoteDetailsEntryIsIgnored() throws Exception {
        load(SMALL.replace("}]}", "}], \"notes\": {\"20\": \"x\"}, \"noteDetails\": {\"20\": null}}"))
                .andExpect(status().isNoContent());
    }

    @Test
    void aRefusedFileSaysWhyAndChangesNothing() throws Exception {
        String before = state();
        String twice = "\"events\": [{\"id\": 5, \"name\": \"Twin\"}, ";

        refused(SMALL.replace("\"version\": 1", "\"version\": 2"),
                "This file has version 2, this hub reads version 1.");
        refused(SMALL.replace("\"version\": 1,", ""), "This file has no version, this hub reads version 1.");
        refused("{\"version\": 1, \"players\": [{\"name\": \"Robin\", \"availableHours\": 5}]}",
                "The file must contain at least one event.");
        refused("{\"version\": 1, \"events\": [{\"id\": 5, \"name\": \"Loaded CTF\"}], \"players\": []}",
                "The file must contain at least one player.");
        refused(SMALL.replace("\"eventId\": 5", "\"eventId\": 6"),
                "Challenge Loaded one belongs to an event that is not in the file.");
        refused(SMALL.replace("\"events\": [", twice), "The file contains the same id twice.");

        mvc.perform(get("/api/state")).andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void aFileWithAnImpossibleValueSaysWhich() throws Exception {
        String before = state();

        refused(SMALL.replace("\"points\": 100", "\"points\": 5000"),
                "Challenge Loaded one: Points must be a number from 1 to 1000.");
        refused(SMALL.replace("\"points\": 100", "\"points\": 1.7"), "Check the value of \"challenges[0].points\".");
        refused(SMALL.replace("\"WEB\"", "1"), "Check the value of \"challenges[0].category\".");
        refused(SMALL.replace("\"availableHours\": 5", "\"availableHours\": 1e999"),
                "Player Robin: Available hours must be a number from 0 to 48.");

        mvc.perform(get("/api/state")).andExpect(content().json(before, JsonCompareMode.STRICT));
    }

    @Test
    void wholeAndDecimalHoursAreAccepted() throws Exception {
        for (String hours : new String[] { "2", "2.0", "0.5" }) {
            mvc.perform(put("/api/challenges/5/details").contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\":\"N\",\"category\":\"WEB\",\"points\":150,\"estimateHours\":" + hours + "}"))
                    .andExpect(status().isOk());
        }
    }

    private String state() throws Exception {
        return mvc.perform(get("/api/state")).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
    }

    private ResultActions load(String body) throws Exception {
        return mvc.perform(put("/api/state").contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private void refused(String body, String detail) throws Exception {
        load(body).andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value(detail));
    }
}
