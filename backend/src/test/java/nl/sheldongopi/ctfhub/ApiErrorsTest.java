package nl.sheldongopi.ctfhub;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** Every wrong request gets a status and a "detail" a player can read, and changes nothing. */
@SpringBootTest(properties = "assistant.adapter=rule-based")
// A wrongly accepted request would change the demo data for later test classes.
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class ApiErrorsTest {

    private static final String EVENT =
            "{\"name\":\"E\",\"start\":\"2027-03-01T09:00:00Z\",\"end\":\"2027-03-02T09:00:00Z\"}";
    private static final String DETAILS = "{\"name\":\"N\",\"category\":\"WEB\",\"points\":150,\"estimateHours\":2}";
    private static final String UPDATE =
            "{\"status\":\"OPEN\",\"assignee\":null,\"hoursSpent\":0,\"firstBlood\":false}";
    private static final String HOURS = "{\"availableHours\":1}";
    private static final String NOTE = "{\"text\":\"x\"}";
    private static final String QUESTION = "{\"question\":\"Who is free?\"}";
    private static final String STATE = "{\"version\":1,\"events\":[{\"id\":5,\"name\":\"a\"}],"
            + "\"players\":[{\"name\":\"R\",\"availableHours\":1}]}";

    private static final String POINTS = "Points must be a number from 1 to 1000.";
    private static final String CATEGORY = "Pick a category: WEB, CRYPTO, PWN, REVERSING, FORENSICS or MISC.";
    private static final String STATUS = "Pick a status: OPEN, IN_PROGRESS, STUCK or SOLVED.";
    private static final String SPENT = "Hours spent must be a number from 0 to 1000.";
    private static final String AVAILABLE = "Available hours must be a number from 0 to 48.";
    private static final String ASK = "Ask a question of at most 500 characters.";
    private static final String DAMAGED = "The file is damaged: an entry misses a field.";

    private record Case(String method, String path, String body, int status, String detail) {
    }

    @Autowired
    private WebApplicationContext context;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void unknownThingsAreNamed() throws Exception {
        String event = "Event 999 does not exist.";
        String challenge = "Challenge 999 does not exist.";
        check(new Case("GET", "/api/events/999/challenges", null, 404, event),
                new Case("GET", "/api/events/999/capacity", null, 404, event),
                new Case("GET", "/api/events/999/progress", null, 404, event),
                new Case("GET", "/api/events/999/game", null, 404, event),
                new Case("GET", "/api/events/999/activity", null, 404, event),
                new Case("GET", "/api/events/999/notes", null, 404, event),
                new Case("PUT", "/api/events/999", EVENT, 404, event),
                new Case("DELETE", "/api/events/999", null, 404, event),
                new Case("POST", "/api/events/999/challenges", DETAILS, 404, event),
                new Case("POST", "/api/events/999/assistant", QUESTION, 404, event),
                new Case("PUT", "/api/challenges/999", UPDATE, 404, challenge),
                new Case("PUT", "/api/challenges/999/notes", NOTE, 404, challenge),
                new Case("PUT", "/api/challenges/999/details", DETAILS, 404, challenge),
                new Case("DELETE", "/api/challenges/999", null, 404, challenge),
                new Case("PUT", "/api/players/Mallory", HOURS, 404, "Player Mallory does not exist."),
                new Case("PUT", "/api/challenges/10", UPDATE.replace("null", "\"Mallory\""), 400,
                        "Unknown player: Mallory"),
                new Case("GET", "/api/events/abc/challenges", null, 400,
                        "The id in the address must be a whole number, not \"abc\"."),
                new Case("DELETE", "/api/challenges/1.5", null, 400,
                        "The id in the address must be a whole number, not \"1.5\"."));
    }

    @Test
    void wrongBodiesSayWhatToFix() throws Exception {
        String challenges = "/api/events/1/challenges";
        String name = "Give the challenge a name of at most 80 characters.";
        String estimate = "The estimate must be more than 0 and at most 48 hours.";
        check(new Case("POST", challenges, "", 400, "The request has no body."),
                new Case("POST", challenges, "{bad", 400, "The request body is not valid JSON."),
                new Case("POST", challenges, "[]", 400, "The request body does not have the expected shape."),
                new Case("POST", challenges, DETAILS.replace("\"N\"", "\" \""), 400, name),
                new Case("POST", challenges, DETAILS.replace("N", "x".repeat(81)), 400, name),
                new Case("POST", challenges, DETAILS.replace("\"WEB\"", "\"NOPE\""), 400, CATEGORY),
                new Case("POST", challenges, DETAILS.replace("\"WEB\"", "null"), 400, CATEGORY),
                new Case("POST", challenges, DETAILS.replace("150", "\"abc\""), 400, POINTS),
                new Case("POST", challenges, DETAILS.replace("150", "null"), 400, POINTS),
                new Case("POST", challenges, DETAILS.replace("\"points\":150,", ""), 400, POINTS),
                new Case("POST", challenges, DETAILS.replace("150", "-5"), 400, POINTS),
                new Case("POST", challenges, DETAILS.replace(":2}", ":0}"), 400, estimate),
                new Case("PUT", "/api/challenges/5/details", DETAILS.replace(":2}", ":-1}"), 400, estimate),
                new Case("POST", challenges, DETAILS.replace("150", "0").replace(":2}", ":0}"), 400,
                        POINTS + " " + estimate),
                new Case("PUT", "/api/challenges/10", UPDATE.replace("\"OPEN\"", "\"DONE\""), 400, STATUS),
                new Case("PUT", "/api/challenges/10", UPDATE.replace("\"OPEN\"", "null"), 400, STATUS),
                new Case("PUT", "/api/challenges/10", UPDATE.replace(":0", ":-1"), 400, SPENT),
                new Case("PUT", "/api/challenges/10", UPDATE.replace(":0", ":1000.5"), 400, SPENT),
                new Case("PUT", "/api/challenges/10", UPDATE.replace(":0", ":1e999"), 400, SPENT),
                new Case("PUT", "/api/challenges/10", UPDATE.replace(",\"firstBlood\":false", ""), 400,
                        "First blood must be true or false."),
                new Case("POST", "/api/events", EVENT.replace("\"E\"", "\"\""), 400,
                        "Give the event a name of at most 60 characters."),
                new Case("POST", "/api/events", EVENT.replace("2027-03-01T09:00:00Z", "tomorrow"), 400,
                        "Give the event a valid start time."),
                new Case("PUT", "/api/events/1", EVENT.replace("\"2027-03-02T09:00:00Z\"", "null"), 400,
                        "Give the event a valid end time."),
                new Case("PUT", "/api/players/Maya", "{}", 400, AVAILABLE),
                new Case("PUT", "/api/players/Maya", HOURS.replace("1", "\"x\""), 400, AVAILABLE),
                new Case("PUT", "/api/players/Maya", HOURS.replace("1", "1000000"), 400, AVAILABLE),
                new Case("PUT", "/api/challenges/10/notes", "{}", 400,
                        "A note must be text of at most 2000 characters."),
                new Case("POST", "/api/events/1/assistant", "{}", 400, ASK),
                new Case("POST", "/api/events/1/assistant", QUESTION.replace("Who is free?", "a".repeat(501)), 400,
                        ASK));
    }

    @Test
    void aDamagedStateFileIsRefused() throws Exception {
        check(new Case("PUT", "/api/state", "", 400, "The request has no body."),
                new Case("PUT", "/api/state", STATE.replace("{\"id\":5,\"name\":\"a\"}", "null"), 400, DAMAGED),
                new Case("PUT", "/api/state", STATE.replace("{\"name\":\"R\",\"availableHours\":1}", "null"), 400,
                        DAMAGED),
                new Case("PUT", "/api/state", STATE.replace("}]}", "}],\"challenges\":[null]}"), 400, DAMAGED),
                new Case("PUT", "/api/state", STATE.replace("}]}", "}],\"activities\":[null]}"), 400, DAMAGED),
                new Case("PUT", "/api/state", STATE.replace("}]}", "}],\"notes\":{\"1\":null}}"), 400, DAMAGED),
                new Case("PUT", "/api/state", STATE.replace("\"id\":5", "\"id\":\"x\""), 400,
                        "Check the value of \"events[0].id\"."));
    }

    @Test
    void sloppyJsonIsRefused() throws Exception {
        String challenges = "/api/events/1/challenges";
        check(new Case("POST", challenges, DETAILS.replace("150", "1.7"), 400, POINTS),
                new Case("POST", challenges, DETAILS.replace("150", "150.0"), 400, POINTS),
                new Case("PUT", "/api/challenges/5/details", DETAILS.replace("150", "1.7"), 400, POINTS),
                new Case("POST", challenges, DETAILS.replace("\"WEB\"", "1"), 400, CATEGORY),
                new Case("POST", challenges, DETAILS.replace("\"WEB\"", "\"1\""), 400, CATEGORY),
                new Case("PUT", "/api/challenges/10", UPDATE.replace("\"OPEN\"", "0"), 400, STATUS),
                new Case("PUT", "/api/challenges/10", UPDATE.replace("\"OPEN\"", "\"0\""), 400, STATUS));
    }

    /** Sends each request and checks at the end that the whole store is still the same. */
    private void check(Case... cases) throws Exception {
        String before = state();
        for (Case c : cases) {
            var call = request(HttpMethod.valueOf(c.method()), c.path()).contentType(MediaType.APPLICATION_JSON);
            if (c.body() != null) {
                call.content(c.body());
            }
            mvc.perform(call)
                    .andExpect(status().is(c.status()))
                    .andExpect(jsonPath("$.detail").value(c.detail()));
        }
        assertThat(state()).isEqualTo(before);
    }

    private String state() throws Exception {
        return mvc.perform(request(HttpMethod.GET, "/api/state")).andReturn().getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
    }
}
