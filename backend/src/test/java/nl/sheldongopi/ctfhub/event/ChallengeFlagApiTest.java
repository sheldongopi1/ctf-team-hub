package nl.sheldongopi.ctfhub.event;

import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** The flag through the real controller and JSON; ChallengeFlagTest has the rules. */
@SpringBootTest
@DirtiesContext
class ChallengeFlagApiTest {

    @Autowired
    private WebApplicationContext context;

    private ResultActions send(MockHttpServletRequestBuilder request, String body) throws Exception {
        return MockMvcBuilders.webAppContextSetup(context).build().perform(request
                .header("X-Hub-Player", "Maya").contentType(MediaType.APPLICATION_JSON).content(body));
    }

    @Test
    void aFullPutFromAnOldPageKeepsTheFlagAndTheLogNamesWhoSavedIt() throws Exception {
        send(patch("/api/challenges/5"), "{\"flag\":\"BIG{some_text}\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.flag").value("BIG{some_text}"));
        send(put("/api/challenges/5"),
                "{\"status\":\"STUCK\",\"assignee\":\"Sheldon\",\"hoursSpent\":2,\"firstBlood\":false}")
                .andExpect(jsonPath("$.flag").value("BIG{some_text}"));
        send(put("/api/challenges/5/details"),
                "{\"name\":\"Baby RSA\",\"category\":\"CRYPTO\",\"points\":200,\"estimateHours\":3}")
                .andExpect(jsonPath("$.flag").value("BIG{some_text}"));
        send(patch("/api/challenges/5"), "{\"flag\":null}").andExpect(jsonPath("$.flag").value(nullValue()));

        var mvc = MockMvcBuilders.webAppContextSetup(context).build();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/challenges/5/activity"))
                .andExpect(jsonPath("$[0].kind").value("FLAG_REMOVED"))
                .andExpect(jsonPath("$[0].text").value("Maya removed the flag from Baby RSA"))
                .andExpect(jsonPath("$[?(@.kind=='FLAG_SAVED')].text").value("Maya saved the flag for Baby RSA"));
    }

    // Challenge 6, so the log of challenge 5 above stays as that test expects.
    @Test
    void aLineBreakInAFlagIsABadRequest() throws Exception {
        send(patch("/api/challenges/6"), "{\"flag\":\"BIG{a\\nb}\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("A flag must be one line of text."));
    }
}
