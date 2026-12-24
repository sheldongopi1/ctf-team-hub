package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;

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

/** The work timers through the real controller and JSON. Challenge 10 is open in event 1. */
@SpringBootTest
// Timers change the shared demo data, so no other test may get the same application afterwards.
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class TimerApiTest {

    @Autowired
    private WebApplicationContext context;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void aStartedTimerIsListedForItsEventOnly() throws Exception {
        start(10, "{\"player\": \"Maya\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.player").value("Maya"))
                .andExpect(jsonPath("$.startedAt").exists());

        mvc.perform(get("/api/events/1/timers")).andExpect(jsonPath("$['10'].player").value("Maya"));
        mvc.perform(get("/api/events/2/timers")).andExpect(content().json("{}"));
        // Starting is not news.
        mvc.perform(get("/api/events/1/activity"))
                .andExpect(jsonPath("$[?(@.challengeId == 10)]").isEmpty());
    }

    @Test
    void theNameIsOptional() throws Exception {
        start(10, "{}").andExpect(status().isOk()).andExpect(jsonPath("$.player").value((Object) null));
    }

    @Test
    void aSecondStartKeepsTheFirstTimer() throws Exception {
        start(10, "{\"player\": \"Maya\"}");

        start(10, "{\"player\": \"Jax\"}").andExpect(status().isOk()).andExpect(jsonPath("$.player").value("Maya"));
    }

    @Test
    void stopReturnsTheTimerOnce() throws Exception {
        start(10, "{\"player\": \"Maya\"}");

        mvc.perform(delete("/api/challenges/10/timer"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.player").value("Maya"))
                .andExpect(jsonPath("$.startedAt").exists());

        mvc.perform(delete("/api/challenges/10/timer"))
                .andExpect(status().isNoContent())
                .andExpect(content().string(""));
        mvc.perform(get("/api/events/1/timers")).andExpect(content().json("{}", JsonCompareMode.STRICT));
    }

    @Test
    void solvingOrDeletingRemovesTheTimer() throws Exception {
        start(10, "{}");
        start(11, "{}");

        mvc.perform(put("/api/challenges/10").contentType(MediaType.APPLICATION_JSON)
                .content("{\"status\": \"SOLVED\", \"assignee\": \"Maya\", \"hoursSpent\": 1, \"firstBlood\": false}"))
                .andExpect(status().isOk());
        mvc.perform(delete("/api/challenges/11")).andExpect(status().isNoContent());

        mvc.perform(get("/api/state")).andExpect(jsonPath("$.timers.length()").value(0));
        start(10, "{}").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("This challenge is already solved."));
    }

    @Test
    void unknownIdsAndPlayersAreRefused() throws Exception {
        start(999, "{}").andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Challenge 999 does not exist."));
        mvc.perform(delete("/api/challenges/999/timer")).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Challenge 999 does not exist."));
        mvc.perform(get("/api/events/99/timers")).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Event 99 does not exist."));
        start(10, "{\"player\": \"Mallory\"}").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Unknown player: Mallory"));
    }

    @Test
    void anEarlierStartIsKeptOnlyWithinEightHours() {
        Instant now = Instant.parse("2027-01-16T12:00:00Z");
        EventStore store = new EventStore(Clock.fixed(now, ZoneOffset.UTC));
        Instant eightHoursAgo = now.minus(Duration.ofHours(8));

        assertThat(store.startTimer(10, null, eightHoursAgo).orElseThrow().startedAt()).isEqualTo(eightHoursAgo);
        assertThat(store.startTimer(11, null, eightHoursAgo.minusSeconds(1)).orElseThrow().startedAt())
                .isEqualTo(now);
        assertThat(store.startTimer(12, null, now.plusSeconds(1)).orElseThrow().startedAt()).isEqualTo(now);
    }

    @Test
    void aLoadedFileIsCheckedAndItsStaleTimersAreDropped() throws Exception {
        String file = """
                {"version": 1,
                 "events": [{"id": 5, "name": "Loaded CTF", "start": "2027-01-16T09:00:00Z",
                     "end": "2027-01-17T09:00:00Z"}],
                 "players": [{"name": "Robin", "availableHours": 5}],
                 "challenges": [{"id": 20, "eventId": 5, "name": "Loaded one", "category": "WEB", "points": 100,
                     "status": "%s", "assignee": "%s", "estimateHours": 1, "hoursSpent": 0, "solvedAt": %s,
                     "firstBlood": false}],
                 "timers": {"20": {"player": "%s", "startedAt": %s}, "77": {"player": null, "startedAt": null}}}""";
        String time = "\"2027-01-16T10:00:00Z\"";

        load(file.formatted("IN_PROGRESS", "Robin", "null", "Mallory", time)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Challenge Loaded one: Unknown player: Mallory"));
        load(file.formatted("IN_PROGRESS", "Robin", "null", "Robin", "null")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Challenge Loaded one: The timer misses its start time."));

        load(file.formatted("IN_PROGRESS", "Robin", "null", "Robin", time)).andExpect(status().isNoContent());
        mvc.perform(get("/api/events/5/timers")).andExpect(jsonPath("$['20'].player").value("Robin"));
        mvc.perform(get("/api/state")).andExpect(jsonPath("$.timers.length()").value(1));

        load(file.formatted("SOLVED", "Robin", time, "Robin", time)).andExpect(status().isNoContent());
        mvc.perform(get("/api/state")).andExpect(jsonPath("$.timers.length()").value(0));
    }

    private ResultActions start(long challengeId, String body) throws Exception {
        return mvc.perform(put("/api/challenges/" + challengeId + "/timer").contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    private ResultActions load(String body) throws Exception {
        return mvc.perform(put("/api/state").contentType(MediaType.APPLICATION_JSON).content(body));
    }
}
