package nl.sheldongopi.ctfhub.assistant;

import static nl.sheldongopi.ctfhub.event.EventStore.LIVE_EVENT_ID;
import static nl.sheldongopi.ctfhub.event.EventStore.PAST_EVENT_ID;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;
import nl.sheldongopi.ctfhub.event.EventDetails;

/** Answers before the start and after the end of an event, at the fixed time of {@link TestHub}. */
class OutsideTheEventTest {

    private final TestHub hub = new TestHub();

    /** A ten hour event with one open challenge. */
    private long event(Duration sinceStart) {
        var start = TestHub.NOW.minus(sinceStart);
        long event = hub.store.addEvent(new EventDetails("Test", start, start.plus(Duration.ofHours(10)))).id();
        hub.store.add(event, new ChallengeDetails("Warmup", Category.WEB, 100, 1)).orElseThrow();
        return event;
    }

    private long notStarted() {
        return event(Duration.ofHours(-3));
    }

    private long ended() {
        return event(Duration.ofHours(11));
    }

    private String ask(long event, String question) {
        return hub.ruleBased.ask(event, question).text();
    }

    @Test
    void thereIsNoSummaryBeforeTheStart() {
        Answer answer = hub.ruleBased.ask(notStarted(), "How did the event go?");

        assertThat(answer.text()).isEqualTo("The event has not started yet. It starts in 3 h 0 min.");
        assertThat(answer.sources()).containsExactly("getChallenges", "getProgress");
    }

    @Test
    void nothingIsCheckedForAttentionBeforeTheStart() {
        Answer answer = hub.ruleBased.ask(notStarted(), "What needs attention?");

        assertThat(answer.text()).isEqualTo("The event has not started yet, so nothing is checked.");
        assertThat(answer.sources()).containsExactly("getAttention", "getProgress");
    }

    @Test
    void nobodyHasCapacityOrOverloadAfterTheEnd() {
        Answer answer = hub.ruleBased.ask(PAST_EVENT_ID, "Who still has capacity?");

        assertThat(answer.text()).isEqualTo("The event has ended, so nobody has capacity to take anything on.");
        assertThat(answer.sources()).containsExactly("getProgress");
        assertThat(ask(PAST_EVENT_ID, "How many hours does Noor have left?"))
                .isEqualTo("The event has ended, so Noor has no time left in it.");
        assertThat(ask(PAST_EVENT_ID, "Is Noor overloaded?"))
                .isEqualTo("The event has ended, so Noor is not overloaded.");
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "Am I free?", "Noor").text())
                .isEqualTo("The event has ended, so Noor has no time left in it.");
    }

    @Test
    void anOverloadIsOverWithTheEvent() {
        // The live demo event, where Jax is overloaded, moved to the past.
        var start = TestHub.NOW.minus(Duration.ofHours(30));
        hub.store.editEvent(LIVE_EVENT_ID, new EventDetails("Test", start, start.plus(Duration.ofHours(24))));

        assertThat(ask(LIVE_EVENT_ID, "Is anyone overloaded?"))
                .isEqualTo("The event has ended, so nobody is overloaded.");
        assertThat(ask(LIVE_EVENT_ID, "Is Jax overloaded?"))
                .isEqualTo("The event has ended, so Jax is not overloaded.");
    }

    @Test
    void nothingIsPickedAfterTheEndAlthoughAChallengeIsStillOpen() {
        assertThat(ask(ended(), "What should we pick next?"))
                .isEqualTo("The event has ended, so there is nothing left to pick.");
    }

    @Test
    void theEndItselfCountsAsEnded() {
        assertThat(ask(event(Duration.ofHours(10)), "Who still has capacity?")).startsWith("The event has ended");
    }

    @Test
    void planningBeforeTheStartStillWorks() {
        long event = notStarted();

        assertThat(ask(event, "What should we pick next?")).startsWith("Pick Warmup next");
        assertThat(ask(event, "Who still has capacity?")).doesNotContain("The event");
    }

    @Test
    void anEndedEventWithASolveStillHasItsSummary() {
        long event = ended();
        long warmup = hub.store.challenges(event).getFirst().id();
        hub.store.update(warmup, new ChallengeUpdate(Status.SOLVED, "Maya", 1, false));

        assertThat(ask(event, "How did the event go?")).startsWith("The team has 100 of 100 points");
    }
}
