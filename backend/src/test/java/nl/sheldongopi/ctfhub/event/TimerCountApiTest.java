package nl.sheldongopi.ctfhub.event;

import static org.hamcrest.Matchers.closeTo;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Duration;
import java.time.Instant;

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

/** The stop that counts, through the real controller and JSON. Challenge 5 has 2 hours, 10 is open. */
@SpringBootTest
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class TimerCountApiTest {

    @Autowired
    private WebApplicationContext context;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    private void start(long id, Duration ago) throws Exception {
        mvc.perform(put("/api/challenges/" + id + "/timer").contentType(MediaType.APPLICATION_JSON)
                .content("{\"startedAt\": \"" + Instant.now().minus(ago) + "\"}")).andExpect(status().isOk());
    }

    private ResultActions stop(long id, String query) throws Exception {
        return mvc.perform(delete("/api/challenges/" + id + "/timer?" + query));
    }

    @Test
    void theAnswerIsTheChallengeAndTheAddedHours() throws Exception {
        start(5, Duration.ofMinutes(30));

        stop(5, "count=true&maxHours=8").andExpect(status().isOk())
                .andExpect(jsonPath("$.added").value(0.5))
                .andExpect(jsonPath("$.challenge.id").value(5))
                .andExpect(jsonPath("$.challenge.hoursSpent").value(2.5));
        stop(5, "count=true&maxHours=8&solve=true").andExpect(status().isOk())
                .andExpect(jsonPath("$.added").value(0.0))
                .andExpect(jsonPath("$.challenge.status").value("SOLVED"))
                .andExpect(jsonPath("$.challenge.hoursSpent").value(2.5));
    }

    @Test
    void aLongTimerIsAConflictThatSaysHowLong() throws Exception {
        start(5, Duration.ofHours(2));

        stop(5, "count=true&maxHours=1.5").andExpect(status().isConflict())
                .andExpect(jsonPath("$.elapsedHours").value(closeTo(2, 0.02)))
                .andExpect(jsonPath("$.detail").value("This timer ran longer than maxHours, so it was not stopped."));

        mvc.perform(get("/api/events/1/timers")).andExpect(jsonPath("$['5']").exists());
    }

    @Test
    void aLimitThatIsNoNumberIsRefusedAndNotReadAsNoLimit() throws Exception {
        start(5, Duration.ofHours(2));

        stop(5, "count=true&maxHours=NaN").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Check the value of \"maxHours\"."));

        mvc.perform(get("/api/events/1/timers")).andExpect(jsonPath("$['5']").exists());
    }

    @Test
    void refusalsAreFriendly() throws Exception {
        start(10, Duration.ofHours(1));

        stop(10, "count=true&solve=true").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Pick an assignee before setting this status"));
        stop(10, "count=true&maxHours=many").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Check the value of \"maxHours\"."));
        stop(10, "count=maybe").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Check the value of \"count\"."));
        stop(999, "count=true").andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Challenge 999 does not exist."));

        mvc.perform(get("/api/events/1/timers")).andExpect(jsonPath("$['10']").exists());
    }

    @Test
    void withoutCountTheTimerComesBackAndNothingIsAdded() throws Exception {
        start(5, Duration.ofHours(1));

        stop(5, "count=false&solve=true").andExpect(status().isOk()).andExpect(jsonPath("$.startedAt").exists());

        mvc.perform(get("/api/events/1/challenges"))
                .andExpect(jsonPath("$[?(@.id == 5 && @.hoursSpent == 2.0 && @.status == 'IN_PROGRESS')]").exists());
    }
}
