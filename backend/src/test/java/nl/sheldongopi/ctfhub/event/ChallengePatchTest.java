package nl.sheldongopi.ctfhub.event;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.CountDownLatch;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.ChallengePatch;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;
import tools.jackson.databind.json.JsonMapper;

/** A change of only some fields, on top of what is stored. */
class ChallengePatchTest {

    private static final Instant NOW = Instant.parse("2027-01-16T12:00:00Z");
    private static final JsonMapper JSON = new JsonMapper();
    /** In progress, by Sheldon, 2 hours. */
    private static final long BABY_RSA = 5;
    /** Stuck, by Jax, 3 hours. */
    private static final long HEAP = 9;
    /** Open, by nobody. */
    private static final long STACK = 10;
    /** Solved by Sheldon, 1 hour, no first blood. */
    private static final long COOKIE = 2;
    private static final String TOO_MANY = "Hours spent must be a number from 0 to 1000.";

    private final EventStore store = new EventStore(Clock.fixed(NOW, ZoneOffset.UTC));
    private final int seeded = store.activity(EventStore.LIVE_EVENT_ID).size();

    private Challenge patch(long id, String json) {
        return store.patch(id, ChallengePatch.from(JSON.readTree(json))).orElseThrow();
    }

    private Challenge stored(long id) {
        return store.challenges(EventStore.LIVE_EVENT_ID).stream().filter(c -> c.id() == id).findFirst().orElseThrow();
    }

    private List<String> recorded() {
        List<Activity> all = store.activity(EventStore.LIVE_EVENT_ID);
        return all.subList(0, all.size() - seeded).stream().map(Activity::text).toList();
    }

    private void refused(long id, String json, String reason) {
        Challenge before = stored(id);
        assertThatIllegalArgumentException().isThrownBy(() -> patch(id, json)).withMessage(reason);
        assertThat(stored(id)).isEqualTo(before);
        assertThat(recorded()).isEmpty();
    }

    private static void sameExcept(Challenge after, Challenge before, String... fields) {
        assertThat(after).usingRecursiveComparison().ignoringFields(fields).isEqualTo(before);
    }

    @Test
    void eachFieldAloneLeavesTheOthers() {
        Challenge before = stored(BABY_RSA);
        Challenge stuck = patch(BABY_RSA, "{\"status\":\"STUCK\"}");
        assertThat(stuck.status()).isEqualTo(STUCK);
        sameExcept(stuck, before, "status");

        Challenge maya = patch(BABY_RSA, "{\"assignee\":\"Maya\"}");
        assertThat(maya.assignee()).isEqualTo("Maya");
        sameExcept(maya, stuck, "assignee");

        Challenge hours = patch(BABY_RSA, "{\"hoursSpent\":4.5}");
        assertThat(hours.hoursSpent()).isEqualTo(4.5);
        sameExcept(hours, maya, "hoursSpent");

        Challenge solved = stored(COOKIE);
        Challenge blood = patch(COOKIE, "{\"firstBlood\":true}");
        assertThat(blood.firstBlood()).isTrue();
        sameExcept(blood, solved, "firstBlood");
        assertThat(stored(COOKIE)).isEqualTo(blood);
    }

    @Test
    void changesOfTwoPagesToDifferentFieldsBothSurvive() {
        // Both pages show 2 hours, in progress, Sheldon.
        patch(BABY_RSA, "{\"hoursSpent\":3}");
        patch(BABY_RSA, "{\"status\":\"STUCK\"}");
        patch(BABY_RSA, "{\"assignee\":\"Maya\"}");

        Challenge after = stored(BABY_RSA);
        assertThat(after.hoursSpent()).isEqualTo(3);
        assertThat(after.status()).isEqualTo(STUCK);
        assertThat(after.assignee()).isEqualTo("Maya");
    }

    @Test
    void changesAtTheSameMomentAllCount() throws InterruptedException {
        CountDownLatch start = new CountDownLatch(1);
        List<Thread> pages = List.of("{\"addHours\":0.5}", "{\"assignee\":\"Maya\"}").stream()
                .map(json -> Thread.ofPlatform().start(() -> {
                    try {
                        start.await();
                    } catch (InterruptedException e) {
                        return;
                    }
                    for (int i = 0; i < 200; i++) {
                        patch(BABY_RSA, json);
                    }
                }))
                .toList();
        start.countDown();
        for (Thread page : pages) {
            page.join();
        }

        assertThat(stored(BABY_RSA).hoursSpent()).isEqualTo(102);
        assertThat(stored(BABY_RSA).assignee()).isEqualTo("Maya");
    }

    @Test
    void aNullAssigneeIsNobodyAndAnAbsentOneIsKept() {
        assertThat(patch(HEAP, "{\"hoursSpent\":4}").assignee()).isEqualTo("Jax");
        assertThat(patch(HEAP, "{\"assignee\":null}").assignee()).isNull();
        assertThat(stored(HEAP).hoursSpent()).isEqualTo(4);
    }

    @Test
    void pickingSomebodyStartsAnOpenChallengeOnly() {
        assertThat(patch(STACK, "{\"assignee\":\"Maya\"}").status()).isEqualTo(IN_PROGRESS);
        // The page that sent this may still show it as open.
        assertThat(patch(HEAP, "{\"assignee\":\"Maya\"}").status()).isEqualTo(STUCK);
        assertThat(patch(COOKIE, "{\"assignee\":\"Maya\"}").status()).isEqualTo(SOLVED);
        assertThat(patch(STACK, "{\"status\":\"OPEN\",\"assignee\":\"Maya\"}").assignee()).isNull();
        assertThat(patch(STACK, "{\"assignee\":null}").status()).isEqualTo(OPEN);
    }

    @Test
    void addHoursGoesOnTopOfTheStoredHoursInTwoDecimals() {
        patch(BABY_RSA, "{\"hoursSpent\":0.1}");
        assertThat(patch(BABY_RSA, "{\"addHours\":0.2013888888888889}").hoursSpent()).isEqualTo(0.3);
        assertThat(patch(BABY_RSA, "{\"addHours\":1}").hoursSpent()).isEqualTo(1.3);

        Challenge solved = patch(BABY_RSA, "{\"status\":\"SOLVED\",\"addHours\":0.7}");
        assertThat(solved.hoursSpent()).isEqualTo(2);
        assertThat(solved.solvedAt()).isEqualTo(NOW);
    }

    @Test
    void addHoursStopsAtTheLimit() {
        assertThat(patch(BABY_RSA, "{\"addHours\":998}").hoursSpent()).isEqualTo(1000);
        for (String tooMuch : List.of("0.01", "1e999", "9".repeat(400))) {
            refused(BABY_RSA, "{\"addHours\":" + tooMuch + "}", TOO_MANY);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = { "0", "-1", "\"1\"", "null", "true" })
    void addHoursMustBeAPositiveNumber(String value) {
        refused(BABY_RSA, "{\"addHours\":" + value + "}", "Hours to add must be a number above 0.");
    }

    @ParameterizedTest
    @ValueSource(strings = { "-0.5", "1000.5", "1e999", "\"3\"", "null", "[]" })
    void wrongHoursAreRefused(String value) {
        refused(BABY_RSA, "{\"hoursSpent\":" + value + "}", TOO_MANY);
    }

    @ParameterizedTest
    @ValueSource(strings = { "\"DONE\"", "\"\"", "\"0\"", "0", "null", "{}" })
    void aWrongStatusIsRefused(String value) {
        refused(BABY_RSA, "{\"status\":" + value + "}", "Pick a status: OPEN, IN_PROGRESS, STUCK or SOLVED.");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', quoteCharacter = '\'', value = {
            "{\"assignee\":5}|Check the value of \"assignee\".",
            "{\"assignee\":\"Nemo\"}|Unknown player: Nemo",
            "{\"firstBlood\":\"true\"}|First blood must be true or false.",
            "{\"firstBlood\":null}|First blood must be true or false.",
            "{\"hoursSpent\":3,\"addHours\":1}|Send hoursSpent or addHours, not both.",
            "{\"status\":\"STUCK\",\"solvedAt\":1}|Unknown field \"solvedAt\".",
            "{}|Send at least one field to change.",
            "[]|The request body does not have the expected shape.",
            "null|The request body does not have the expected shape." })
    void otherWrongBodiesAreRefused(String json, String reason) {
        refused(BABY_RSA, json, reason);
    }

    @Test
    void theBoardRulesHoldForTheResult() {
        String pick = "Pick an assignee before setting this status";
        refused(STACK, "{\"status\":\"IN_PROGRESS\"}", pick);
        refused(STACK, "{\"status\":\"SOLVED\"}", pick);
        refused(BABY_RSA, "{\"assignee\":null}", pick);
        refused(COOKIE, "{\"assignee\":null}", pick);
        assertThat(patch(BABY_RSA, "{\"firstBlood\":true}").firstBlood()).isFalse();

        patch(COOKIE, "{\"firstBlood\":true}");
        Challenge reopened = patch(COOKIE, "{\"status\":\"STUCK\"}");
        assertThat(reopened.solvedAt()).isNull();
        assertThat(reopened.firstBlood()).isFalse();
        assertThat(patch(COOKIE, "{\"status\":\"OPEN\"}").assignee()).isNull();
    }

    @Test
    void aSolveKeepsItsTimeAndStopsTheTimer() {
        Instant solvedAt = stored(COOKIE).solvedAt();
        assertThat(patch(COOKIE, "{\"hoursSpent\":2}").solvedAt()).isEqualTo(solvedAt);

        store.startTimer(BABY_RSA, "Sheldon", null);
        patch(BABY_RSA, "{\"status\":\"SOLVED\"}");
        assertThat(store.timers(EventStore.LIVE_EVENT_ID)).isEmpty();
    }

    @Test
    void aSolveOfARemovedPlayerCanStillBeCorrected() {
        store.removePlayer("Sheldon");

        assertThat(patch(COOKIE, "{\"hoursSpent\":2}").assignee()).isEqualTo("Sheldon");
        assertThat(patch(COOKIE, "{\"addHours\":0.5}").hoursSpent()).isEqualTo(2.5);
        assertThatIllegalArgumentException().isThrownBy(() -> patch(COOKIE, "{\"status\":\"STUCK\"}"))
                .withMessage("Unknown player: Sheldon");
    }

    @Test
    void theLogIsTheSameAsForTheFullUpdate() {
        patch(BABY_RSA, "{\"hoursSpent\":3}");
        patch(BABY_RSA, "{\"addHours\":1}");
        assertThat(recorded()).isEmpty();
        patch(BABY_RSA, "{\"status\":\"STUCK\"}");
        patch(BABY_RSA, "{\"assignee\":\"Maya\"}");
        patch(BABY_RSA, "{\"status\":\"SOLVED\",\"firstBlood\":true}");
        patch(STACK, "{\"assignee\":\"Jax\"}");
        List<String> patched = recorded();

        EventStore other = new EventStore(Clock.fixed(NOW, ZoneOffset.UTC));
        other.update(BABY_RSA, new ChallengeUpdate(STUCK, "Sheldon", 4, false));
        other.update(BABY_RSA, new ChallengeUpdate(STUCK, "Maya", 4, false));
        other.update(BABY_RSA, new ChallengeUpdate(SOLVED, "Maya", 4, true));
        other.update(STACK, new ChallengeUpdate(IN_PROGRESS, "Jax", 0, false));
        assertThat(patched).hasSize(6).isEqualTo(other.activity(EventStore.LIVE_EVENT_ID).stream()
                .limit(6).map(Activity::text).toList());
    }
}
