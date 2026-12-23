package nl.sheldongopi.ctfhub.assistant;

import java.time.Duration;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;

import tools.jackson.databind.json.JsonMapper;

/** Picks the adapter from the configuration. This is the only place that knows both adapters. */
@Configuration
public class AssistantConfig {

    @Bean
    @Primary
    Assistant assistant(RuleBasedAssistant ruleBased, HubReadApi api, JsonMapper json,
            @Value("${assistant.adapter}") String adapter,
            @Value("${ollama.url}") String ollamaUrl,
            @Value("${ollama.model}") String ollamaModel,
            @Value("${ollama.timeout-seconds}") long ollamaTimeoutSeconds) {
        if (OllamaAssistant.NAME.equalsIgnoreCase(adapter.strip())) {
            return new OllamaAssistant(api, ruleBased, json, ollamaUrl, ollamaModel,
                    Duration.ofSeconds(ollamaTimeoutSeconds));
        }
        return ruleBased;
    }
}
