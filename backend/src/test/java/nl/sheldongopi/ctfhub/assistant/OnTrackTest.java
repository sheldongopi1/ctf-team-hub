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

/** "Are we on track?": the forecast, and the cases in which there is none. */
class OnTrackTest {

    private final TestHub hub = new TestHub();

    private String ask(long event) {
        return hub.ruleBased.ask(event, "Are we on track?").text();
    }

    /** An event of the given hours that started so long before "now"; a negative time is in the future. */
    private long event(Duration ago, int hours) {
        var start = TestHub.NOW.minus(ago);
        return hub.store.addEvent(new EventDetails("Night CTF", start, start.plus(Duration.ofHours(hours)))).id();
    }

    private long add(long event, String name, int points) {
        return hub.store.add(event, new ChallengeDetails(name, Category.WEB, points, 1)).orElseThrow().id();
    }

    private void solve(long challenge) {
        hub.store.update(challenge, new ChallengeUpdate(Status.SOLVED, "Maya", 1, false));
    }

    @Test
    void midEventProjectsTheEndResultAtTheCurrentPace() {
        Answer answer = hub.ruleBased.ask(LIVE_EVENT_ID, "Are we on track?");

        // 600 points in 10.5 of 24 hours.
        assertThat(answer.text()).isEqualTo("""
                The team has 600 of 2800 points: 21% of the points with 44% of the time gone.
                At this pace the team ends on about 1371 of 2800 points. \
                That is a straight line from the points so far, not a promise.""");
        assertThat(answer.sources()).containsExactly("getProgress");
    }

    @Test
    void aPaceThatGetsThereSaysHowLongBeforeTheEnd() {
        long event = event(Duration.ofHours(2), 10);
        solve(add(event, "Done", 300));
        add(event, "Open", 100);

        // 150 points an hour, so all 400 points after 2.7 of the 10 hours.
        assertThat(ask(event)).contains("75% of the points with 20% of the time gone.",
                "At this pace the team solves everything about 7 h before the end.");
    }

    @Test
    void notStarted() {
        long event = event(Duration.ofHours(-2), 10);
        add(event, "Open", 100);

        assertThat(ask(event)).isEqualTo("The event has not started yet. It starts in 2 h 0 min.");
    }

    @Test
    void endedGivesTheResultAsTheSummaryDoes() {
        Answer answer = hub.ruleBased.ask(PAST_EVENT_ID, "Are we on track?");

        assertThat(answer.text()).isEqualTo(
                "The event has ended. " + hub.ruleBased.ask(PAST_EVENT_ID, "How did the event go?").text());
        assertThat(answer.sources()).containsExactlyInAnyOrder("getProgress", "getChallenges");
    }

    @Test
    void nothingSolvedHasNoPace() {
        long event = event(Duration.ofHours(2), 10);
        add(event, "Open", 100);

        assertThat(ask(event))
                .isEqualTo("There is too little to project from: no points are solved yet, so there is no pace.");
    }

    @Test
    void theFirstHourIsTooShortToProjectFrom() {
        long event = event(Duration.ofMinutes(20), 10);
        solve(add(event, "Done", 100));
        add(event, "Open", 100);

        assertThat(ask(event)).isEqualTo("There is too little to project from: the event has only run for 20 min, "
                + "and in the first hour one solve changes the pace too much.");
    }

    @Test
    void allSolvedAndNoChallengesNeedNoForecast() {
        long event = event(Duration.ofHours(2), 10);
        assertThat(ask(event)).isEqualTo("There is nothing to project: the event has no points to solve.");

        solve(add(event, "Done", 100));
        assertThat(ask(event)).isEqualTo("The team has all 100 points: everything is solved.");
    }

    @Test
    void almostEverythingIsNotAHundredPercent() {
        long event = event(Duration.ofMinutes(24 * 60 - 5), 24);
        solve(add(event, "Done", 999));
        add(event, "Open", 1);

        assertThat(ask(event)).contains("The team has 999 of 1000 points: 99% of the points with 99% of the time gone.");
        assertThat(hub.ruleBased.ask(event, "How many points do we have?").text())
                .startsWith("The team has 999 of 1000 points (99%).");
    }

    @Test
    void aLittleIsNotZeroPercent() {
        long event = event(Duration.ofHours(2), 10);
        solve(add(event, "Done", 1));
        add(event, "Open", 999);

        assertThat(ask(event)).contains("The team has 1 of 1000 points: 1% of the points");
    }

    @Test
    void namingTheEndDoesNotMakeItAQuestionAboutTheTimeLeft() {
        String onTrack = ask(LIVE_EVENT_ID);

        for (String question : new String[] { "Are we on track to finish before the end?",
                "Are we on track to solve everything in time?", "Will we finish before the end?",
                "Can we finish in time?" }) {
            assertThat(hub.ruleBased.ask(LIVE_EVENT_ID, question).text()).as(question).isEqualTo(onTrack);
        }
    }

    @Test
    void otherWordingsAskTheSame() {
        String onTrack = ask(LIVE_EVENT_ID);

        for (String question : new String[] { "Is the team still on track?", "Will we finish everything?",
                "Can we solve all the challenges in time?", "How are we doing against the clock?",
                "What will we end on?", "Where will we end up?" }) {
            assertThat(hub.ruleBased.ask(LIVE_EVENT_ID, question).text()).as(question).isEqualTo(onTrack);
        }
    }

    @Test
    void nearMissesKeepTheirOwnAnswers() {
        String onTrack = ask(LIVE_EVENT_ID);

        for (String question : new String[] { "What should I do next?", "Who is on track to finish?",
                "Track down who solved Packet Soup", "How much time is left?", "How are we doing?",
                "When does it end?", "Is Noor on track?", "Are we on track with Baby RSA?",
                "What did we finish?" }) {
            assertThat(hub.ruleBased.ask(LIVE_EVENT_ID, question).text()).as(question).isNotEqualTo(onTrack);
        }
    }
}
