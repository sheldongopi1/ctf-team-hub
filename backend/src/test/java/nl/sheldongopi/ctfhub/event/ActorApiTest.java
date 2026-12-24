package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.activity.Activity.Kind;
import nl.sheldongopi.ctfhub.activity.ActorHeader;

/** Who made a change travels from the request header to the activity log. */
@SpringBootTest
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class ActorApiTest {

    // Demo ids: 5 is in progress (Sheldon), 8 is stuck (Noor), 9 is stuck (Jax), 10 is open.
    private static final String BABY_RSA = "/api/challenges/5";
    private static final String DETAILS =
            "{\"name\": \"%s\", \"category\": \"WEB\", \"points\": 100, \"estimateHours\": 1}";

    @Autowired
    private WebApplicationContext context;
    @Autowired
    private EventStore store;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    private void send(MockHttpServletRequestBuilder request, String body, String header) throws Exception {
        if (header != null) {
            request.header(ActorHeader.NAME, header);
        }
        mvc.perform(request.contentType(MediaType.APPLICATION_JSON).content(body)).andExpect(status().is2xxSuccessful());
    }

    /** Sends a change and gives the log entries it made, newest first. */
    private List<Activity> logged(MockHttpServletRequestBuilder request, String body, String header) throws Exception {
        List<Activity> before = store.activity(1);
        send(request, body, header);
        return store.activity(1).stream().filter(a -> !before.contains(a)).toList();
    }

    @Test
    void everyKindOfLoggedChangeKeepsWhoMadeIt() throws Exception {
        record Change(MockHttpServletRequestBuilder request, String body, Kind... kinds) {
        }
        for (Change change : List.of(
                new Change(patch(BABY_RSA), "{\"status\": \"STUCK\"}", Kind.STUCK),
                new Change(patch(BABY_RSA), "{\"assignee\": \"Noor\"}", Kind.ASSIGNED),
                new Change(patch(BABY_RSA), "{\"status\": \"SOLVED\", \"firstBlood\": true}",
                        Kind.FIRST_BLOOD, Kind.SOLVED, Kind.UNSTUCK),
                new Change(put(BABY_RSA), "{\"status\": \"OPEN\", \"assignee\": null, \"hoursSpent\": 1, "
                        + "\"firstBlood\": false}", Kind.REOPENED),
                new Change(put(BABY_RSA + "/notes"), "{\"text\": \"seen\", \"author\": \"Noor\"}", Kind.NOTE_CHANGED),
                new Change(put(BABY_RSA + "/notes"), "{\"text\": \"\"}", Kind.NOTE_CLEARED),
                new Change(put(BABY_RSA + "/details"), DETAILS.formatted("Renamed"), Kind.EDITED),
                new Change(delete(BABY_RSA), "", Kind.DELETED),
                new Change(post("/api/events/1/challenges"), DETAILS.formatted("One"), Kind.ADDED),
                new Change(post("/api/events/1/challenges/bulk"),
                        "[" + DETAILS.formatted("Two") + "," + DETAILS.formatted("Three") + "]", Kind.ADDED, Kind.ADDED),
                // Frees Heap of Trouble.
                new Change(delete("/api/players/Jax"), "", Kind.UNASSIGNED))) {
            List<Activity> entries = logged(change.request(), change.body(), "Maya");

            assertThat(entries).extracting(Activity::kind).containsExactly(change.kinds());
            assertThat(entries).allSatisfy(a -> assertThat(a.actor()).as(a.text()).isEqualTo("Maya"));
        }
        mvc.perform(get("/api/events/1/activity")).andExpect(jsonPath("$[0].actor").value("Maya"))
                .andExpect(jsonPath("$[0].madeBy").doesNotExist());
    }

    @Test
    void somebodyWhoRemovesThemselvesIsStillTheOneWhoDidIt() throws Exception {
        assertThat(logged(delete("/api/players/Noor"), "", "Noor")).hasSize(2)
                .allSatisfy(a -> assertThat(a.actor()).isEqualTo("Noor"));
    }

    @Test
    void whatIsNotInTheLogStaysOutOfItAndStillWorks() throws Exception {
        assertThat(logged(patch(BABY_RSA), "{\"hoursSpent\": 4}", "Maya")).isEmpty();
        assertThat(logged(put(BABY_RSA + "/timer"), "{}", "Maya")).isEmpty();
        assertThat(logged(delete(BABY_RSA + "/timer"), "", "Maya")).isEmpty();
        assertThat(logged(put("/api/events/1/pin"), "{\"text\": \"Hello\"}", "Maya")).isEmpty();
        assertThat(logged(put("/api/players/Noor"), "{\"availableHours\": 3}", "Maya")).isEmpty();
        assertThat(logged(post("/api/players"), "{\"name\": \"Robin\", \"availableHours\": 3}", "Maya")).isEmpty();
    }

    @Test
    void aHeaderThatNamesNoPlayerNeverRefusesTheChange() throws Exception {
        int i = 0;
        for (String header : new String[] { null, "", "  ", "Mallory", "%", "%zz", "%FF%FE", "Ren\u00e9", "%00",
                "x".repeat(5000), "Maya,Noor" }) {
            List<Activity> entries = logged(put(BABY_RSA + "/notes"), "{\"text\": \"" + i++ + "\"}", header);

            assertThat(entries).as("header %s", header).hasSize(1);
            assertThat(entries.getFirst().actor()).as("header %s", header).isNull();
        }
    }

    @Test
    void anEncodedNameIsMatchedLikeEveryPlayerName() throws Exception {
        store.addPlayer("Ren\u00e9 +1", 4);

        // Encoded by the page, in another case, and with the accent as a character of its own.
        for (String header : List.of("Ren%C3%A9%20%2B1", "REN%C3%89%20%2B1", "Rene%CC%81%20%2B1")) {
            assertThat(logged(put(BABY_RSA + "/notes"), "{\"text\": \"" + header + "\"}", header))
                    .extracting(Activity::actor).containsExactly("Ren\u00e9 +1");
        }
    }

    @Test
    void theNextRequestDoesNotInheritTheName() throws Exception {
        assertThat(logged(put(BABY_RSA + "/notes"), "{\"text\": \"a\"}", "Maya").getFirst().actor()).isEqualTo("Maya");
        assertThat(logged(put(BABY_RSA + "/notes"), "{\"text\": \"b\"}", null).getFirst().actor()).isNull();
    }

    @Test
    void requestsAtTheSameTimeKeepTheirOwnName() throws Exception {
        List<String> names = List.of("Maya", "Noor", "Jax", "nobody");
        // Fewer threads than requests, so every thread serves several players.
        try (var threads = Executors.newFixedThreadPool(8)) {
            List<Callable<Void>> requests = new ArrayList<>();
            for (int i = 0; i < 120; i++) {
                String name = names.get(i % names.size());
                String body = DETAILS.formatted(name + " " + i);
                requests.add(() -> {
                    send(post("/api/events/1/challenges"), body, name.equals("nobody") ? null : name);
                    return null;
                });
            }
            for (Future<Void> done : threads.invokeAll(requests)) {
                done.get();
            }
        }

        assertThat(store.activity(1)).filteredOn(a -> a.kind() == Kind.ADDED).hasSize(120).allSatisfy(a -> {
            String sender = a.challengeName().split(" ")[0];
            assertThat(a.actor()).isEqualTo(sender.equals("nobody") ? null : sender);
        });
    }

    @Test
    void theStateKeepsTheActorAndAnOldFileHasNone() throws Exception {
        logged(put(BABY_RSA + "/notes"), "{\"text\": \"a\"}", "Maya");
        List<Activity> log = store.activity(1);
        String saved = mvc.perform(get("/api/state")).andReturn().getResponse()
                .getContentAsString(StandardCharsets.UTF_8);
        assertThat(saved).contains(",\"actor\":\"Maya\"", ",\"actor\":null");

        send(put("/api/state"), saved, null);
        assertThat(store.activity(1)).isEqualTo(log);

        String old = saved.replaceAll(",\"actor\":(null|\"Maya\")", "");
        assertThat(old).doesNotContain("actor");
        send(put("/api/state"), old, null);
        assertThat(store.activity(1)).hasSameSizeAs(log).allSatisfy(a -> assertThat(a.actor()).isNull());
    }

    @Test
    void aLoadedActorHasTheLimitOfAPlayerName() throws Exception {
        logged(put(BABY_RSA + "/notes"), "{\"text\": \"a\"}", "Maya");
        String saved = mvc.perform(get("/api/state")).andReturn().getResponse()
                .getContentAsString(StandardCharsets.UTF_8);

        send(put("/api/state"), saved.replace("\"actor\":\"Maya\"", "\"actor\":\"" + "p".repeat(40) + "\""), null);
        mvc.perform(put("/api/state").contentType(MediaType.APPLICATION_JSON)
                        .content(saved.replace("\"actor\":\"Maya\"", "\"actor\":\"" + "p".repeat(41) + "\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value(
                        org.hamcrest.Matchers.endsWith(": The log entry is too long.")));
    }

    @Test
    void aRenameTakesTheActorAlongAndCannotTakeOverARemovedOne() throws Exception {
        store.addPlayer("Robin", 4);
        logged(put(BABY_RSA + "/notes"), "{\"text\": \"a\"}", "Robin");

        store.renamePlayer("Robin", "Alex");
        assertThat(store.activity(1).getFirst()).extracting(Activity::actor, Activity::player)
                .containsExactly("Alex", "Sheldon");

        store.removePlayer("Alex");
        mvc.perform(post("/api/players/Maya/rename").contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\": \"alex\"}")).andExpect(status().isBadRequest());
    }
}
