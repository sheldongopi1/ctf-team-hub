package nl.sheldongopi.ctfhub.event;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** Managing the team through the real controller and JSON; {@link PlayerStoreTest} has the rules. */
@SpringBootTest
// These tests change the shared demo data, so no other test may get the same application afterwards.
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class PlayerApiTest {

    private static final String NAME_RULE =
            "Give the player a name of 1 to 40 characters, without line breaks or slashes and not just dots.";
    private static final String HOURS_RULE = "Available hours must be a number from 0 to 48.";

    @Autowired
    private WebApplicationContext context;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    private ResultActions add(String body) throws Exception {
        return mvc.perform(post("/api/players").contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private ResultActions rename(String player, String body) throws Exception {
        return mvc.perform(post("/api/players/{name}/rename", player).contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private static void refused(ResultActions result, String detail) throws Exception {
        result.andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value(detail));
    }

    @Test
    void aPlayerIsAddedWithATrimmedName() throws Exception {
        add("{\"name\": \"  Robin H.  \", \"availableHours\": 7.5}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Robin H."))
                .andExpect(jsonPath("$.availableHours").value(7.5));

        mvc.perform(get("/api/players")).andExpect(jsonPath("$[4].name").value("Robin H."));
        add("{\"name\": \"" + "a".repeat(40) + "\", \"availableHours\": 0}").andExpect(status().isCreated());
        refused(add("{\"name\": \"maya\", \"availableHours\": 1}"), "Maya is already a player.");
    }

    @Test
    void wrongNamesAndHoursAreRefused() throws Exception {
        for (String name : new String[] { "", "   ", "a".repeat(41), "a\\nb", "a\\u0007b", "a\\u2028b", "a/b", "a\\\\b",
                ".", ".." }) {
            refused(add("{\"name\": \"" + name + "\", \"availableHours\": 1}"), NAME_RULE);
            refused(rename("Maya", "{\"name\": \"" + name + "\"}"), NAME_RULE);
        }
        refused(add("{\"availableHours\": 1}"), NAME_RULE);
        refused(rename("Maya", "{}"), NAME_RULE);
        refused(add("{\"name\": \"Robin\"}"), HOURS_RULE);
        refused(add("{\"name\": \"Robin\", \"availableHours\": 49}"), HOURS_RULE);
        refused(add("{\"name\": \"Robin\", \"availableHours\": \"many\"}"), HOURS_RULE);
        mvc.perform(get("/api/players")).andExpect(jsonPath("$.length()").value(4));
    }

    @Test
    void aNameThatCannotBeSeenOrPutInAnAddressIsRefused() throws Exception {
        // A no-break space, a zero width space, both, and half an emoji.
        for (String name : new String[] { "\\u00a0", "\\u200b", "\\u200b\\u00a0", "a\\ud83d" }) {
            refused(add("{\"name\": \"" + name + "\", \"availableHours\": 1}"), NAME_RULE);
            refused(rename("Maya", "{\"name\": \"" + name + "\"}"), NAME_RULE);
        }
        // A whole emoji, also one that is joined with an invisible character.
        add("{\"name\": \"\\ud83d\\udc69\\u200d\\ud83d\\udcbb\", \"availableHours\": 1}").andExpect(status().isCreated());
    }

    @Test
    void anAccentWrittenInAnotherWayIsTheSameName() throws Exception {
        add("{\"name\": \"Ren\\u00e9\", \"availableHours\": 1}").andExpect(status().isCreated());

        refused(add("{\"name\": \"RENE\\u0301\", \"availableHours\": 1}"), "Ren\u00e9 is already a player.");
        refused(rename("Maya", "{\"name\": \"Rene\\u0301\"}"), "Ren\u00e9 is already a player.");
    }

    @Test
    void aRenamedPlayerIsFoundUnderTheNewNameOnly() throws Exception {
        rename("Maya", "{\"name\": \" Mia? 100% \"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Mia? 100%"))
                .andExpect(jsonPath("$.availableHours").value(8.0));

        mvc.perform(put("/api/players/{name}", "Mia? 100%").contentType(MediaType.APPLICATION_JSON)
                .content("{\"availableHours\": 3}")).andExpect(status().isOk());
        rename("Maya", "{\"name\": \"Robin\"}").andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Player Maya does not exist."));
    }

    @Test
    void aRemovalSaysWhatItChanged() throws Exception {
        mvc.perform(put("/api/challenges/7/timer").contentType(MediaType.APPLICATION_JSON)
                .content("{\"player\": \"Noor\"}")).andExpect(status().isOk());

        mvc.perform(delete("/api/players/Noor"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unassigned").value(3))
                .andExpect(jsonPath("$.timersStopped").value(1));

        mvc.perform(delete("/api/players/Noor")).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Player Noor does not exist."));
    }

    @Test
    void theStateAfterARemovalLoadsAgain() throws Exception {
        mvc.perform(delete("/api/players/Noor")).andExpect(status().isOk());
        String state = mvc.perform(get("/api/state")).andExpect(jsonPath("$.formerPlayers[0]").value("Noor"))
                .andReturn().getResponse().getContentAsString();

        mvc.perform(put("/api/state").contentType(MediaType.APPLICATION_JSON).content(state))
                .andExpect(status().isNoContent());
        // Every panel and the assistant cope with a solver who is not in the team.
        for (String panel : new String[] { "capacity", "progress", "game", "activity", "attention", "plan" }) {
            mvc.perform(get("/api/events/1/" + panel)).andExpect(status().isOk());
        }
        ask("Who solved Packet Soup?", "Packet Soup (FORENSICS, 200 points) is solved, with Noor, 2 h spent of an estimated 2 h.");
        ask("What is Noor working on?", "I do not know which player you mean. Use their name as it is on the board.");
    }

    private void ask(String question, String answer) throws Exception {
        mvc.perform(post("/api/events/1/assistant").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\": \"" + question + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.text").value(answer));
    }
}
