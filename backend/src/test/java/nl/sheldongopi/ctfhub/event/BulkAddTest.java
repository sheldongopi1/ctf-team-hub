package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.challenge.Challenge;

@SpringBootTest
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_EACH_TEST_METHOD)
class BulkAddTest {

    private static final String PATH = "/api/events/1/challenges/bulk";

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private EventStore store;

    private MockMvc mvc;
    private StateFile stateFile;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
        stateFile = mock(StateFile.class);
        ReflectionTestUtils.setField(store, "stateFile", stateFile);
    }

    private static String line(String name) {
        return "{\"name\":\"%s\",\"category\":\"WEB\",\"points\":100,\"estimateHours\":1.5}".formatted(name);
    }

    private static String lines(int count) {
        return IntStream.rangeClosed(1, count).mapToObj(i -> line("Bulk " + i))
                .collect(Collectors.joining(",", "[", "]"));
    }

    private ResultActions send(String path, String body) throws Exception {
        return mvc.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private void refused(String body, String detail) throws Exception {
        List<Challenge> before = store.challenges(1);
        List<Activity> log = store.activity(1);

        send(PATH, body).andExpect(status().isBadRequest()).andExpect(jsonPath("$.detail").value(detail));

        assertThat(store.challenges(1)).isEqualTo(before);
        assertThat(store.activity(1)).isEqualTo(log);
        verify(stateFile, never()).save(any());
    }

    @Test
    void addsAllWithOneLogEntryEachAndOneWrite() throws Exception {
        send(PATH, "[" + line("First") + "," + line("Second") + "]")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].name").value("First"))
                .andExpect(jsonPath("$[0].status").value("OPEN"))
                .andExpect(jsonPath("$[1].name").value("Second"));

        assertThat(store.challenges(1)).extracting(Challenge::name).endsWith("First", "Second");
        assertThat(store.activity(1)).extracting(Activity::text)
                .startsWith("Second was added (100 points)", "First was added (100 points)");
        verify(stateFile).save(any());
    }

    @Test
    void aWrongValueNamesItsLineAndAddsNothing() throws Exception {
        String good = line("Good") + ",";

        refused("[" + good + line("Baby Two").replace("100", "1001") + "]",
                "Line 2 (Baby Two): Points must be a number from 1 to 1000.");
        refused("[" + good + line("Baby Two").replace("100", "\"many\"") + "]",
                "Line 2 (Baby Two): Points must be a number from 1 to 1000.");
        refused("[" + good + line("Baby Two").replace("WEB", "COOKING") + "]",
                "Line 2 (Baby Two): Pick a category: WEB, CRYPTO, PWN, REVERSING, FORENSICS or MISC.");
        refused("[" + good + line("Baby Two").replace(",\"estimateHours\":1.5", "") + "]",
                "Line 2 (Baby Two): The estimate must be more than 0 and at most 48 hours.");
        refused("[" + good + line(" ") + "]", "Line 2: Give the challenge a name of at most 80 characters.");
        refused("[" + good + "null]", "Line 2: This is not a challenge.");
    }

    @Test
    void theFirstWrongLineIsTheOneReported() throws Exception {
        refused("[" + line("Baby RSA") + "," + line("Other").replace("WEB", "COOKING") + "]",
                "Line 1: Baby RSA already exists in this event.");
    }

    @Test
    void aNameThatIsTakenIsRefused() throws Exception {
        refused("[" + line("New") + "," + line("baby rsa ") + "]", "Line 2: baby rsa already exists in this event.");
        refused("[" + line("Twice") + "," + line("Twice") + "]", "Line 2: Twice already exists in this event.");
    }

    @Test
    void takesOneToFiftyLines() throws Exception {
        refused("[]", "Send 1 to 50 challenges at a time.");
        refused(lines(51), "Send 1 to 50 challenges at a time.");

        send(PATH, lines(50)).andExpect(status().isCreated()).andExpect(jsonPath("$", hasSize(50)));
        verify(stateFile).save(any());
    }

    @Test
    void anUnknownEventIsNotFound() throws Exception {
        send("/api/events/99/challenges/bulk", lines(1))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Event 99 does not exist."));
    }
}
