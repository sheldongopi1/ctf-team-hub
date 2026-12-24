package nl.sheldongopi.ctfhub.attention;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

@SpringBootTest
// Other tests change the in-memory store, so start from fresh demo data.
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_CLASS)
class AttentionApiTest {

    @Autowired
    private WebApplicationContext context;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
    }

    @Test
    void listsWhatNeedsAttentionInTheLiveDemoEvent() throws Exception {
        mvc.perform(get("/api/events/1/attention"))
                .andExpect(status().isOk())
                .andExpect(content().json("""
                        [
                          {"kind": "STUCK_LONG", "subject": "Padding Oracle",
                           "text": "Padding Oracle has been stuck for a while (Noor)."},
                          {"kind": "STUCK_LONG", "subject": "Heap of Trouble",
                           "text": "Heap of Trouble has been stuck for a while (Jax)."},
                          {"kind": "OVERLOADED", "subject": "Jax", "text": "Jax is 2.5 h over capacity."},
                          {"kind": "UNASSIGNED_VALUE", "subject": "Lattice Lunch",
                           "text": "Lattice Lunch is open: 450 points for an estimated 6 h."},
                          {"kind": "UNASSIGNED_VALUE", "subject": "Crackme 1",
                           "text": "Crackme 1 is open: 250 points for an estimated 4 h."},
                          {"kind": "UNASSIGNED_VALUE", "subject": "Stack Smash",
                           "text": "Stack Smash is open: 300 points for an estimated 5 h."}
                        ]""", JsonCompareMode.STRICT));
    }

    @Test
    void anUnknownEventIsNotFound() throws Exception {
        mvc.perform(get("/api/events/99/attention")).andExpect(status().isNotFound());
    }
}
