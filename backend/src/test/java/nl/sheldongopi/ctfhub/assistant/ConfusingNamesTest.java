package nl.sheldongopi.ctfhub.assistant;

import static nl.sheldongopi.ctfhub.event.EventStore.LIVE_EVENT_ID;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;

/** Names that hold a word the rules look for, or another name. */
class ConfusingNamesTest {

    private static final long BABY_RSA = 5;

    private final TestHub hub = new TestHub();

    private String ask(String question) {
        return hub.ruleBased.ask(LIVE_EVENT_ID, question).text();
    }

    private long add(String name) {
        return hub.store.add(LIVE_EVENT_ID, new ChallengeDetails(name, Category.WEB, 100, 1)).orElseThrow().id();
    }

    @Test
    void aChallengeNameCanEndInAClosingWord() {
        add("Not Today");
        add("The Night Before");

        assertThat(ask("What happened on Not Today?")).startsWith("Not Today, oldest first");
        assertThat(ask("What happened on Not Today today?")).startsWith("Not Today, oldest first");
        assertThat(ask("Who worked on The Night Before?")).contains("The Night Before, oldest first");
    }

    @Test
    void theNameTodayDoesNotLimitTheHistoryToToday() {
        // Sanity Check was solved the day before the reader's today when the clock is a day further.
        hub.store.edit(1, new ChallengeDetails("Not Today", Category.MISC, 50, 1));
        RuleBasedAssistant tomorrow = new RuleBasedAssistant(hub.api, Clock.offset(hub.clock, Duration.ofDays(1)));

        assertThat(tomorrow.ask(LIVE_EVENT_ID, "What happened on Not Today?").text())
                .startsWith("Not Today, oldest first");
        assertThat(tomorrow.ask(LIVE_EVENT_ID, "What happened on Not Today today?").text())
                .isEqualTo("The log has nothing about Not Today today.");
    }

    @Test
    void stuckInTheNameIsNotAQuestionAboutBeingStuck() {
        long id = add("Stuck on You");
        hub.store.update(id, new ChallengeUpdate(Status.IN_PROGRESS, "Maya", 0, false));

        assertThat(ask("Who worked on Stuck on You?")).startsWith("Players involved: Maya.");
        assertThat(ask("Who was stuck on Stuck on You?")).startsWith("The log shows nobody stuck on Stuck on You.");
    }

    @Test
    void theLongestNameInTheQuestionIsMeant() {
        hub.store.setNote(add("Baby RSA 2"), "the second one");
        hub.store.setNote(BABY_RSA, "the first one");
        hub.store.addPlayer("Maya Lin", 48);

        assertThat(ask("What did we try on Baby RSA 2?")).endsWith("the second one");
        assertThat(ask("What did we try on Baby RSA?")).endsWith("the first one");
        assertThat(ask("Which badges does Maya Lin have?")).isEqualTo("Maya Lin has no badges yet.");
        assertThat(ask("What should Maya Lin do next?")).contains("Maya Lin");
    }

    @Test
    void aNameWithoutLatinLettersIsNotFoundInEveryQuestion() {
        add("日本語");

        assertThat(ask("你好")).isEqualTo(RuleBasedAssistant.HELP);
    }
}
