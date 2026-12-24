package nl.sheldongopi.ctfhub.plan;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

@SpringBootTest
// Other tests change the in-memory store, so start from fresh demo data.
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_CLASS)
class PlanApiTest {

    @Autowired
    private WebApplicationContext context;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void suggestsWhoTakesTheOpenChallengesOfTheLiveDemoEvent() throws Exception {
        mvc.perform(get("/api/events/1/plan"))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        {
                          "suggestions": [
                            {"challengeId": 12, "challenge": "Lattice Lunch", "player": "Sheldon",
                             "points": 450, "estimateHours": 6.0,
                             "reason": "Sheldon has the most time free (6 h)."},
                            {"challengeId": 11, "challenge": "Crackme 1", "player": "Maya",
                             "points": 250, "estimateHours": 4.0,
                             "reason": "Maya has the most time free (5.5 h)."}
                          ],
                          "leftOver": [
                            {"challengeId": 10, "challenge": "Stack Smash",
                             "reason": "Needs 5 h; nobody has that much free."}
                          ]
                        }""", JsonCompareMode.STRICT));
    }

    @Test
    void anUnknownEventIsNotFound() throws Exception {
        mvc.perform(get("/api/events/99/plan"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Event 99 does not exist."));
    }
}
