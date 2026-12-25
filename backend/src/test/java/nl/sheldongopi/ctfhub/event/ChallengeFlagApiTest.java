package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** The flag through the real controller and JSON; ChallengeFlagTest has the rules. */
@SpringBootTest
@DirtiesContext
@ExtendWith(OutputCaptureExtension.class)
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

    // Challenges 7 and 8, for the same reason as below.
    @Test
    void aConflictAnswersWithTheCurrentFlagAndKeepsItOutOfTheLogs(CapturedOutput output) throws Exception {
        send(patch("/api/challenges/7"), "{\"flag\":\"BIG{kept_secret}\",\"expectedFlag\":null}")
                .andExpect(status().isOk());
        send(patch("/api/challenges/7"), "{\"flag\":\"BIG{other}\",\"expectedFlag\":null}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.status").value(409))
                .andExpect(jsonPath("$.detail").value("Another flag was saved for this challenge."))
                .andExpect(jsonPath("$.flag").value("BIG{kept_secret}"));
        // No flag now is a JSON null, not a missing field.
        send(patch("/api/challenges/8"), "{\"flag\":\"BIG{other}\",\"expectedFlag\":\"BIG{gone}\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.flag").value(nullValue()));
        send(patch("/api/challenges/7"), "{\"expectedFlag\":null}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Send expectedFlag only together with flag."));

        assertThat(output.getAll()).doesNotContain("BIG{kept_secret}");
    }

    // Challenge 6, so the log of challenge 5 above stays as that test expects.
    @Test
    void aLineBreakInAFlagIsABadRequest() throws Exception {
        send(patch("/api/challenges/6"), "{\"flag\":\"BIG{a\\nb}\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("A flag must be one line of text."));
    }
}
