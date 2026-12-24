package nl.sheldongopi.ctfhub.event;

import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.json.JsonCompareMode;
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

    private static final String EVENT = """
            {"name": "Spring Fling CTF", "start": "2027-03-01T09:00:00Z", "end": "2027-03-02T09:00:00Z"}""";

    @Test
    void anAddedEventIsListedAfterTheExistingOnes() throws Exception {
        mvc.perform(post("/api/events").contentType(MediaType.APPLICATION_JSON).content(EVENT))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(3))
                .andExpect(jsonPath("$.name").value("Spring Fling CTF"))
                .andExpect(jsonPath("$.start").value("2027-03-01T09:00:00Z"))
                .andExpect(jsonPath("$.end").value("2027-03-02T09:00:00Z"));

        mvc.perform(get("/api/events"))
                .andExpect(jsonPath("$", hasSize(3)))
                .andExpect(jsonPath("$[2].id").value(3));
    }

    @Test
    void anEmptyEventAnswersWithEmptyAndZeroValues() throws Exception {
        // One event long ago and one far ahead, because the burn-up depends on "now".
        for (String body : new String[] {EVENT.replace("2027", "2020"), EVENT.replace("2027", "2099")}) {
            mvc.perform(post("/api/events").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isCreated());
        }

        for (int id : new int[] {3, 4}) {
            mvc.perform(get("/api/events/" + id + "/challenges")).andExpect(jsonPath("$", hasSize(0)));
            mvc.perform(get("/api/events/" + id + "/capacity"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.team.spentHours").value(0.0))
                    .andExpect(jsonPath("$.team.plannedHours").value(0.0))
                    .andExpect(jsonPath("$.team.overloaded").value(false));
            mvc.perform(get("/api/events/" + id + "/progress"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.totalPoints").value(0))
                    .andExpect(jsonPath("$.totalByCategory").isEmpty())
                    .andExpect(jsonPath("$.points[-1:].solvedPoints").value(0));
            mvc.perform(get("/api/events/" + id + "/game"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.leaderboard[*].xp", everyItem(is(0))))
                    .andExpect(jsonPath("$.milestones[*].points", everyItem(is(0))))
                    .andExpect(jsonPath("$.milestones[*].reached", everyItem(is(false))));
            mvc.perform(get("/api/events/" + id + "/activity"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$", hasSize(0)));
        }
    }

    @Test
    void invalidEventDetailsAreABadRequest() throws Exception {
        for (String body : new String[] {
                EVENT.replace("Spring Fling CTF", " "),
                EVENT.replace("Spring Fling CTF", "x".repeat(61)),
                EVENT.replace("\"name\": \"Spring Fling CTF\", ", ""),
                EVENT.replace("\"start\": \"2027-03-01T09:00:00Z\", ", ""),
                EVENT.replace(", \"end\": \"2027-03-02T09:00:00Z\"", "")}) {
            mvc.perform(post("/api/events").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        mvc.perform(post("/api/events").contentType(MediaType.APPLICATION_JSON)
                        .content(EVENT.replace("2027-03-02", "2027-03-01")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("The end must be after the start."));
        mvc.perform(post("/api/events").contentType(MediaType.APPLICATION_JSON)
                        .content(EVENT.replace("2027-03-02", "2027-03-09")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("An event can last at most 7 days."));

        mvc.perform(get("/api/events")).andExpect(jsonPath("$", hasSize(2)));
    }

    @Test
    void anEventCanBeEditedAndKeepsItsChallenges() throws Exception {
        mvc.perform(put("/api/events/2").contentType(MediaType.APPLICATION_JSON).content(EVENT))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(2))
                .andExpect(jsonPath("$.name").value("Spring Fling CTF"))
                .andExpect(jsonPath("$.start").value("2027-03-01T09:00:00Z"))
                .andExpect(jsonPath("$.end").value("2027-03-02T09:00:00Z"));

        mvc.perform(get("/api/events"))
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[1].name").value("Spring Fling CTF"));
        mvc.perform(get("/api/events/2/challenges")).andExpect(jsonPath("$", hasSize(4)));
        mvc.perform(put("/api/events/999").contentType(MediaType.APPLICATION_JSON).content(EVENT))
                .andExpect(status().isNotFound());
    }

    @Test
    void anInvalidEventEditIsABadRequest() throws Exception {
        mvc.perform(put("/api/events/1").contentType(MediaType.APPLICATION_JSON)
                        .content(EVENT.replace("Spring Fling CTF", " ")))
                .andExpect(status().isBadRequest());
        mvc.perform(put("/api/events/1").contentType(MediaType.APPLICATION_JSON)
                        .content(EVENT.replace("2027-03-02", "2027-03-01")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("The end must be after the start."));
        mvc.perform(put("/api/events/1").contentType(MediaType.APPLICATION_JSON)
                        .content(EVENT.replace("2027-03-02", "2027-03-09")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("An event can last at most 7 days."));

        mvc.perform(get("/api/events")).andExpect(jsonPath("$[0].name").value("Nebula Nights CTF"));
    }

    @Test
    void aDeletedEventIsGoneButTheLastOneStays() throws Exception {
        mvc.perform(delete("/api/events/999")).andExpect(status().isNotFound());
        mvc.perform(delete("/api/events/2")).andExpect(status().isNoContent());

        mvc.perform(get("/api/events")).andExpect(jsonPath("$", hasSize(1)));
        mvc.perform(get("/api/events/2/challenges")).andExpect(status().isNotFound());
        mvc.perform(delete("/api/events/2")).andExpect(status().isNotFound());
        mvc.perform(delete("/api/events/1"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("The last event cannot be deleted."));
        mvc.perform(get("/api/events/1/challenges")).andExpect(jsonPath("$", hasSize(12)));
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

    private static final String DETAILS = """
            {"name": "New One", "category": "WEB", "points": 150, "estimateHours": 2}""";

    @Test
    void anAddedChallengeAppearsOpenOnTheBoard() throws Exception {
        mvc.perform(post("/api/events/1/challenges").contentType(MediaType.APPLICATION_JSON).content(DETAILS))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(17))
                .andExpect(jsonPath("$.name").value("New One"))
                .andExpect(jsonPath("$.status").value("OPEN"))
                .andExpect(jsonPath("$.assignee", nullValue()))
                .andExpect(jsonPath("$.hoursSpent").value(0.0))
                .andExpect(jsonPath("$.firstBlood").value(false));

        mvc.perform(get("/api/events/1/challenges")).andExpect(jsonPath("$", hasSize(13)));
        mvc.perform(post("/api/events/999/challenges").contentType(MediaType.APPLICATION_JSON).content(DETAILS))
                .andExpect(status().isNotFound());
    }

    @Test
    void editingDetailsKeepsStatusAndAssignee() throws Exception {
        mvc.perform(put("/api/challenges/5/details").contentType(MediaType.APPLICATION_JSON).content(DETAILS))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("New One"))
                .andExpect(jsonPath("$.category").value("WEB"))
                .andExpect(jsonPath("$.points").value(150))
                .andExpect(jsonPath("$.estimateHours").value(2.0))
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"))
                .andExpect(jsonPath("$.assignee").value("Sheldon"))
                .andExpect(jsonPath("$.hoursSpent").value(2.0));
        mvc.perform(put("/api/challenges/999/details").contentType(MediaType.APPLICATION_JSON).content(DETAILS))
                .andExpect(status().isNotFound());
    }

    @Test
    void invalidChallengeDetailsAreABadRequest() throws Exception {
        for (String body : new String[] {
                DETAILS.replace("New One", " "),
                DETAILS.replace("New One", "x".repeat(81)),
                DETAILS.replace("\"category\": \"WEB\", ", ""),
                DETAILS.replace("150", "0"),
                DETAILS.replace("150", "1001"),
                DETAILS.replace("\"estimateHours\": 2", "\"estimateHours\": 0"),
                DETAILS.replace("\"estimateHours\": 2", "\"estimateHours\": 48.5")}) {
            mvc.perform(post("/api/events/1/challenges").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
            mvc.perform(put("/api/challenges/5/details").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
    }

    @Test
    void aDeletedChallengeLeavesTheBoardAndTheGameTotals() throws Exception {
        // Template Trouble: 250 of the 2800 points, solved by Jax.
        mvc.perform(delete("/api/challenges/4")).andExpect(status().isNoContent());

        mvc.perform(get("/api/events/1/challenges"))
                .andExpect(jsonPath("$", hasSize(11)))
                .andExpect(jsonPath("$[?(@.id == 4)]", hasSize(0)));
        mvc.perform(get("/api/events/1/game"))
                .andExpect(jsonPath("$.milestones[3].points").value(2550))
                .andExpect(jsonPath("$.leaderboard[?(@.name == 'Jax')].xp").value(0));
        mvc.perform(delete("/api/challenges/4")).andExpect(status().isNotFound());
    }

    @Test
    void changedAvailableHoursShowUpInTheCapacity() throws Exception {
        mvc.perform(put("/api/players/Maya").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"availableHours": 9}"""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Maya"))
                .andExpect(jsonPath("$.availableHours").value(9.0));

        mvc.perform(get("/api/events/1/capacity"))
                .andExpect(jsonPath("$.players[?(@.name == 'Maya')].availableHours").value(9.0))
                .andExpect(jsonPath("$.team.availableHours").value(37.0));
        mvc.perform(put("/api/players/Mallory").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"availableHours": 9}"""))
                .andExpect(status().isNotFound());
    }

    @Test
    void invalidAvailableHoursAreABadRequest() throws Exception {
        for (String body : new String[] {"{}", "{\"availableHours\": -1}", "{\"availableHours\": 49}"}) {
            mvc.perform(put("/api/players/Maya").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
    }

    @Test
    void aChangeOnTheBoardShowsUpInTheActivityFeed() throws Exception {
        mvc.perform(put("/api/challenges/9").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "IN_PROGRESS", "assignee": "Jax", "hoursSpent": 3, "firstBlood": false}"""))
                .andExpect(status().isOk());

        mvc.perform(get("/api/events/1/activity"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(6)))
                .andExpect(jsonPath("$[0].eventId").value(1))
                .andExpect(jsonPath("$[0].kind").value("UNSTUCK"))
                .andExpect(jsonPath("$[0].challengeId").value(9))
                .andExpect(jsonPath("$[0].challengeName").value("Heap of Trouble"))
                .andExpect(jsonPath("$[0].player").value("Jax"))
                .andExpect(jsonPath("$[0].text").value("Jax got Heap of Trouble moving again"))
                .andExpect(jsonPath("$[0].id", notNullValue()))
                .andExpect(jsonPath("$[0].time", notNullValue()));
    }

    @Test
    void theActivityFeedStopsAtFiftyEntries() throws Exception {
        for (int i = 0; i < 60; i++) {
            mvc.perform(post("/api/events/1/challenges").contentType(MediaType.APPLICATION_JSON)
                    .content("""
                            {"name": "New", "category": "WEB", "points": 10, "estimateHours": 1}"""));
        }

        mvc.perform(get("/api/events/1/activity")).andExpect(jsonPath("$", hasSize(50)));
    }

    @Test
    void theActivityOfAnUnknownEventIsNotFound() throws Exception {
        mvc.perform(get("/api/events/999/activity")).andExpect(status().isNotFound());
    }

    @Test
    void theActivityOfAChallengeHasAllItsEntriesAndNoOthers() throws Exception {
        String[] statuses = {"STUCK", "IN_PROGRESS"};
        for (int i = 0; i < 60; i++) {
            mvc.perform(put("/api/challenges/9").contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"status": "%s", "assignee": "Jax", "hoursSpent": 3, "firstBlood": false}"""
                                    .formatted(statuses[i % 2])))
                    .andExpect(status().isOk());
        }
        mvc.perform(put("/api/challenges/10").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"status": "IN_PROGRESS", "assignee": "Maya", "hoursSpent": 0, "firstBlood": false}"""))
                .andExpect(status().isOk());

        // The demo starts challenge 9 as stuck, so the first round changes nothing.
        mvc.perform(get("/api/challenges/9/activity"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(59)))
                .andExpect(jsonPath("$[*].challengeId", everyItem(is(9))))
                .andExpect(jsonPath("$[0].kind").value("UNSTUCK"))
                .andExpect(jsonPath("$[58].kind").value("UNSTUCK"));
    }

    @Test
    void aChallengeWithoutEntriesHasAnEmptyActivity() throws Exception {
        mvc.perform(get("/api/challenges/10/activity"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void theActivityOfAnUnknownChallengeIsNotFound() throws Exception {
        mvc.perform(get("/api/challenges/999/activity"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Challenge 999 does not exist."));
    }

    @Test
    void theSeededNotesOfTheLiveEventAreReturned() throws Exception {
        mvc.perform(get("/api/events/1/notes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$['8']").value(startsWith("Tried a padding oracle script")))
                .andExpect(jsonPath("$['9']").value(startsWith("Use-after-free")));
        mvc.perform(get("/api/events/2/notes"))
                .andExpect(status().isOk())
                .andExpect(content().json("{}", JsonCompareMode.STRICT));
        mvc.perform(get("/api/events/999/notes")).andExpect(status().isNotFound());
    }

    @Test
    void aNoteCanBeWrittenAndCleared() throws Exception {
        mvc.perform(put("/api/challenges/10/notes").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\": \"  files in pwn/stack  \"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.challengeId").value(10))
                .andExpect(jsonPath("$.text").value("files in pwn/stack"));
        mvc.perform(get("/api/events/1/notes")).andExpect(jsonPath("$['10']").value("files in pwn/stack"));

        mvc.perform(put("/api/challenges/10/notes").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\": \"\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.text").value(""));
        mvc.perform(get("/api/events/1/notes")).andExpect(jsonPath("$['10']").doesNotExist());
    }

    @Test
    void aBadNoteIsRejected() throws Exception {
        String longest = "{\"text\": \"" + "a".repeat(2000) + "\"}";
        mvc.perform(put("/api/challenges/10/notes").contentType(MediaType.APPLICATION_JSON).content(longest))
                .andExpect(status().isOk());
        for (String body : new String[] {longest.replace("\"}", "a\"}"), "{}", "{\"text\": null}"}) {
            mvc.perform(put("/api/challenges/10/notes").contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        mvc.perform(put("/api/challenges/999/notes").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\": \"x\"}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void aNoteShowsWhoWroteItAndWhen() throws Exception {
        mvc.perform(put("/api/challenges/10/notes").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\": \"seen\", \"author\": \"Maya\"}"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/events/1/notes/details"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$['10'].text").value("seen"))
                .andExpect(jsonPath("$['10'].author").value("Maya"))
                .andExpect(jsonPath("$['10'].updatedAt").isString())
                .andExpect(jsonPath("$['8'].author").value("Noor"));
        mvc.perform(get("/api/events/999/notes/details")).andExpect(status().isNotFound());
    }

    @Test
    void anUnknownAuthorIsRefusedAndNothingIsSaved() throws Exception {
        mvc.perform(put("/api/challenges/10/notes").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"text\": \"x\", \"author\": \"Mallory\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Unknown player: Mallory"));
        mvc.perform(get("/api/events/1/notes")).andExpect(jsonPath("$['10']").doesNotExist());
    }
}
