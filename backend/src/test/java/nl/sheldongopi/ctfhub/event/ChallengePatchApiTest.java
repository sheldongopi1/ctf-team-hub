package nl.sheldongopi.ctfhub.event;

import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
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

/** The PATCH through the real controller and JSON; ChallengePatchTest has the rules. */
@SpringBootTest
@DirtiesContext
class ChallengePatchApiTest {

    @Autowired
    private WebApplicationContext context;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    private ResultActions send(long id, String body) throws Exception {
        return mvc.perform(patch("/api/challenges/" + id).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    @Test
    void answersWithTheWholeChallenge() throws Exception {
        // Challenge 9 is stuck, by Jax, with 3 hours.
        send(9, "{\"addHours\":0.5}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Heap of Trouble"))
                .andExpect(jsonPath("$.status").value("STUCK"))
                .andExpect(jsonPath("$.assignee").value("Jax"))
                .andExpect(jsonPath("$.hoursSpent").value(3.5));
        send(9, "{\"assignee\":null}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.assignee").value(nullValue()))
                .andExpect(jsonPath("$.hoursSpent").value(3.5));
    }

    @Test
    void refusalsSayWhy() throws Exception {
        refused(10, "{\"status\":\"IN_PROGRESS\"}", 400, "Pick an assignee before setting this status");
        refused(10, "{}", 400, "Send at least one field to change.");
        refused(10, "{\"solvedAt\":5}", 400, "Unknown field \"solvedAt\".");
        refused(10, "", 400, "The request has no body.");
        refused(10, "{", 400, "The request body is not valid JSON.");
        refused(999, "{\"status\":\"STUCK\"}", 404, "Challenge 999 does not exist.");
    }

    private void refused(long id, String body, int code, String detail) throws Exception {
        send(id, body).andExpect(status().is(code)).andExpect(jsonPath("$.detail").value(detail));
    }
}
