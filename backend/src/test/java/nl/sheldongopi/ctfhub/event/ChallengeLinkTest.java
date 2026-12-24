package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import tools.jackson.databind.json.JsonMapper;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;

/** The link of a challenge, through the real controller and the state file. */
@SpringBootTest
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class ChallengeLinkTest {

    private static final String REFUSAL = "Link must start with http:// or https://.";
    private static final String LINK = "https://ctf.example.org/challenges/new";
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2027-01-16T12:30:00Z"), ZoneOffset.UTC);

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private JsonMapper mapper;

    @TempDir
    Path folder;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @ParameterizedTest
    @ValueSource(strings = { "http://ctf.example.org", LINK, "HTTPS://CTF.EXAMPLE.ORG/a?b=1,2#c",
            "http://127.0.0.1:8000/x" })
    void aWebLinkIsStored(String link) throws Exception {
        add(link).andExpect(status().isCreated()).andExpect(jsonPath("$.link").value(link));
    }

    @ParameterizedTest
    @ValueSource(strings = { "javascript:alert(1)", "JaVaScRiPt:alert(1)", "javascript://ctf.example.org/%0Aalert(1)",
            "data:text/html,<script>alert(1)</script>", "file:///etc/passwd", "file://host/share",
            "//ctf.example.org/x", "ftp://ctf.example.org", "ctf.example.org", "/challenges/1", "http:ctf.example.org",
            "https:///path", "https://", "http://ctf.example.org/a b", " https://ctf.example.org",
            "https://ctf.example.org\n", "https://ctf.example.org/\u0000", "https://ctf.example.org/\u00a0",
            "https://ctf.example.org/\u202e", "https://ctf.example.org@other.example/x",
            "https://user:secret@ctf.example.org/x" })
    void anythingElseIsRefused(String link) throws Exception {
        add(link).andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value(REFUSAL));
    }

    @Test
    void aLinkIsAtMost300Characters() throws Exception {
        String longest = "https://ctf.example.org/" + "a".repeat(276);

        add(longest).andExpect(status().isCreated());
        add(longest + "a").andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value(REFUSAL));
    }

    @Test
    void aBlankOrAbsentLinkIsNone() throws Exception {
        add("  ").andExpect(status().isCreated()).andExpect(jsonPath("$.link").isEmpty());
        add(null).andExpect(status().isCreated()).andExpect(jsonPath("$.link").isEmpty());
    }

    @Test
    void anEditSetsAndClearsTheLinkAndCountsAsAnEdit() throws Exception {
        send(put("/api/challenges/5/details"), details("Baby RSA", LINK))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.link").value(LINK));
        mvc.perform(get("/api/events/1/activity")).andExpect(jsonPath("$[0].text").value("Baby RSA was edited"));

        send(put("/api/challenges/5/details"), details("Baby RSA", "javascript:alert(1)"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(REFUSAL));
        send(put("/api/challenges/5/details"), details("Baby RSA", ""))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.link").isEmpty());
    }

    @Test
    void aBoardUpdateKeepsTheLink() throws Exception {
        send(put("/api/challenges/5"), "{\"status\":\"STUCK\",\"assignee\":\"Jax\",\"hoursSpent\":3,\"firstBlood\":false}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.link").value("https://ctf.example.org/challenges/baby-rsa"));
    }

    @Test
    void theBulkAddTakesLinksAndNamesTheLineWithABadOne() throws Exception {
        String good = details("Linked", LINK);

        send(post("/api/events/1/challenges/bulk"), "[" + good + "," + details("Bad", "data:,x") + "]")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Line 2 (Bad): " + REFUSAL));
        send(post("/api/events/1/challenges/bulk"), "[" + good + "," + details("Plain", null) + "]")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$[0].link").value(LINK))
                .andExpect(jsonPath("$[1].link").isEmpty());
    }

    @Test
    void theDemoDataHasExampleLinks() {
        List<String> links = new EventStore(CLOCK).challenges(EventStore.LIVE_EVENT_ID).stream()
                .map(Challenge::link)
                .filter(link -> link != null)
                .toList();

        assertThat(links).hasSize(3).allMatch(link -> link.startsWith("https://ctf.example.org/"));
    }

    @Test
    void aLinkSurvivesARestartWithoutANewActivityKind() {
        String file = folder.resolve("state.json").toString();
        EventStore store = new EventStore(CLOCK, file);
        long id = store.add(EventStore.LIVE_EVENT_ID, new ChallengeDetails("New", Category.WEB, 100, 1, LINK))
                .orElseThrow().id();

        EventStore restarted = new EventStore(CLOCK, file);

        assertThat(restarted.challenges(EventStore.LIVE_EVENT_ID))
                .filteredOn(c -> c.id() == id)
                .extracting(Challenge::link)
                .containsExactly(LINK);
        assertThat(restarted.activity(EventStore.LIVE_EVENT_ID).getFirst().kind()).isEqualTo(Activity.Kind.ADDED);
    }

    @Test
    void aStateFileFromBeforeLinksStillLoads() throws Exception {
        Path file = Files.writeString(folder.resolve("state.json"), stateWith(""));

        assertThat(new EventStore(CLOCK, file.toString()).challenges(5))
                .extracting(Challenge::name, Challenge::link)
                .containsExactly(org.assertj.core.groups.Tuple.tuple("Loaded one", null));
    }

    @Test
    void anImportRefusesABadLinkAndChangesNothing() throws Exception {
        EventStore store = new EventStore(CLOCK);
        HubState before = store.exportState();
        HubState bad = mapper.readValue(stateWith(", \"link\": \"javascript:alert(1)\""), HubState.class);

        assertThatThrownBy(() -> store.importState(bad)).hasMessage("Challenge Loaded one: " + REFUSAL);
        assertThat(store.exportState()).isEqualTo(before);
        send(put("/api/state"), stateWith(", \"link\": \"//ctf.example.org\""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Challenge Loaded one: " + REFUSAL));
    }

    private static String stateWith(String linkField) {
        return """
                {"version": 1,
                 "events": [{"id": 5, "name": "Old", "start": "2027-01-16T09:00:00Z", "end": "2027-01-17T09:00:00Z"}],
                 "players": [{"name": "Robin", "availableHours": 5}],
                 "challenges": [{"id": 20, "eventId": 5, "name": "Loaded one", "category": "WEB", "points": 100,
                     "status": "OPEN", "assignee": null, "estimateHours": 1, "hoursSpent": 0, "solvedAt": null,
                     "firstBlood": false%s}]}""".formatted(linkField);
    }

    private String details(String name, String link) {
        var body = mapper.createObjectNode()
                .put("name", name)
                .put("category", "WEB")
                .put("points", 100)
                .put("estimateHours", 1.5);
        if (link != null) {
            body.put("link", link);
        }
        return body.toString();
    }

    private ResultActions add(String link) throws Exception {
        return send(post("/api/events/1/challenges"), details("Linked", link));
    }

    private ResultActions send(MockHttpServletRequestBuilder request, String body) throws Exception {
        return mvc.perform(request.contentType(MediaType.APPLICATION_JSON).content(body));
    }
}
