package nl.sheldongopi.ctfhub.event;

import static nl.sheldongopi.ctfhub.event.EventStore.LIVE_EVENT_ID;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengePatch;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;
import tools.jackson.databind.json.JsonMapper;

/** The flag a team keeps with a challenge; challenge 5 is Baby RSA. */
class ChallengeFlagTest {

    private static final Clock CLOCK = Clock.fixed(Instant.parse("2027-01-16T12:30:00Z"), ZoneOffset.UTC);
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String FLAG = "BIG{some_text}";

    @TempDir
    Path folder;

    private final EventStore store = new EventStore(CLOCK);

    private static Challenge patch(EventStore on, String body) {
        return on.patch(5, ChallengePatch.from(JSON.readTree(body))).orElseThrow();
    }

    private static Challenge save(EventStore on, String flag) {
        return patch(on, JSON.writeValueAsString(java.util.Map.of("flag", flag)));
    }

    private static java.util.List<Activity> log(EventStore on) {
        return on.challengeActivity(5).orElseThrow();
    }

    @Test
    void isSetTrimmedChangedAndCleared() {
        assertThat(save(store, "  " + FLAG + " ").flag()).isEqualTo(FLAG);
        assertThat(save(store, "BIG{other}").flag()).isEqualTo("BIG{other}");
        assertThat(patch(store, "{\"flag\":null}").flag()).isNull();
        save(store, FLAG);
        assertThat(save(store, "   ").flag()).isNull();
        save(store, FLAG);
        assertThat(save(store, "").flag()).isNull();
    }

    @Test
    void refusesTooLongAndWrongType() {
        String longest = "x".repeat(200);
        assertThat(save(store, " " + longest + " ").flag()).isEqualTo(longest);
        for (String body : new String[] { "{\"flag\":\"" + longest + "x\"}", "{\"flag\":5}", "{\"flag\":true}",
                "{\"flag\":[\"a\"]}" }) {
            assertThatThrownBy(() -> patch(store, body)).hasMessage("A flag must be text of at most 200 characters.");
        }
        assertThat(save(store, longest).flag()).isEqualTo(longest);
    }

    @Test
    void refusesAControlCharacterInsideAndChangesNothing() {
        save(store, FLAG);
        int before = log(store).size();

        for (String control : new String[] { "\n", "\r", "\t", "\u0085" }) {
            assertThatThrownBy(() -> save(store, "BIG{a" + control + "b}"))
                    .hasMessage("A flag must be one line of text.");
        }

        assertThat(store.challenges(LIVE_EVENT_ID).get(4).flag()).isEqualTo(FLAG);
        assertThat(log(store)).hasSize(before);
    }

    @Test
    void trimsLikeThePageDoes() {
        assertThat(save(store, "\u00A0\uFEFF\u3000" + FLAG + "\u00A0\r\n").flag()).isEqualTo(FLAG);
        assertThat(save(store, "\u00A0\u00A0").flag()).isNull();
        assertThat(save(store, "\u00A0" + "x".repeat(200) + "\u00A0").flag()).hasSize(200);
    }

    @Test
    void anImportKeepsALineBreakAndDropsABlankFlag() {
        String json = JSON.writeValueAsString(store.exportState())
                .replaceFirst("\"flag\":null", "\"flag\":\"BIG{a\\\\nb}\"")
                .replaceFirst("\"flag\":null", "\"flag\":\"\u00A0\"");

        store.importState(JSON.readValue(json, HubState.class));

        assertThat(store.exportState().challenges()).extracting(Challenge::flag)
                .startsWith("BIG{a\nb}", null);
    }

    @Test
    void theLogSaysThatItChangedButNeverTheFlag() {
        int before = log(store).size();

        save(store, FLAG);
        save(store, " " + FLAG);
        patch(store, "{\"flag\":null}");
        patch(store, "{\"flag\":null}");

        assertThat(log(store)).hasSize(before + 2);
        assertThat(log(store)).extracting(Activity::text)
                .contains("The flag for Baby RSA was saved", "The flag was removed from Baby RSA")
                .noneMatch(text -> text.contains(FLAG));
    }

    @Test
    void anExpectedFlagThatMatchesIsReplaced() {
        assertThat(patch(store, "{\"flag\":\"BIG{first}\",\"expectedFlag\":null}").flag()).isEqualTo("BIG{first}");
        // Both sides are trimmed like a stored flag.
        assertThat(patch(store, "{\"flag\":\" BIG{second} \",\"expectedFlag\":\"\u00A0BIG{first}\\n\"}").flag())
                .isEqualTo("BIG{second}");
        assertThat(patch(store, "{\"flag\":null,\"expectedFlag\":\"BIG{second}\"}").flag()).isNull();
        // A blank expectation is the same as none.
        assertThat(patch(store, "{\"flag\":\"BIG{third}\",\"expectedFlag\":\"  \"}").flag()).isEqualTo("BIG{third}");
    }

    @Test
    void anotherFlagThanExpectedChangesNothingAtAll() throws IOException {
        Path file = folder.resolve("hub-state.json");
        Path backup = folder.resolve("hub-state.json.bak");
        EventStore saving = new EventStore(CLOCK, file.toString());
        save(saving, "BIG{first}");
        save(saving, FLAG);
        var state = saving.exportState();
        String written = Files.readString(file);
        String older = Files.readString(backup);

        for (String expected : new String[] { "null", "\"\"", "\"BIG{first}\"", "\"" + "x".repeat(201) + "\"" }) {
            for (String flag : new String[] { "\"BIG{mine}\"", "null" }) {
                assertThatThrownBy(() -> patch(saving, "{\"status\":\"STUCK\",\"name\":\"Other\",\"flag\":" + flag
                        + ",\"expectedFlag\":" + expected + "}"))
                        .isInstanceOfSatisfying(FlagChangedException.class,
                                e -> assertThat(e.current()).isEqualTo(FLAG))
                        .hasMessage("Another flag was saved for this challenge.");
            }
        }

        assertThat(saving.exportState()).isEqualTo(state);
        assertThat(Files.readString(file)).isEqualTo(written);
        assertThat(Files.readString(backup)).isEqualTo(older);
    }

    @Test
    void theFlagThatIsAlreadyThereIsNoConflict() {
        save(store, FLAG);
        int before = log(store).size();

        for (String expected : new String[] { "null", "\"BIG{old}\"" }) {
            assertThat(patch(store, "{\"flag\":\" " + FLAG + " \",\"expectedFlag\":" + expected + "}").flag())
                    .isEqualTo(FLAG);
        }

        assertThat(log(store)).hasSize(before);
    }

    @Test
    void anExpectedFlagNeedsAFlagAndTextOrNull() {
        for (String body : new String[] { "{\"expectedFlag\":null}", "{\"expectedFlag\":\"x\",\"status\":\"STUCK\"}" }) {
            assertThatThrownBy(() -> patch(store, body)).hasMessage("Send expectedFlag only together with flag.");
        }
        for (String wrong : new String[] { "5", "true", "[\"a\"]", "{}" }) {
            assertThatThrownBy(() -> patch(store, "{\"flag\":\"x\",\"expectedFlag\":" + wrong + "}"))
                    .hasMessage("Expected flag must be the flag you last saw, or null.");
        }
    }

    @Test
    void staysThroughOtherChanges() {
        save(store, FLAG);

        // The full PUT paths do not know the field.
        store.update(5, new ChallengeUpdate(Challenge.Status.SOLVED, "Sheldon", 3, false));
        store.update(5, new ChallengeUpdate(Challenge.Status.IN_PROGRESS, "Sheldon", 3, false));
        Challenge current = store.challenges(LIVE_EVENT_ID).get(4);
        store.edit(5, new ChallengeDetails("Baby RSA", current.category(), 250, 3, null));
        store.renamePlayer("Sheldon", "Shel");
        store.removePlayer("Shel");

        assertThat(store.challenges(LIVE_EVENT_ID).get(4).flag()).isEqualTo(FLAG);
    }

    @Test
    void survivesARestartAndTheSameFlagIsNotWrittenAgain() throws IOException {
        Path file = folder.resolve("hub-state.json");
        EventStore saving = new EventStore(CLOCK, file.toString());
        save(saving, FLAG);
        save(saving, "BIG{second}");
        Path backup = folder.resolve("hub-state.json.bak");
        String before = Files.readString(backup);

        save(saving, "BIG{second}");

        // A second write would have replaced the backup with the newest version.
        assertThat(Files.readString(backup)).isEqualTo(before).contains(FLAG);
        EventStore restarted = new EventStore(CLOCK, file.toString());
        assertThat(restarted.exportState()).isEqualTo(saving.exportState());
        assertThat(restarted.challenges(LIVE_EVENT_ID).get(4).flag()).isEqualTo("BIG{second}");
    }

    @Test
    void anOlderFileLoadsWithoutFlags() throws IOException {
        Path file = folder.resolve("hub-state.json");
        String old = JSON.writeValueAsString(store.exportState()).replace(",\"flag\":null", "");
        assertThat(old).doesNotContain("\"flag\"");
        Files.writeString(file, old);

        EventStore loaded = new EventStore(CLOCK, file.toString());

        assertThat(loaded.challenges(LIVE_EVENT_ID)).hasSize(12).allMatch(c -> c.flag() == null);
    }

    @Test
    void anImportWithATooLongFlagIsRefused() {
        String json = JSON.writeValueAsString(store.exportState())
                .replaceFirst("\"flag\":null", "\"flag\":\"" + "x".repeat(201) + "\"");

        assertThatThrownBy(() -> store.importState(JSON.readValue(json, HubState.class)))
                .hasMessage("Challenge Sanity Check: A flag must be text of at most 200 characters.");
        assertThat(store.challenges(LIVE_EVENT_ID)).allMatch(c -> c.flag() == null);
    }
}
