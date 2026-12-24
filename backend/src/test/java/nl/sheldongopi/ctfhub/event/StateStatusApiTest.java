package nl.sheldongopi.ctfhub.event;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

@SpringBootTest(properties = "hub.state-file=")
class StateStatusApiTest {

    @Autowired
    private WebApplicationContext context;

    @Test
    void theStatusHasThreeFieldsAndNoPath() throws Exception {
        MockMvcBuilders.webAppContextSetup(context).build()
                .perform(get("/api/state/status"))
                .andExpect(status().isOk())
                .andExpect(content().json("{\"file\": false, \"lastSaved\": null, \"lastError\": null}",
                        JsonCompareMode.STRICT));
    }
}
