package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.challenge.ChallengePatch;
import tools.jackson.databind.json.JsonMapper;

/** The details of a challenge and an event, changed one field at a time by admins with an old form. */
class DetailsPatchTest {

    private static final Instant NOW = Instant.parse("2027-01-16T12:00:00Z");
    private static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);
    private static final JsonMapper JSON = new JsonMapper();
    /** In progress, by Sheldon, 2 hours, with a link. */
    private static final long BABY_RSA = 5;
    /** Open, by nobody. */
    private static final long STACK = 10;
    /** Solved by Sheldon. */
    private static final long COOKIE = 2;

    private final EventStore store = new EventStore(CLOCK);
    private final int seeded = store.activity(EventStore.LIVE_EVENT_ID).size();
    private final CtfEvent live = store.event(EventStore.LIVE_EVENT_ID).orElseThrow();

    private Challenge patch(long id, String json) {
        return store.patch(id, ChallengePatch.from(JSON.readTree(json))).orElseThrow();
    }

    private Challenge stored(long id) {
        return store.challenges(EventStore.LIVE_EVENT_ID).stream().filter(c -> c.id() == id).findFirst().orElseThrow();
    }

    private CtfEvent patchEvent(String json) {
        return store.patchEvent(live.id(), EventPatch.from(JSON.readTree(json))).orElseThrow();
    }

    /** Newest first. */
    private List<String> recorded() {
        List<Activity> all = store.activity(EventStore.LIVE_EVENT_ID);
        return all.subList(0, all.size() - seeded).stream().map(Activity::text).toList();
    }

    private void refused(long id, String json, String reason) {
        HubState before = store.exportState();
        assertThatIllegalArgumentException().isThrownBy(() -> patch(id, json)).withMessage(reason);
        assertThat(store.exportState()).isEqualTo(before);
    }

    private void eventRefused(String json, String reason) {
        HubState before = store.exportState();
        assertThatIllegalArgumentException().isThrownBy(() -> patchEvent(json)).withMessage(reason);
        assertThat(store.exportState()).isEqualTo(before);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "name|\"Baby RSA 2\"", "category|\"MISC\"", "points|250", "estimateHours|4.5",
            "link|\"https://ctf.example.org/new\"" })
    void eachDetailAloneLeavesTheRestAndCountsAsAnEdit(String field, String value) {
        Challenge before = stored(BABY_RSA);

        Challenge after = patch(BABY_RSA, "{\"" + field + "\":" + value + "}");

        assertThat(JSON.valueToTree(after).get(field)).isEqualTo(JSON.readTree(value));
        assertThat(after).usingRecursiveComparison().ignoringFields(field).isEqualTo(before);
        assertThat(stored(BABY_RSA)).isEqualTo(after);
        assertThat(recorded()).containsExactly(after.name() + " was edited");
    }

    @Test
    void editsOfTwoAdminsToDifferentDetailsBothSurvive() {
        // Both forms were filled with the same values.
        patch(BABY_RSA, "{\"points\":250}");
        patch(BABY_RSA, "{\"name\":\"Baby RSA (fixed)\"}");

        assertThat(stored(BABY_RSA).points()).isEqualTo(250);
        assertThat(stored(BABY_RSA).name()).isEqualTo("Baby RSA (fixed)");
    }

    @Test
    void editsOfTwoAdminsToDifferentPartsOfAnEventBothSurvive() {
        Instant end = live.end().plusSeconds(3600);
        patchEvent("{\"end\":\"" + end + "\"}");
        patchEvent("{\"name\":\"Nebula Nights II\"}");

        assertThat(store.event(live.id())).contains(new CtfEvent(live.id(), "Nebula Nights II", live.start(), end));
    }

    @Test
    void oneRequestCanMixBoardAndDetails() {
        Challenge after = patch(STACK, "{\"assignee\":\"Maya\",\"points\":450,\"addHours\":0.5}");

        assertThat(after.status()).isEqualTo(Status.IN_PROGRESS);
        assertThat(after.assignee()).isEqualTo("Maya");
        assertThat(after.hoursSpent()).isEqualTo(0.5);
        assertThat(after.points()).isEqualTo(450);
        assertThat(stored(STACK)).isEqualTo(after);
        assertThat(recorded()).containsExactly(after.name() + " was edited", "Maya started " + after.name());
    }

    @Test
    void theEntriesOfAMixedPatchDescribeTheChallengeAsItIsAfterIt() {
        Challenge after = patch(STACK,
                "{\"status\":\"SOLVED\",\"assignee\":\"Maya\",\"firstBlood\":true,\"name\":\"Stack Crash\",\"points\":450}");

        assertThat(after.points()).isEqualTo(450);
        assertThat(recorded()).containsExactly("Stack Crash was edited", "First blood on Stack Crash by Maya",
                "Maya solved Stack Crash (+450 points)");
        assertThat(store.activity(EventStore.LIVE_EVENT_ID).subList(0, 3))
                .extracting(Activity::challengeName).containsOnly("Stack Crash");
    }

    @Test
    void aRefusedPartRefusesTheWholeMix() {
        refused(STACK, "{\"assignee\":\"Maya\",\"points\":0}", "Points must be a number from 1 to 1000.");
        refused(STACK, "{\"status\":\"SOLVED\",\"points\":450}", "Pick an assignee before setting this status");
    }

    @Test
    void aNullOrBlankLinkIsNoneAndAnAbsentOneIsKept() {
        String link = stored(BABY_RSA).link();
        assertThat(link).isNotNull();

        assertThat(patch(BABY_RSA, "{\"points\":250}").link()).isEqualTo(link);
        assertThat(patch(BABY_RSA, "{\"link\":null}").link()).isNull();
        patch(BABY_RSA, "{\"link\":\"" + link + "\"}");
        assertThat(patch(BABY_RSA, "{\"link\":\" \"}").link()).isNull();
    }

    @Test
    void editingASolveOfARemovedPlayerLeavesTheSolveAlone() {
        store.removePlayer("Sheldon");
        Challenge before = stored(COOKIE);

        Challenge after = patch(COOKIE, "{\"points\":120}");

        assertThat(after).usingRecursiveComparison().ignoringFields("points").isEqualTo(before);
    }

    @ParameterizedTest
    @ValueSource(strings = { "\"\"", "\"  \"", "null", "5", "{}" })
    void aWrongNameIsRefused(String value) {
        refused(BABY_RSA, "{\"name\":" + value + "}", "Give the challenge a name of at most 80 characters.");
        eventRefused("{\"name\":" + value + "}", "Give the event a name of at most 60 characters.");
    }

    @Test
    void theLongestNamesAreTheSameAsForAFullEdit() {
        assertThat(patch(BABY_RSA, "{\"name\":\"" + "x".repeat(80) + "\"}").name()).hasSize(80);
        assertThat(patchEvent("{\"name\":\"" + "x".repeat(60) + "\"}").name()).hasSize(60);
        refused(BABY_RSA, "{\"name\":\"" + "x".repeat(81) + "\"}",
                "Give the challenge a name of at most 80 characters.");
        eventRefused("{\"name\":\"" + "x".repeat(61) + "\"}", "Give the event a name of at most 60 characters.");
    }

    @ParameterizedTest
    @ValueSource(strings = { "\"web\"", "\"\"", "\"0\"", "0", "null", "[]" })
    void aWrongCategoryIsRefused(String value) {
        refused(BABY_RSA, "{\"category\":" + value + "}",
                "Pick a category: WEB, CRYPTO, PWN, REVERSING, FORENSICS or MISC.");
    }

    @ParameterizedTest
    @ValueSource(strings = { "0", "-1", "1001", "1.5", "1e999", "99999999999", "\"100\"", "null" })
    void wrongPointsAreRefused(String value) {
        refused(BABY_RSA, "{\"points\":" + value + "}", "Points must be a number from 1 to 1000.");
    }

    @ParameterizedTest
    @ValueSource(strings = { "0", "-0.5", "48.5", "1e999", "\"2\"", "null" })
    void aWrongEstimateIsRefused(String value) {
        refused(BABY_RSA, "{\"estimateHours\":" + value + "}", "The estimate must be more than 0 and at most 48 hours.");
    }

    @ParameterizedTest
    @ValueSource(strings = { "\"javascript:alert(1)\"", "\"ctf.example.org\"", "\"https://u:p@ctf.example.org\"", "5",
            "[]" })
    void aWrongLinkIsRefused(String value) {
        refused(BABY_RSA, "{\"link\":" + value + "}", "Link must start with http:// or https://.");
    }

    @Test
    void eachFieldOfAnEventAloneLeavesTheOthers() {
        Instant start = live.start().minusSeconds(60);
        Instant end = live.end().plusSeconds(60);

        assertThat(patchEvent("{\"name\":\"New\"}")).isEqualTo(new CtfEvent(live.id(), "New", live.start(), live.end()));
        assertThat(patchEvent("{\"start\":\"" + start + "\"}"))
                .isEqualTo(new CtfEvent(live.id(), "New", start, live.end()));
        assertThat(patchEvent("{\"end\":\"" + end + "\"}")).isEqualTo(new CtfEvent(live.id(), "New", start, end));
        assertThat(store.event(live.id())).contains(new CtfEvent(live.id(), "New", start, end));
        assertThat(recorded()).isEmpty();
        assertThat(store.patchEvent(999, EventPatch.from(JSON.readTree("{\"name\":\"New\"}")))).isEmpty();
    }

    @Test
    void thePeriodRulesHoldForTheMergedEvent() {
        String order = "The end must be after the start.";
        String length = "An event can last at most 7 days.";
        eventRefused("{\"end\":\"" + live.start().minusSeconds(1) + "\"}", order);
        eventRefused("{\"end\":\"" + live.start() + "\"}", order);
        eventRefused("{\"start\":\"" + live.end() + "\"}", order);
        eventRefused("{\"end\":\"" + live.start().plus(EventStore.MAX_EVENT_LENGTH).plusSeconds(1) + "\"}", length);
        eventRefused("{\"start\":\"" + live.end().minus(EventStore.MAX_EVENT_LENGTH).minusSeconds(1) + "\"}", length);

        // Each date alone would break a rule, together they are fine.
        assertThat(patchEvent("{\"start\":\"2028-01-01T00:00:00Z\",\"end\":\"2028-01-02T00:00:00Z\"}").start())
                .isEqualTo("2028-01-01T00:00:00Z");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', quoteCharacter = '\'', value = {
            "{\"start\":null}|Give the event a valid start time.",
            "{\"start\":\"tomorrow\"}|Give the event a valid start time.",
            "{\"end\":5}|Give the event a valid end time.",
            "{\"end\":\"2027-01-16\"}|Give the event a valid end time.",
            "{\"name\":\"X\",\"id\":3}|Unknown field \"id\".",
            "{}|Send at least one field to change.",
            "[]|The request body does not have the expected shape." })
    void otherWrongEventBodiesAreRefused(String json, String reason) {
        eventRefused(json, reason);
    }

    @Test
    void whatWasPatchedSurvivesARestart() {
        patch(BABY_RSA, "{\"name\":\"Renamed\",\"link\":null,\"status\":\"STUCK\"}");
        patchEvent("{\"name\":\"New\",\"end\":\"" + live.end().plusSeconds(60) + "\"}");
        HubState saved = store.exportState();

        EventStore restarted = new EventStore(CLOCK);
        restarted.importState(JSON.readValue(JSON.writeValueAsBytes(saved), HubState.class));

        assertThat(restarted.exportState()).isEqualTo(saved);
    }
}
