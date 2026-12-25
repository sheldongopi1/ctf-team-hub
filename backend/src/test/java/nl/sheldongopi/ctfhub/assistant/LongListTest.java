package nl.sheldongopi.ctfhub.assistant;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.List;
import java.util.stream.IntStream;

import org.junit.jupiter.api.Test;

import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;
import nl.sheldongopi.ctfhub.event.EventDetails;

/** A big event: the lists no longer fit in the chat panel. */
class LongListTest {

    private final TestHub hub = new TestHub();
    private final long event = hub.store
            .addEvent(new EventDetails("Big CTF", TestHub.NOW.minus(Duration.ofHours(1)),
                    TestHub.NOW.plus(Duration.ofHours(20))))
            .id();

    private String ask(String question) {
        return hub.ruleBased.ask(event, question).text();
    }

    /** Challenge n is worth 100 + n points, so the last one added is listed first. */
    private List<Long> add(int count, Category category) {
        return IntStream.rangeClosed(1, count).mapToObj(n -> hub.store
                .add(event, new ChallengeDetails("%s %02d".formatted(category, n), category, 100 + n, 1))
                .orElseThrow().id()).toList();
    }

    private void set(List<Long> ids, Status status, String player, double spent, boolean firstBlood) {
        ids.forEach(id -> hub.store.update(id, new ChallengeUpdate(status, player, spent, firstBlood)));
    }

    /** Ten items and one line with the rest; "show all" gives every item and no such line. */
    private void cutsAfterTen(String question, int items) {
        String cut = ask(question);
        String full = ask(question + " show all");

        assertThat(cut).as(question)
                .endsWith("\n…and %d more. Ask again with \"show all\" to see every one.".formatted(items - 10));
        assertThat(full).as(question).doesNotContain("…and");
        assertThat(full.lines().count()).as(question).isEqualTo(cut.lines().count() + items - 11);
        assertThat(full).as(question).startsWith(cut.substring(0, cut.lastIndexOf('\n')));
    }

    @Test
    void openChallengesShowTheFirstTenAndTheFullCount() {
        add(25, Category.WEB);

        String text = ask("What is open?");

        assertThat(text.lines()).hasSize(12).startsWith("25 challenges are open:",
                "- WEB 25 (WEB, 125 points, open), nobody yet, 0 h spent");
        assertThat(text).contains("- WEB 16 (").doesNotContain("WEB 15");
        cutsAfterTen("What is open?", 25);
    }

    @Test
    void tenFitAndElevenDoNot() {
        add(10, Category.WEB);
        assertThat(ask("What is open?").lines()).hasSize(11);
        assertThat(ask("What is open?")).doesNotContain("…and");

        add(1, Category.CRYPTO);
        assertThat(ask("What is open?")).contains("\n…and 1 more.");
    }

    @Test
    void theCutComesAfterTheFilter() {
        add(12, Category.WEB);
        add(13, Category.CRYPTO);

        assertThat(ask("Which crypto challenges are open?")).startsWith("13 crypto challenges are open:")
                .contains("…and 3 more.").doesNotContain("(WEB");
    }

    @Test
    void theWordsThatAskForEverything() {
        add(25, Category.WEB);

        for (String question : new String[] { "List all open challenges", "Show all open challenges",
                "Show every open challenge", "Show everything that is open", "Give the full list of open challenges",
                "What is open? Show all", "What is open, all of them?", "What is open, in full?" }) {
            assertThat(ask(question).lines()).as(question).hasSize(26);
        }
    }

    @Test
    void everyStatusListIsCut() {
        List<Long> ids = add(48, Category.WEB);
        set(ids.subList(0, 12), Status.STUCK, "Maya", 0, false);
        set(ids.subList(12, 24), Status.IN_PROGRESS, "Noor", 0, false);
        set(ids.subList(24, 36), Status.SOLVED, "Jax", 2, true);

        cutsAfterTen("Which challenges are stuck?", 12);
        cutsAfterTen("Who is working on the web challenges?", 12);
        cutsAfterTen("What have we solved?", 12);
        cutsAfterTen("Did we get a first blood?", 12);
        cutsAfterTen("What is Noor working on?", 12);
        cutsAfterTen("What is on Maya's plate?", 12);
        cutsAfterTen("What did Jax solve?", 12);
        cutsAfterTen("What is everybody doing?", 12);
        cutsAfterTen("What is Noor working on now?", 12);
        cutsAfterTen("Which challenges took longer than estimated?", 12);
        assertThat(ask("Did we get a first blood?")).startsWith("First blood on 12 challenges:");
        assertThat(ask("What is Noor working on?")).startsWith("Noor is on 12 challenges:");
    }

    @Test
    void theWarningThatTheEventEndsSoonDoesNotFallOff() {
        List<Long> ids = add(12, Category.WEB);
        set(ids, Status.IN_PROGRESS, "Maya", 0, false);
        // A forgotten timer each, so there are more warnings than fit.
        ids.forEach(id -> hub.store.startTimer(id, "Maya", TestHub.NOW.minus(Duration.ofHours(5))));
        hub.store.editEvent(event, new EventDetails("Big CTF", TestHub.NOW.minus(Duration.ofHours(6)),
                TestHub.NOW.plus(Duration.ofHours(1))));

        // Twelve timers, Maya over capacity and the end of the event.
        assertThat(ask("What needs attention?").lines()).hasSize(12).startsWith("14 things need attention:")
                .element(1).asString().startsWith("- Big CTF ends within");
        cutsAfterTen("What needs attention?", 14);
    }

    @Test
    void thePlanIsCutWithTheCountOnTop() {
        add(25, Category.WEB);

        assertThat(ask("What is the plan?")).startsWith("25 challenges are in the plan:");
        cutsAfterTen("What is the plan?", 25);
    }

    @Test
    void timersNotesAndEstimatesShowTheMostUsefulWhenCut() {
        List<Long> ids = add(12, Category.WEB);
        ids.forEach(id -> hub.store.setNote(id, "tried"));
        ids.forEach(id -> hub.store.startTimer(id, "Maya", TestHub.NOW.minus(Duration.ofMinutes(id))));
        set(ids.subList(0, 1), Status.IN_PROGRESS, "Jax", 9, false);

        // The notes were in the order of the board; cut, the most points come first.
        assertThat(ask("Which challenges have notes?").lines()).startsWith("12 challenges with a note:", "- WEB 12");
        cutsAfterTen("Which challenges have notes?", 12);
        assertThat(ask("Who is working on what?")).startsWith("12 timers are running:");
        cutsAfterTen("Who is working on what?", 12);
    }

    @Test
    void listsOfPlayersAreCut() {
        for (int n = 1; n <= 12; n++) {
            String name = "Player " + n;
            hub.store.addPlayer(name, 10);
            set(add(1, Category.values()[n % 6]).stream().toList(), Status.SOLVED, name, 1, true);
        }
        int players = hub.store.players().size();

        cutsAfterTen("Who is leading?", players);
        cutsAfterTen("Who still has capacity?", players);
        cutsAfterTen("Who has badges?", 12);
    }
}
