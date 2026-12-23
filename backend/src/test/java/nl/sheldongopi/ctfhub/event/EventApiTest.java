package nl.sheldongopi.ctfhub.event;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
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
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** Integration tests: real controller, validation, JSON and store, without a network port. */
@SpringBootTest
// The store keeps state in memory, so each test gets a fresh application with fresh demo data.
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class EventApiTest {

    @Autowired
    private WebApplicationContext context;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void listsEventsPlayersAndTheChallengesOfOneEvent() throws Exception {
        mvc.perform(get("/api/events"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].name").value("Nebula Nights CTF"));
        mvc.perform(get("/api/players"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].name", hasItem("Sheldon")));
        mvc.perform(get("/api/events/2/challenges"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(4)))
                .andExpect(jsonPath("$[*].status", hasItem("STUCK")));
    }

    @Test
    void anUnknownEventIsNotFound() throws Exception {
        mvc.perform(get("/api/events/999/challenges")).andExpect(status().isNotFound());
    }

    @Test
    void solvingAChallengeIsSavedAndVisibleOnTheBoard() throws Exception {
        mvc.perform(put("/api/challenges/10").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "SOLVED", "assignee": "Maya", "hoursSpent": 4.5, "firstBlood": true}"""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SOLVED"))
                .andExpect(jsonPath("$.solvedAt", notNullValue()));

        mvc.perform(get("/api/events/1/challenges"))
                .andExpect(jsonPath("$[?(@.id == 10)].assignee").value("Maya"))
                .andExpect(jsonPath("$[?(@.id == 10)].hoursSpent").value(4.5))
                .andExpect(jsonPath("$[?(@.id == 10)].firstBlood").value(true));
    }

    @Test
    void aBrokenBoardRuleIsABadRequestWithAReason() throws Exception {
        mvc.perform(put("/api/challenges/10").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "IN_PROGRESS", "assignee": null, "hoursSpent": 0, "firstBlood": false}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Pick an assignee before setting this status"));
    }

    @Test
    void invalidInputIsABadRequest() throws Exception {
        mvc.perform(put("/api/challenges/10").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "OPEN", "assignee": null, "hoursSpent": -1, "firstBlood": false}"""))
                .andExpect(status().isBadRequest());
        mvc.perform(put("/api/challenges/10").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "DONE", "assignee": null, "hoursSpent": 0, "firstBlood": false}"""))
                .andExpect(status().isBadRequest());
    }

    @Test
    void capacityShowsWhoIsOverloadedAndChangesWhenTheBoardChanges() throws Exception {
        mvc.perform(get("/api/events/1/capacity"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.players", hasSize(4)))
                .andExpect(jsonPath("$.players[?(@.name == 'Jax')].overloaded").value(true))
                .andExpect(jsonPath("$.players[?(@.name == 'Sheldon')].overloaded").value(false))
                .andExpect(jsonPath("$.team.availableHours").value(36.0))
                .andExpect(jsonPath("$.team.spentHours").value(18.0));

        // Heap of Trouble (challenge 9) moves from Jax to Maya, with the 3 hours left on it.
        mvc.perform(put("/api/challenges/9").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "STUCK", "assignee": "Maya", "hoursSpent": 3, "firstBlood": false}"""))
                .andExpect(status().isOk());

        mvc.perform(get("/api/events/1/capacity"))
                .andExpect(jsonPath("$.players[?(@.name == 'Jax')].overloaded").value(false))
                .andExpect(jsonPath("$.players[?(@.name == 'Maya')].plannedHours").value(3.5));
        mvc.perform(get("/api/events/999/capacity")).andExpect(status().isNotFound());
    }

    @Test
    void progressGrowsWhenAChallengeIsSolved() throws Exception {
        mvc.perform(get("/api/events/1/progress"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalPoints").value(2800))
                .andExpect(jsonPath("$.totalByCategory.CRYPTO").value(1000))
                .andExpect(jsonPath("$.points[0].solvedPoints").value(0))
                .andExpect(jsonPath("$.points[-1:].solvedPoints").value(600));

        mvc.perform(put("/api/challenges/5").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "SOLVED", "assignee": "Sheldon", "hoursSpent": 3, "firstBlood": false}"""))
                .andExpect(status().isOk());

        mvc.perform(get("/api/events/1/progress"))
                .andExpect(jsonPath("$.points[-1:].solvedPoints").value(800))
                .andExpect(jsonPath("$.points[-1:].solvedByCategory.CRYPTO").value(200));
        mvc.perform(get("/api/events/999/progress")).andExpect(status().isNotFound());
    }

    @Test
    void gameShowsTheLeaderboardAndLevelsUpAfterASolve() throws Exception {
        mvc.perform(get("/api/events/1/game"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.leaderboard", hasSize(4)))
                .andExpect(jsonPath("$.leaderboard[0].name").value("Jax"))
                .andExpect(jsonPath("$.leaderboard[0].badges[0].title").value("Speedrunner"))
                .andExpect(jsonPath("$.leaderboard[?(@.name == 'Sheldon')].level").value(1))
                .andExpect(jsonPath("$.milestones", hasSize(4)))
                .andExpect(jsonPath("$.milestones[0].reached").value(false));

        // Sheldon solves Baby RSA (200 points): 300 XP, so level 2, and the team passes 25%.
        mvc.perform(put("/api/challenges/5").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "SOLVED", "assignee": "Sheldon", "hoursSpent": 3, "firstBlood": false}"""))
                .andExpect(status().isOk());

        mvc.perform(get("/api/events/1/game"))
                .andExpect(jsonPath("$.leaderboard[0].name").value("Sheldon"))
                .andExpect(jsonPath("$.leaderboard[0].level").value(2))
                .andExpect(jsonPath("$.milestones[0].reached").value(true))
                .andExpect(jsonPath("$.milestones[1].reached").value(false));
        mvc.perform(get("/api/events/999/game")).andExpect(status().isNotFound());
    }

    @Test
    void anUnknownChallengeIsNotFound() throws Exception {
        mvc.perform(put("/api/challenges/999").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "OPEN", "assignee": null, "hoursSpent": 0, "firstBlood": false}"""))
                .andExpect(status().isNotFound());
    }
}
