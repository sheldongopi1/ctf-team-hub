package nl.sheldongopi.ctfhub.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.fail;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

import tools.jackson.databind.json.JsonMapper;

/**
 * Runs the eval set in tests/ai_eval against one assistant adapter and reports pass or fail
 * per question. See tests/ai_eval/README.md.
 */
class AiEvalTest {

    /** Maven runs tests from the backend folder; the eval set lives at the repository root. */
    private static final Path QUESTIONS = Path.of("..", "tests", "ai_eval", "questions.json");
    private static final Path REPORT = Path.of("target", "ai-eval-report.txt");

    private static final List<String> report = new ArrayList<>();

    record EvalQuestion(String id, long eventId, String question, List<String> mustContain,
            List<String> mustNotContain, String asker) {
    }

    private final TestHub hub = new TestHub();
    private final JsonMapper json = JsonMapper.builder().build();
    private final String adapterName = System.getProperty("ai.eval.adapter", RuleBasedAssistant.NAME);

    private Assistant adapter() {
        if (OllamaAssistant.NAME.equals(adapterName)) {
            return new OllamaAssistant(hub.api, hub.ruleBased, json,
                    System.getProperty("ai.eval.ollama.url", "http://localhost:11434"),
                    System.getProperty("ai.eval.ollama.model", "llama3.2"), Duration.ofSeconds(120));
        }
        return hub.ruleBased;
    }

    @TestFactory
    Stream<DynamicTest> everyQuestionHasTheRequiredFacts() throws IOException {
        Assistant assistant = adapter();
        EvalQuestion[] questions = json.readValue(Files.readString(QUESTIONS), EvalQuestion[].class);
        assertThat(questions).as("the eval set").hasSizeGreaterThanOrEqualTo(20);
        report.add("AI eval, adapter: " + adapterName);

        return Arrays.stream(questions).map(q -> DynamicTest.dynamicTest(q.id(), () -> {
            Answer answer = assistant.ask(q.eventId(), q.question(), q.asker());
            List<String> problems = problems(q, answer);
            if (!answer.adapter().startsWith(adapterName)) {
                problems.add("answered by the wrong adapter: " + answer.adapter());
            }

            report.add("%s  %-22s %s".formatted(problems.isEmpty() ? "PASS" : "FAIL", q.id(), q.question()));
            if (!problems.isEmpty()) {
                problems.forEach(problem -> report.add("        " + problem));
                report.add("        answer: " + answer.text().replace("\n", "\n                "));
                fail(q.question() + " -> " + String.join("; ", problems) + "\nAnswer: " + answer.text());
            }
        }));
    }

    @AfterAll
    static void writeReport() throws IOException {
        long failed = report.stream().filter(line -> line.startsWith("FAIL")).count();
        long passed = report.stream().filter(line -> line.startsWith("PASS")).count();
        report.add("%d passed, %d failed".formatted(passed, failed));
        report.forEach(System.out::println);
        Files.createDirectories(REPORT.getParent());
        Files.write(REPORT, report);
    }

    static List<String> problems(EvalQuestion q, Answer answer) {
        List<String> problems = new ArrayList<>();
        for (String fact : q.mustContain()) {
            if (!containsFact(answer.text(), fact)) {
                problems.add("missing: " + fact);
            }
        }
        for (String fact : q.mustNotContain() == null ? List.<String>of() : q.mustNotContain()) {
            if (containsFact(answer.text(), fact)) {
                problems.add("should not mention: " + fact);
            }
        }
        return problems;
    }

    /**
     * True when the fact is in the text as a whole word or number, ignoring case. So "6" is
     * found in "6 h free" but not in "36" or "6.5", and "open" is not found in "opened".
     */
    static boolean containsFact(String text, String fact) {
        Pattern pattern = Pattern.compile("(?<![\\p{Alnum}.])" + Pattern.quote(fact) + "(?![\\p{Alnum}]|\\.\\d)",
                Pattern.CASE_INSENSITIVE);
        return pattern.matcher(text).find();
    }

    @Test
    void factsMatchWholeWordsAndNumbersOnly() {
        assertThat(containsFact("Sheldon: 6 h free", "6")).isTrue();
        assertThat(containsFact("Sheldon: 6 h free", "sheldon")).isTrue();
        assertThat(containsFact("36 h available", "6")).isFalse();
        assertThat(containsFact("6.5 h free", "6")).isFalse();
        assertThat(containsFact("0.5 h left", "5")).isFalse();
        assertThat(containsFact("It ends at 13:30.", "30")).isTrue();
        assertThat(containsFact("He reopened it", "open")).isFalse();
    }

    @Test
    void aWrongAnswerIsReportedPerFact() {
        var question = new EvalQuestion("x", 1, "Is anyone overloaded?", List.of("Jax", "Noor"), List.of("Maya"),
                null);

        assertThat(problems(question, new Answer("Jax and Maya are overloaded.", List.of(), "test")))
                .containsExactly("missing: Noor", "should not mention: Maya");
    }
}
