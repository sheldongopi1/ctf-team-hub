package nl.sheldongopi.ctfhub;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

@SpringBootTest
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class SecurityFilterTest {

    private static final int MAX = SecurityFilter.MAX_BODY_BYTES;
    private static final String TOO_LARGE = "This is too large: send at most 1 MB.";

    @Autowired
    private WebApplicationContext context;

    @Autowired
    private SecurityFilter filter;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(filter).build();
    }

    @Test
    void everyResponseCarriesTheHeaders() throws Exception {
        // An API answer, an API error, and the page itself (not part of the test setup, so a 404).
        secured(mvc.perform(get("/api/events")).andExpect(status().isOk()))
                .andExpect(header().string("Cache-Control", "no-store"));
        secured(mvc.perform(get("/api/events/999/notes")).andExpect(status().isNotFound()))
                .andExpect(header().string("Cache-Control", "no-store"));
        secured(mvc.perform(get("/"))).andExpect(header().doesNotExist("Cache-Control"));
    }

    private static ResultActions secured(ResultActions response) throws Exception {
        return response
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("X-Frame-Options", "DENY"))
                .andExpect(header().string("Referrer-Policy", "no-referrer"))
                .andExpect(header().string("Permissions-Policy", "camera=(), microphone=(), geolocation=()"))
                .andExpect(header().string("Content-Security-Policy", "default-src 'self'; "
                        + "script-src 'self' 'sha256-LMY6wYoFV9I4wWzxaq1N/dTpl4iurQktw706UCHK3vM='; "
                        + "style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; "
                        + "form-action 'self'; frame-ancestors 'none'"));
    }

    @Test
    void aBodyAboveTheLimitIsRefused() throws Exception {
        String before = state();

        secured(mvc.perform(put("/api/state").contentType(MediaType.APPLICATION_JSON)
                .content(padded(before, MAX + 1))))
                .andExpect(status().isContentTooLarge())
                .andExpect(content().contentType(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.status").value(413))
                .andExpect(jsonPath("$.title").value("Content Too Large"))
                .andExpect(jsonPath("$.instance").value("/api/state"))
                .andExpect(jsonPath("$.detail").value(TOO_LARGE));

        assertThat(state()).isEqualTo(before);
    }

    @Test
    void aBodyOfExactlyTheLimitIsAccepted() throws Exception {
        mvc.perform(put("/api/state").contentType(MediaType.APPLICATION_JSON).content(padded(state(), MAX)))
                .andExpect(status().isNoContent());
    }

    @Test
    void aBodyWithoutALengthIsCountedWhileReading() throws Exception {
        MockHttpServletResponse tooLarge = new MockHttpServletResponse();
        filter.doFilter(chunked(new byte[MAX + 1]), tooLarge, (request, response) -> {
            throw new AssertionError("A too large body must not be handled.");
        });
        assertThat(tooLarge.getStatus()).isEqualTo(413);
        assertThat(tooLarge.getContentAsString()).contains(TOO_LARGE);

        byte[] body = "x".repeat(MAX).getBytes(StandardCharsets.UTF_8);
        byte[][] handled = new byte[1][];
        filter.doFilter(chunked(body), new MockHttpServletResponse(),
                (request, response) -> handled[0] = request.getInputStream().readAllBytes());
        assertThat(handled[0]).isEqualTo(body);
    }

    /** Fifty lines with every text at its longest, then the whole hub saved and loaded again. */
    @Test
    void theLargestPasteAndItsStateFileStayFarBelowTheLimit() throws Exception {
        String link = "https://ctf.example.org/" + "a".repeat(276);
        String lines = IntStream.rangeClosed(1, 50)
                .mapToObj(i -> "{\"name\":\"%s%02d\",\"category\":\"WEB\",\"points\":100,\"estimateHours\":1.5,"
                        .formatted("n".repeat(78), i) + "\"link\":\"" + link + "\"}")
                .collect(Collectors.joining(",", "[", "]"));
        assertThat(lines.length()).isLessThan(MAX / 20);
        mvc.perform(post("/api/events/1/challenges/bulk").contentType(MediaType.APPLICATION_JSON).content(lines))
                .andExpect(status().isCreated());
        for (int id = 1; id <= 50; id++) {
            mvc.perform(put("/api/challenges/" + id + "/notes").contentType(MediaType.APPLICATION_JSON)
                    .content("{\"text\":\"" + "a".repeat(2000) + "\"}"))
                    .andExpect(status().isOk());
        }

        String saved = state();
        assertThat(saved.getBytes(StandardCharsets.UTF_8).length).isLessThan(MAX / 4);
        mvc.perform(put("/api/state").contentType(MediaType.APPLICATION_JSON).content(saved))
                .andExpect(status().isNoContent());
    }

    /** JSON allows spaces after the value, so they make a valid body of any size. */
    private static byte[] padded(String json, int size) {
        int bytes = json.getBytes(StandardCharsets.UTF_8).length;
        return (json + " ".repeat(size - bytes)).getBytes(StandardCharsets.UTF_8);
    }

    private static MockHttpServletRequest chunked(byte[] body) {
        MockHttpServletRequest request = new MockHttpServletRequest("PUT", "/api/state") {
            @Override
            public long getContentLengthLong() {
                return -1;
            }
        };
        request.setContent(body);
        return request;
    }

    private String state() throws Exception {
        return mvc.perform(get("/api/state")).andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
    }
}
