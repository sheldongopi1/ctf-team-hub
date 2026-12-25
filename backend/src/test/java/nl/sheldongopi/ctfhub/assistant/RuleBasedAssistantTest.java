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

class RuleBasedAssistantTest {

    private final TestHub hub = new TestHub();

    private Answer ask(String question) {
        return hub.ruleBased.ask(LIVE_EVENT_ID, question);
    }

    @Test
    void capacityListsFreePlayersMostFreeFirstAndNamesTheOverloaded() {
        Answer answer = ask("Who still has capacity?");

        assertThat(answer.text()).startsWith("3 players still have capacity:")
                .containsSubsequence("Sheldon: 6 h free", "Maya: 5.5 h free", "Noor: 3.5 h free")
                .endsWith("Overloaded: Jax.");
        assertThat(answer.sources()).containsExactly("getCapacity");
        assertThat(answer.adapter()).isEqualTo("rule-based");
    }

    @Test
    void overloadedExplainsWhy() {
        assertThat(ask("Is anyone overloaded?").text())
                .isEqualTo("Jax is overloaded: 3 h of planned work but only 0.5 h left.");
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "is anyone overloaded").text()).isEqualTo("Nobody is overloaded.");
    }

    @Test
    void stuckCanBeNarrowedToACategory() {
        assertThat(ask("Which challenges are stuck?").text())
                .startsWith("2 challenges are stuck:").contains("Heap of Trouble", "Padding Oracle");

        Answer crypto = ask("Which crypto challenges are stuck?");
        assertThat(crypto.text()).startsWith("1 crypto challenge is stuck:")
                .contains("Padding Oracle (CRYPTO, 350 points, stuck), Noor, 5 h spent")
                .doesNotContain("Heap of Trouble");
        assertThat(crypto.sources()).containsExactly("getChallenges");

        assertThat(ask("Any web challenges stuck?").text()).isEqualTo("No web challenges are stuck.");
    }

    @Test
    void pickNextPrefersPointsPerHourAndChecksWhoHasTime() {
        Answer answer = ask("What should we pick next?");

        // Lattice Lunch gives 450 / 6 = 75 points per hour, more than the other open challenges.
        assertThat(answer.text()).startsWith("Pick Lattice Lunch next (CRYPTO, 450 points, about 6 h)")
                .contains("Sheldon has the most free time (6 h), enough for it.")
                .contains("After that: Crackme 1", "Stack Smash");
        assertThat(answer.sources()).containsExactly("getChallenges", "getCapacity");
    }

    @Test
    void pickNextSaysSoWhenNothingIsOpen() {
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "what should we pick next").text())
                .isEqualTo("There are no open challenges left to pick.");
    }

    @Test
    void scoreGivesTheTotalAndEveryCategory() {
        Answer answer = ask("How many points do we have?");

        assertThat(answer.text()).startsWith("The team has 600 of 2800 points (21%).")
                .contains("- WEB: 350 of 350", "- CRYPTO: 0 of 1000");
        assertThat(answer.sources()).containsExactly("getProgress");
        assertThat(ask("What is our crypto score?").text()).isEqualTo("CRYPTO: 0 of 1000 points solved.");
    }

    @Test
    void aSolveMarkedAfterTheEventCountsInItsScoreAndMilestones() {
        var open = hub.store.challenges(PAST_EVENT_ID).stream().filter(c -> c.status() != Status.SOLVED).findFirst()
                .orElseThrow();
        hub.store.update(open.id(), new ChallengeUpdate(Status.SOLVED, "Maya", 1, false));

        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "How many points do we have?").text())
                .startsWith("The team has 650 of 650 points (100%).");
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "Which milestones have we reached?").text())
                .contains("That is every milestone.");
    }

    @Test
    void timeLeftUsesTheClock() {
        assertThat(ask("How much time is left?").text()).isEqualTo("The event ends in 13 h 30 min.");
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "how much time is left").text()).isEqualTo("The event has ended.");
    }

    @Test
    void workingOnListsInProgressOrOnePlayer() {
        assertThat(ask("Who is working on what?").text())
                .startsWith("3 challenges are in progress:").contains("Baby RSA", "Hidden in Plain Sight", "Log Jam");
        assertThat(ask("What is Noor working on?").text())
                .startsWith("Noor is on:").contains("Padding Oracle", "Log Jam").doesNotContain("Packet Soup");
    }

    @Test
    void aChallengeNameGivesThatChallenge() {
        assertThat(ask("Who is working on Baby RSA?").text())
                .isEqualTo("Baby RSA (CRYPTO, 200 points) is in progress, with Sheldon, 2 h spent of an estimated 3 h.");
    }

    @Test
    void openSolvedAndFirstBlood() {
        assertThat(ask("Which challenges are open?").text())
                .startsWith("3 challenges are open:").containsSubsequence("Lattice Lunch", "Stack Smash", "Crackme 1");
        assertThat(ask("What have we solved?").text()).startsWith("4 challenges are solved:");
        assertThat(ask("Did we get a first blood?").text()).startsWith("First blood on:").contains("Sanity Check");
    }

    @Test
    void leaderboardRanksByXpAndCountsTheFirstBloodBonus() {
        Answer answer = ask("Who is leading?");

        // Jax solved 250 points; Maya has 50 points plus the 100 XP first blood bonus.
        assertThat(answer.text()).startsWith("Jax is leading with 250 XP.")
                .containsSubsequence("1. Jax: 250 XP, level 2, 1 solve", "2. Noor: 200 XP, level 2",
                        "3. Maya: 150 XP, level 1", "4. Sheldon: 100 XP, level 1");
        assertThat(answer.sources()).containsExactly("getGame");
    }

    @Test
    void badgesForOnePlayerOrEveryone() {
        assertThat(ask("Which badges does Maya have?").text())
                .isEqualTo("Maya has 1 badge:\n- First Blood: Solved a challenge before every other team");
        assertThat(ask("Which badges does Sheldon have?").text()).isEqualTo("Sheldon has no badges yet.");
        assertThat(ask("Who has badges?").text()).startsWith("Badges so far:")
                .contains("- Jax: Speedrunner", "- Maya: First Blood");
    }

    @Test
    void milestonesSayWhatIsReachedAndWhatIsNext() {
        assertThat(ask("Which milestones have we reached?").text())
                .isEqualTo("No team milestones reached yet.\nNext: 25% at 700 points.");
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "which milestones have we reached").text())
                .isEqualTo("The team reached 25%, 50% of the points.\nNext: 75% at 488 points.");
    }

    @Test
    void recentActivityListsTheNewestFiveFirst() {
        hub.store.update(9, new ChallengeUpdate(Status.IN_PROGRESS, "Jax", 3, false));

        Answer answer = ask("What happened recently?");

        assertThat(answer.text().lines()).containsExactly("- Jax got Heap of Trouble moving again",
                "- Jax solved Template Trouble (+250 points)", "- Noor solved Packet Soup (+200 points)",
                "- Sheldon solved Cookie Monster (+100 points)", "- First blood on Sanity Check by Maya");
        assertThat(answer.sources()).containsExactly("getActivity");
        assertThat(ask("What is the latest activity?").text()).isEqualTo(answer.text());
        assertThat(ask("What changed?").text()).isEqualTo(answer.text());
        assertThat(ask("What happened to Baby RSA?").text()).startsWith("Baby RSA (CRYPTO");
    }

    @Test
    void recentActivitySaysSoWhenThereIsNone() {
        assertThat(hub.ruleBased.ask(999, "What changed?").text()).isEqualTo("Nothing has happened yet.");
    }

    @Test
    void theHistoryOfAChallengeReadsOldestFirst() {
        hub.store.update(9, new ChallengeUpdate(Status.IN_PROGRESS, "Jax", 3, false));
        hub.store.update(9, new ChallengeUpdate(Status.STUCK, "Maya", 3, false));

        Answer answer = ask("What happened on Heap of Trouble?");

        assertThat(answer.text()).isEqualTo("""
                Heap of Trouble, oldest first (UTC):
                Sat 12:30 Jax got Heap of Trouble moving again
                Sat 12:30 Maya is stuck on Heap of Trouble""");
        assertThat(answer.sources()).containsExactly("getChallenges", "getChallengeActivity");
        assertThat(ask("History of Heap of Trouble")).isEqualTo(answer);
        assertThat(ask("Who worked on Heap of Trouble?").text())
                .isEqualTo("Players involved: Jax, Maya.\n" + answer.text());
        assertThat(ask("Who was stuck on Heap of Trouble before?").text())
                .isEqualTo("Stuck on it: Maya.\n" + answer.text());
    }

    @Test
    void aLongHistoryLeavesOutTheEarliestEntries() {
        for (int i = 0; i < 7; i++) {
            hub.store.update(9, new ChallengeUpdate(Status.IN_PROGRESS, "Jax", 3, false));
            hub.store.update(9, new ChallengeUpdate(Status.STUCK, "Jax", 3, false));
        }

        // Seven rounds of "moving again" and "stuck": 14 entries, of which 12 are shown.
        assertThat(ask("What happened with Heap of Trouble?").text().lines()).hasSize(14)
                .startsWith("Heap of Trouble, oldest first (UTC):", "2 earlier entries left out.")
                .endsWith("Sat 12:30 Jax is stuck on Heap of Trouble");
        assertThat(ask("What has Jax been doing?").text().lines()).hasSize(14)
                .startsWith("Jax, newest first (UTC):", "Sat 12:30 Jax is stuck on Heap of Trouble")
                .endsWith("3 older entries left out.");
    }

    @Test
    void anEmptyHistoryAndAnUnknownNameAreSaidPlainly() {
        assertThat(ask("What happened on Padding Oracle?").text()).isEqualTo("The log has nothing about Padding Oracle.");
        assertThat(ask("Who worked on Quantum Cat?").text()).startsWith("I do not know which challenge you mean.");
        assertThat(ask("Who worked on Quantum Cat?").sources()).isEmpty();
        assertThat(ask("What did Bob do today?").text()).startsWith("I do not know which player you mean.");
        assertThat(ask("What has been done?").text()).startsWith("4 challenges are solved:");
    }

    @Test
    void whatAPlayerDidNewestFirst() {
        Answer answer = ask("What did Maya do today?");

        assertThat(answer.text()).isEqualTo("""
                Maya today, newest first (UTC):
                Sat 02:20 First blood on Sanity Check by Maya
                Sat 02:20 Maya solved Sanity Check (+50 points)""");
        assertThat(answer.sources()).containsExactly("getActivityLog");
        assertThat(askAs("Maya", "What did I do today?")).isEqualTo(answer);
        assertThat(ask("What did I do today?").text()).isEqualTo(RuleBasedAssistant.SAY_WHO_YOU_ARE);
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "What did Maya do today?").text())
                .isEqualTo("Nothing is logged for Maya today.");
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "What has Maya been doing?").text()).contains("Login Bypass");
    }

    @Test
    void whatHappenedInAPeriod() {
        Answer answer = ask("What happened in the last 5 hours?");

        assertThat(answer.text()).isEqualTo("""
                In the last 5 hours, newest first (UTC):
                Sat 08:00 Jax solved Template Trouble (+250 points)""");
        assertThat(answer.sources()).containsExactly("getActivityLog");
        // The start of the window counts: Packet Soup was solved exactly 390 minutes ago.
        assertThat(ask("What happened in the past 390 minutes?").text()).contains("Packet Soup");
        assertThat(ask("What happened in the last hour?").text()).isEqualTo("Nothing is logged in the last hour.");
        assertThat(ask("What happened today?").text().lines()).hasSize(6);
        // Not one of the simple forms, so it stays the general feed.
        assertThat(ask("What happened in the last week?").text()).startsWith("- ");
    }

    @Test
    void whatTheAskerMissedSinceTheirOwnLatestEntry() {
        Answer answer = askAs("Noor", "What did I miss?");

        assertThat(answer.text()).isEqualTo("""
                Since your last entry on Sat 06:00, newest first (UTC):
                Sat 08:00 Jax solved Template Trouble (+250 points)""");
        assertThat(answer.sources()).containsExactly("getActivityLog");
        assertThat(askAs("Noor", "What changed while I was away?")).isEqualTo(answer);
        assertThat(askAs("Jax", "What did I miss?").text())
                .isEqualTo("Nothing is logged by others since your last entry on Sat 08:00 (UTC).");
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "What did I miss?", "Noor").text()).isEqualTo(
                "The hub cannot tell when you were last active, so this is about the last hour.\n"
                        + "Nothing is logged in the last hour.");
        assertThat(ask("What did I miss?").text()).isEqualTo(RuleBasedAssistant.SAY_WHO_YOU_ARE);
    }

    @Test
    void aNoteQuestionGivesTheNoteOfThatChallenge() {
        Answer answer = ask("What did we try on Padding Oracle?");

        assertThat(answer.text()).isEqualTo("Note on Padding Oracle:\nTried a padding oracle script, "
                + "but the server blocks us after 50 requests; see scripts/oracle.py.");
        assertThat(answer.sources()).containsExactly("getChallenges", "getNotes");
        assertThat(ask("What are the notes for Heap of Trouble?").text())
                .startsWith("Note on Heap of Trouble:").contains("no libc leak yet");
    }

    @Test
    void aChallengeWithoutANoteSaysSo() {
        Answer answer = ask("What are the notes for Stack Smash?");

        assertThat(answer.text()).isEqualTo("Stack Smash has no note.");
        assertThat(answer.sources()).containsExactly("getChallenges", "getNotes");
    }

    @Test
    void aNoteQuestionAboutAnUnknownChallengeAsksForTheName() {
        assertThat(ask("What are the notes for Quantum Cat?").text())
                .startsWith("I do not know which challenge you mean.");
    }

    @Test
    void challengesWithNotesAreListed() {
        Answer answer = ask("Which challenges have notes?");

        assertThat(answer.text()).isEqualTo("Challenges with a note:\n- Padding Oracle\n- Heap of Trouble");
        assertThat(answer.sources()).containsExactly("getChallenges", "getNotes");
        assertThat(ask("Which web challenges have notes?").text()).isEqualTo("No web challenges have a note.");
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "Which challenges have notes?").text())
                .isEqualTo("No challenges have a note.");
    }

    @Test
    void summaryGivesTotalsBestCategoryAndTopSolver() {
        Answer live = ask("How did the event go?");

        assertThat(live.text()).isEqualTo("""
                The team has 600 of 2800 points and solved 4 of 12 challenges.
                Best category: WEB with 350 points.
                Top solver: Jax with 250 points.""");
        assertThat(live.sources()).containsExactly("getChallenges", "getProgress");
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "Give me a summary").text()).isEqualTo("""
                The team has 350 of 650 points and solved 3 of 4 challenges.
                Best category: WEB with 200 points.
                Top solver: Maya with 200 points.""");
    }

    @Test
    void anUnknownQuestionGetsHelpAndNoSources() {
        Answer answer = ask("What is the weather like?");

        assertThat(answer.text()).startsWith("I can answer a few kinds of questions");
        assertThat(answer.sources()).isEmpty();
    }

    @Test
    void answersFollowTheBoard() {
        // Jax hands Heap of Trouble back, so he is no longer overloaded.
        hub.store.update(9, new ChallengeUpdate(Status.OPEN, null, 3, false));

        assertThat(ask("Is anyone overloaded?").text()).isEqualTo("Nobody is overloaded.");
    }

    @Test
    void attentionListsTheItems() {
        Answer answer = ask("What needs attention?");

        assertThat(answer.text().lines()).allMatch(line -> line.startsWith("- "))
                .contains("- Jax is 2.5 h over capacity.",
                        "- Lattice Lunch is open: 450 points for an estimated 6 h.");
        assertThat(answer.sources()).containsExactly("getAttention");
        assertThat(ask("What should we look at?").text()).isEqualTo(answer.text());
        assertThat(ask("Any problems?").text()).isEqualTo(answer.text());
    }

    @Test
    void attentionSaysSoWhenThereIsNothing() {
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "What needs attention?").text())
                .isEqualTo("Nothing needs attention right now.");
    }

    @Test
    void thePlanListsSuggestionsAndThenTheLeftOvers() {
        Answer answer = ask("What is the plan?");

        assertThat(answer.text()).isEqualTo("""
                Lattice Lunch -> Sheldon: Sheldon has the most time free (6 h).
                Crackme 1 -> Maya: Maya has the most time free (5.5 h).
                Stack Smash: Needs 5 h; nobody has that much free.""");
        assertThat(answer.sources()).containsExactly("getPlan");
        assertThat(ask("Who should do what?").text()).isEqualTo(answer.text());
        assertThat(ask("Suggest a plan").text()).isEqualTo(answer.text());
    }

    @Test
    void anEmptyPlanSaysSo() {
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "What is the plan?").text())
                .isEqualTo("There are no open challenges to plan.");
    }

    @Test
    void whoShouldTakeAnOpenChallenge() {
        Answer answer = ask("Who should take Lattice Lunch?");

        assertThat(answer.text()).isEqualTo("Lattice Lunch -> Sheldon: Sheldon has the most time free (6 h).");
        assertThat(answer.sources()).containsExactly("getChallenges", "getPlan");
        assertThat(ask("Who should pick up Crackme 1?").text())
                .isEqualTo("Crackme 1 -> Maya: Maya has the most time free (5.5 h).");
        assertThat(ask("Who should take Stack Smash?").text())
                .isEqualTo("Stack Smash: Needs 5 h; nobody has that much free.");
    }

    @Test
    void whoShouldTakeAChallengeThatIsNotFree() {
        Answer taken = ask("Who should take Baby RSA?");

        assertThat(taken.text()).isEqualTo("Baby RSA is already with Sheldon.");
        assertThat(taken.sources()).containsExactly("getChallenges");
        assertThat(ask("Who should take Sanity Check?").text()).isEqualTo("Sanity Check is solved.");
        assertThat(ask("Who should take Quantum Cat?").text())
                .startsWith("I do not know which challenge you mean.");
    }

    @Test
    void whatAPlayerShouldDoNext() {
        Answer answer = ask("What should Maya do next?");

        assertThat(answer.text()).isEqualTo("Crackme 1 -> Maya: Maya has the most time free (5.5 h).");
        assertThat(answer.sources()).containsExactly("getCapacity", "getPlan");
        assertThat(ask("What should I give Noor?").text()).isEqualTo("The plan has nothing for Noor right now.");
        assertThat(ask("What should Jax do next?").text())
                .isEqualTo("The plan has nothing for Jax: no free hours left.");
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "What should Maya do next?").text())
                .isEqualTo("The plan has nothing for Maya: there are no open challenges to plan.");
    }

    @Test
    void onePlayersPlateIsTheirUnsolvedWork() {
        Answer answer = ask("What is on Jax's plate?");

        assertThat(answer.text()).isEqualTo("Jax is on:\n- Heap of Trouble (PWN, 400 points, stuck), Jax, 3 h spent");
        assertThat(answer.sources()).containsExactly("getChallenges");
        assertThat(ask("What is Jax working on?").text()).isEqualTo(answer.text());
        assertThat(ask("Who is working on what?").text()).startsWith("3 challenges are in progress:");
    }

    @Test
    void onePlayersHoursLeft() {
        Answer answer = ask("How many hours does Noor have left?");

        assertThat(answer.text()).isEqualTo("Noor has 4.5 h left and 1 h of work still planned, so 3.5 h free.");
        assertThat(answer.sources()).containsExactly("getCapacity");
        assertThat(ask("How much time does Jax have left?").text())
                .isEqualTo("Jax has 0.5 h left and 3 h of work still planned, so 2.5 h too little.");
        assertThat(ask("How much time is left?").text()).isEqualTo("The event ends in 13 h 30 min.");
        assertThat(ask("Who has time left?").text()).startsWith("3 players still have capacity:");
    }

    @Test
    void isOnePlayerOverloaded() {
        Answer answer = ask("Is Noor overloaded?");

        assertThat(answer.text()).isEqualTo("No, Noor is not overloaded: 1 h of planned work and 4.5 h left.");
        assertThat(answer.sources()).containsExactly("getCapacity");
        String jax = "Jax is overloaded: 3 h of planned work but only 0.5 h left.";
        assertThat(ask("Is Jax overloaded?").text()).isEqualTo(jax);
        assertThat(ask("Is anyone overloaded?").text()).isEqualTo(jax);
    }

    @Test
    void whatOnePlayerSolved() {
        Answer answer = ask("What did Sheldon solve?");

        assertThat(answer.text()).isEqualTo("Sheldon solved 1 challenge for 100 points:\n- Cookie Monster (WEB, 100 points)");
        assertThat(answer.sources()).containsExactly("getChallenges");
        assertThat(ask("How many points did Maya score?").text())
                .startsWith("Maya solved 1 challenge for 50 points:").contains("Sanity Check");
        assertThat(ask("How many points do we have?").text()).startsWith("The team has 600 of 2800 points");
        assertThat(ask("What have we solved?").text()).startsWith("4 challenges are solved:");
    }

    @Test
    void anUnknownPlayerIsNotGuessed() {
        for (String question : new String[] { "What is Bob working on?", "What is on Bob's plate?",
                "How many hours does Bob have left?", "Is Bob overloaded?", "What did Bob solve?",
                "How many points did Bob score?" }) {
            Answer answer = ask(question);

            assertThat(answer.text()).as(question).startsWith("I do not know which player you mean.");
            assertThat(answer.sources()).as(question).isEmpty();
        }
    }

    @Test
    void anUnknownChallengeIsNotAnsweredWithAList() {
        assertThat(ask("Who solved Warmup?").text()).startsWith("I do not know which challenge you mean.");
        assertThat(ask("Who is working on Quantum Cat?").text())
                .startsWith("I do not know which challenge you mean.");
        assertThat(ask("Who is working on Padding Oracle?").text()).startsWith("Padding Oracle (CRYPTO");
        assertThat(ask("Who is working on the web challenges?").text()).isEqualTo("No web challenges are in progress.");
    }

    @Test
    void estimatesAreComparedWithTheHoursSpent() {
        Answer answer = ask("Which challenges took longer than estimated?");

        assertThat(answer.text()).isEqualTo("""
                Solved challenges that took longer than estimated: 0 of 4 (6 h spent in total, 6.5 h estimated).
                Not solved and already over estimate:
                - Padding Oracle: 5 h spent, 4 h estimated""");
        assertThat(answer.sources()).containsExactly("getChallenges");
        assertThat(ask("How good were our estimates?").text()).isEqualTo(answer.text());
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "How good were our estimates?").text())
                .startsWith("Solved challenges that took longer than estimated: 1 of 3")
                .contains("- Login Bypass: 3 h spent, 2 h estimated", "- Tiny Overflow: 6 h spent, 4 h estimated");
        assertThat(ask("Which challenges are stuck?").text()).startsWith("2 challenges are stuck:");
    }

    private Answer askAs(String asker, String question) {
        return hub.ruleBased.ask(LIVE_EVENT_ID, question, asker);
    }

    @Test
    void aPersonalQuestionIsAnsweredForTheAsker() {
        Answer next = askAs("Maya", "What should I do next?");
        assertThat(next.text()).isEqualTo("Maya, the plan has Crackme 1 for you: Maya has the most time free (5.5 h).");
        assertThat(next.sources()).containsExactly("getCapacity", "getPlan");
        assertThat(askAs("Maya", "What should I pick up?").text()).isEqualTo(next.text());

        Answer plate = askAs("Jax", "What's on my plate?");
        assertThat(plate.text()).isEqualTo(ask("What is on Jax's plate?").text());
        assertThat(plate.sources()).containsExactly("getChallenges");
        assertThat(askAs("Jax", "What am I working on?").text()).isEqualTo(plate.text());

        Answer hours = askAs("Noor", "How many hours do I have left?");
        assertThat(hours.text()).isEqualTo(ask("How many hours does Noor have left?").text());
        assertThat(hours.sources()).containsExactly("getCapacity");
        assertThat(askAs("Noor", "How much time do I have left?").text()).isEqualTo(hours.text());

        assertThat(askAs("Jax", "Am I overloaded?").text()).isEqualTo(ask("Is Jax overloaded?").text());

        Answer solved = askAs("Sheldon", "What did I solve?");
        assertThat(solved.text()).isEqualTo(ask("What did Sheldon solve?").text());
        assertThat(solved.sources()).containsExactly("getChallenges");
        assertThat(askAs("Sheldon", "What have I solved so far?").text()).isEqualTo(solved.text());
        assertThat(askAs("Sheldon", "How many points did I score?").text()).isEqualTo(solved.text());
    }

    @Test
    void anAskerWithNothingPlannedIsToldWhy() {
        assertThat(askAs("Jax", "What should I do next?").text())
                .isEqualTo("Jax, the plan has nothing for you: no free hours left.");
        assertThat(askAs("Noor", "What should I do next?").text())
                .isEqualTo("Noor, the plan has nothing for you right now.");
        assertThat(hub.ruleBased.ask(PAST_EVENT_ID, "What should I do next?", "Maya").text())
                .isEqualTo("Maya, the plan has nothing for you: there are no open challenges to plan.");
    }

    @Test
    void anAskerDoesNotChangeTeamQuestions() {
        for (String question : new String[] { "Who still has capacity?", "Is anyone overloaded?",
                "How much time is left?", "What should we pick next?" }) {
            assertThat(askAs("Maya", question)).as(question).isEqualTo(ask(question));
        }
    }

    @Test
    void withoutAnAskerPersonalQuestionsKeepTheirTeamAnswer() {
        assertThat(ask("What should I do next?")).isEqualTo(ask("What should we pick next?"));
        assertThat(ask("What should I pick up?").text()).startsWith("Pick Lattice Lunch next");
        assertThat(ask("What am I working on?").text()).startsWith("3 challenges are in progress:");
        assertThat(ask("Am I overloaded?")).isEqualTo(ask("Is anyone overloaded?"));
        assertThat(ask("How much time do I have left?")).isEqualTo(ask("How much time is left?"));
        assertThat(ask("What have I solved?")).isEqualTo(ask("What have we solved?"));
        assertThat(ask("How many points did I score?")).isEqualTo(ask("How many points do we have?"));
    }

    @Test
    void withoutAnAskerAQuestionOnlyTheyCouldAnswerAsksWhoTheyAre() {
        for (String question : new String[] { "What is on my plate?", "How many hours do I have left?",
                "What did I solve?", "What should I work on?" }) {
            Answer answer = ask(question);

            assertThat(answer.text()).as(question).isEqualTo("Set \"I am\" at the top of the page, then ask again.");
            assertThat(answer.sources()).as(question).isEmpty();
        }
    }

    private void startTimer(String challenge, String player, int minutesAgo) {
        long id = hub.store.challenges(LIVE_EVENT_ID).stream().filter(c -> c.name().equals(challenge))
                .findFirst().orElseThrow().id();
        hub.store.startTimer(id, player, TestHub.NOW.minus(Duration.ofMinutes(minutesAgo)));
    }

    @Test
    void runningTimersSayWhoWorksOnWhatLongestFirst() {
        startTimer("Baby RSA", null, 5);
        startTimer("Hidden in Plain Sight", "Maya", 42);

        Answer team = ask("Who is working on what right now?");
        assertThat(team.text()).isEqualTo("Maya: Hidden in Plain Sight, for 42 min\nSomebody: Baby RSA, for 5 min");
        assertThat(team.sources()).containsExactly("getTimers");
        assertThat(ask("Who is working on what?")).isEqualTo(team);
        assertThat(ask("What is everybody doing?")).isEqualTo(team);

        Answer maya = ask("What is Maya working on now?");
        assertThat(maya.text()).isEqualTo("Maya: Hidden in Plain Sight, for 42 min");
        assertThat(maya.sources()).containsExactly("getTimers");
        assertThat(askAs("Maya", "What am I working on?")).isEqualTo(maya);

        assertThat(ask("Is anyone working on Baby RSA?").text()).isEqualTo("Somebody: Baby RSA, for 5 min");
    }

    @Test
    void withoutAMatchingTimerTheBoardAnswers() {
        startTimer("Hidden in Plain Sight", "Maya", 42);

        Answer noor = ask("What is Noor working on now?");
        assertThat(noor.text()).startsWith("No timer is running for Noor. Noor is on:").contains("Log Jam");
        assertThat(noor.sources()).containsExactly("getTimers", "getChallenges");
        assertThat(ask("What is Noor working on?").text()).startsWith("Noor is on:");
        assertThat(ask("Is anyone working on Baby RSA?").text()).startsWith("Baby RSA (CRYPTO");

        Answer past = hub.ruleBased.ask(PAST_EVENT_ID, "What is everybody doing?");
        assertThat(past.text())
                .isEqualTo("No timer is running. Nobody is assigned to a challenge in progress.");
        assertThat(past.sources()).containsExactly("getTimers", "getChallenges");
    }

    @Test
    void hoursAreShortButExact() {
        assertThat(RuleBasedAssistant.hours(6)).isEqualTo("6 h");
        assertThat(RuleBasedAssistant.hours(2.5)).isEqualTo("2.5 h");
        assertThat(RuleBasedAssistant.hours(0.1 + 0.2)).isEqualTo("0.3 h");
    }

    @Test
    void inProgressIsNotAQuestionAboutTheScore() {
        assertThat(ask("Which challenges are in progress?").text()).startsWith("3 challenges are in progress:");
        assertThat(ask("What is our progress?").text()).startsWith("The team has 600 of 2800 points");
    }

    @Test
    void theOppositeOfAStatusIsNotThatStatus() {
        for (String question : new String[] { "Which challenges are not solved?", "What is unsolved?",
                "What haven't we solved yet?", "What is not finished?", "What has nobody solved?" }) {
            assertThat(ask(question).text()).as(question).startsWith("8 challenges are unsolved:")
                    .doesNotContain("Cookie Monster");
        }
        assertThat(ask("Which web challenges are not solved?").text()).isEqualTo("No web challenges are unsolved.");
        assertThat(ask("Which challenges are not stuck?").text()).startsWith("10 challenges are not stuck:");
        assertThat(ask("Which challenges aren't open?").text()).startsWith("9 challenges are not open:");
        assertThat(ask("Which challenges are not in progress?").text())
                .startsWith("9 challenges are not in progress:");
        assertThat(ask("Which challenges are unassigned?").text()).startsWith("3 challenges are open:");
        assertThat(ask("What is nobody working on?").text()).startsWith("3 challenges are open:");
        assertThat(ask("Which challenges have no notes?").text()).startsWith("Challenges without a note:")
                .doesNotContain("Padding Oracle").contains("Baby RSA");
    }

    @Test
    void aQuestionAboutOneChallengeIsNotAnsweredForTheEvent() {
        String babyRsa = ask("What is the status of Baby RSA?").text();
        for (String question : new String[] { "How long did Baby RSA take?", "How many points is Baby RSA worth?",
                "What is the progress on Baby RSA?", "What is the latest activity on Baby RSA?" }) {
            Answer answer = ask(question);

            assertThat(answer.text()).as(question).isEqualTo(babyRsa);
            assertThat(answer.sources()).as(question).containsExactly("getChallenges");
        }
        assertThat(ask("What changed on Template Trouble?").text()).startsWith("Template Trouble, oldest first");
        assertThat(ask("Give me the full history of Template Trouble").text())
                .startsWith("Template Trouble, oldest first");
    }

    @Test
    void aQuestionAboutOnePlayerIsNotAnsweredForTheTeam() {
        assertThat(ask("What is Jax stuck on?").text()).startsWith("Jax is stuck on 1 challenge:\n- Heap of Trouble");
        assertThat(ask("Is Maya stuck?").text()).isEqualTo("Maya is not stuck on a challenge.");
        assertThat(ask("Has Maya solved anything?").text()).startsWith("Maya solved 1 challenge for 50 points:");
        assertThat(ask("Which challenges did Maya solve?").text()).startsWith("Maya solved 1 challenge");
        String noor = ask("How many hours does Noor have left?").text();
        assertThat(ask("Is Noor free?").text()).isEqualTo(noor);
        assertThat(ask("Does Noor have time left?").text()).isEqualTo(noor);
        assertThat(ask("Does anyone have time left?").text()).startsWith("3 players still have capacity:");

        assertThat(askAs("Noor", "Am I free?").text()).isEqualTo(noor);
        assertThat(askAs("Jax", "Am I stuck?")).isEqualTo(ask("Is Jax stuck?"));
        assertThat(askAs("Maya", "Which badges do I have?")).isEqualTo(ask("Which badges does Maya have?"));
        assertThat(askAs("Maya", "What is my plan?")).isEqualTo(askAs("Maya", "What should I do next?"));
        assertThat(askAs("Maya", "What should I do right now?")).isEqualTo(askAs("Maya", "What should I do next?"));
        assertThat(askAs("Jax", "What am I on?")).isEqualTo(askAs("Jax", "What am I working on?"));
    }

    @Test
    void beenAndACategoryAreNotPlayers() {
        assertThat(ask("What has been solved?").text()).startsWith("4 challenges are solved:");
        assertThat(ask("How many points does crypto have?").text()).isEqualTo("CRYPTO: 0 of 1000 points solved.");
    }

    @Test
    void whenItStartsIsNotOnlyWhenItEnds() {
        assertThat(ask("When does it start?").text())
                .isEqualTo("The event started 10 h 30 min ago and ends in 13 h 30 min.");
    }

    @Test
    void anEmptyPlanBeforeTheStartDoesNotClaimThatNothingIsOpen() {
        long event = hub.store.addEvent(new EventDetails("Soon CTF", TestHub.NOW.plus(Duration.ofHours(1)),
                TestHub.NOW.plus(Duration.ofHours(9)))).id();
        assertThat(hub.ruleBased.ask(event, "Which milestones have we reached?").text())
                .isEqualTo("There are no milestones yet: the event has no challenges.");
        assertThat(hub.ruleBased.ask(event, "What is our score?").text()).isEqualTo("The team has 0 of 0 points (0%).");
        hub.store.add(event, new ChallengeDetails("Early Bird", Category.WEB, 100, 1));

        Answer plan = hub.ruleBased.ask(event, "What is the plan?");
        assertThat(plan.text()).isEqualTo("The plan is empty: the event is not running.");
        assertThat(plan.sources()).containsExactly("getPlan", "getChallenges");
        assertThat(hub.ruleBased.ask(event, "What should I do?", "Maya").text())
                .isEqualTo("Maya, the plan has nothing for you: the event is not running.");
    }

    @Test
    void moreHoursLoggedThanAvailableIsNotANegativeNumberOfHoursLeft() {
        hub.store.setAvailableHours("Jax", 1);

        assertThat(ask("Is Jax overloaded?").text()).startsWith("Jax is overloaded: already ")
                .contains(" over the available hours").doesNotContain("-");
        assertThat(ask("How many hours does Jax have left?").text()).startsWith("Jax is already ")
                .doesNotContain("-");
    }
}
