package nl.sheldongopi.ctfhub.assistant;

import static nl.sheldongopi.ctfhub.challenge.Challenge.Status.*;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.function.Supplier;
import java.util.function.ToIntFunction;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.assistant.HubReadApi.RunningTimer;
import nl.sheldongopi.ctfhub.assistant.HubReadApi.Session;
import nl.sheldongopi.ctfhub.attention.AttentionItem;
import nl.sheldongopi.ctfhub.capacity.Capacity;
import nl.sheldongopi.ctfhub.capacity.Capacity.Line;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import nl.sheldongopi.ctfhub.game.Game;
import nl.sheldongopi.ctfhub.game.Game.BadgeInfo;
import nl.sheldongopi.ctfhub.game.Game.Milestone;
import nl.sheldongopi.ctfhub.game.Game.PlayerScore;
import nl.sheldongopi.ctfhub.plan.Plan;
import nl.sheldongopi.ctfhub.progress.Progress;

/**
 * The free, default assistant. It looks for keywords to recognise a small set of question
 * types and builds the answer from the read-only functions. The same question on the same
 * data always gives the same answer, which makes it testable.
 */
@Component
public class RuleBasedAssistant implements Assistant {

    public static final String NAME = "rule-based";

    static final String HELP = """
            I can answer a few kinds of questions about this event, for example:
            - Who still has capacity?
            - Is anyone overloaded?
            - Which crypto challenges are stuck?
            - Which challenges are open?
            - What should we pick next?
            - What needs attention?
            - What is the plan?
            - Who should take Lattice Lunch?
            - How many hours does Noor have left?
            - What did Maya solve?
            - How good were our estimates?
            - What should Maya do next?
            - Who is working on what?
            - What is everybody doing right now?
            - How many points do we have?
            - Who is leading?
            - Which badges does Maya have?
            - Which milestones have we reached?
            - How much time is left?
            - Are we on track?
            - What happened recently?
            - What happened on Padding Oracle?
            - What did Maya do today?
            - What happened in the last 2 hours?
            - What did I miss?
            - What did we try on Padding Oracle?
            - Which challenges have notes?
            - How did the event go?""";

    // The questions about one player. They must match the whole question, so a longer or differently
    // worded one keeps going to the rules below. The group is the name that was asked about.
    private static final Pattern WORK = whole("what (?:is|s) (.+?) (?:working on|doing|busy with)");
    private static final Pattern PLATE = whole("what (?:is|s) on (.+?) s plate");
    private static final Pattern TIME = whole("(?:how (?:many hours|much time) (?:does|has) (.+?)(?: have)? (?:left|free)"
            + "|does (.+?) have (?:any |enough )?(?:time|hours|capacity)(?: left| free)?|is (.+?) free)");
    private static final Pattern OVERLOAD = whole("is (.+?) (?:overloaded|overbooked|over capacity)");
    private static final Pattern SOLVES = whole("(?:(?:what|(?:which|how many) challenges) )?(?:did|has) (.+?) solved?"
            + "(?: anything| something| any challenges?)?");
    private static final Pattern STUCK_ON = whole("(?:what (?:is|s) (.+?) stuck on"
            + "|is (.+?) stuck(?: on (?:anything|something))?)");
    private static final Pattern POINTS = whole("how many points (?:did|does|has) (.+?) (?:scored?|solved?|have)");
    // The same questions asked by a player about themselves. They only get an own answer when the
    // asker is known; the next pattern is the personal form of "What should Jax do next?".
    private static final Pattern MY_NEXT = whole("(?:what (?:should|can) i (?:do|pick up|pick|take|work on|solve)(?: next)?"
            + "|what (?:is|s) (?:my plan|the plan for me|next for me))");
    private static final Pattern MY_WORK = whole("what (?:am i (?:working on|doing|busy with|on)|(?:is|s) on my plate)");
    private static final Pattern MY_TIME = whole("(?:how (?:many hours|much time) do i (?:have )?(?:left|free)"
            + "|do i have (?:any |enough )?(?:time|hours|capacity)(?: left| free)?|am i free)");
    private static final Pattern MY_OVERLOAD = whole("am i (?:overloaded|overbooked|over capacity)");
    private static final Pattern MY_SOLVES = whole(
            "(?:(?:what|(?:which|how many) challenges) (?:did|have) i solved?"
                    + "|how many points (?:did|do|have) i (?:scored?|solved?|have))");
    private static final Pattern MY_STUCK = whole("(?:what am i stuck on|am i stuck(?: on (?:anything|something))?)");
    private static final List<Pattern> PLAYER_QUESTIONS = List.of(WORK, PLATE, TIME, OVERLOAD, SOLVES, POINTS, STUCK_ON);
    /** Each personal question with the question about a named player that answers it. */
    private static final Map<Pattern, Pattern> LIKE = Map.of(MY_WORK, PLATE, MY_TIME, TIME, MY_OVERLOAD, OVERLOAD,
            MY_SOLVES, SOLVES, MY_STUCK, STUCK_ON);
    // Questions that running timers can answer, again matched as a whole question.
    private static final Pattern WHO_ON_WHAT = whole("who (?:is|s) working on what");
    private static final Pattern EVERYBODY = whole("what (?:is|s) (?:everybody|everyone) (?:doing|working on|busy with)");
    private static final Pattern MY_CURRENT = whole("what am i (?:working on|doing|busy with|on)");
    private static final Pattern ON_CHALLENGE = whole(
            "(?:who (?:is|s)|is (?:anyone|anybody|someone|somebody)) (?:working )?on (.+?)");
    // Questions about the past, answered from the activity log. Whole questions only, so they
    // take nothing away from the keyword rules.
    private static final Pattern HISTORY = whole("(?:what (?:has )?(?:happened|changed) (?:on|with)"
            + "|(?:what (?:is|s) |(?:show|give) (?:me )?)?(?:the |all )?(?:full |whole )?history of"
            + "|who (?:has )?worked on|who (?:was|got|has been) stuck on) (.+?)(?: before)?");
    private static final Pattern DID = whole("what (?:did (.+?) do|(?:has|have) (.+?) (?:done|been doing))");
    private static final Pattern IN_PERIOD = Pattern.compile("what (?:has )?(?:happened|changed)"
            + "(?: (?:(?:in |during )?(?:the )?(?:last|past) (?:(\\d{1,4}) )?(hour|minute)s?)| today)(?: so far)?");
    private static final Pattern AWAY = whole(
            "(?:what (?:changed|has changed|happened) while i was (?:away|gone)|what (?:did i miss|have i missed))");
    /** An answer from the log stays readable in the chat panel. */
    private static final int LOG_LINES = 12;
    /** The chat panel is small, so a longer list is cut unless the question asks for everything. */
    private static final int MAX_ITEMS = 10;
    private static final Pattern SHOW_ALL = Pattern.compile(" (?:show all|list all|all of them|in full) $");
    /** The order for a list that had none and no longer fits: the most points are worth seeing first. */
    private static final Comparator<Challenge> MOST_POINTS = Comparator.comparingInt(Challenge::points).reversed()
            .thenComparing(Challenge::name);
    private static final DateTimeFormatter LOG_TIME = DateTimeFormatter.ofPattern("EEE HH:mm", Locale.ENGLISH);
    static final String SAY_WHO_YOU_ARE = "Set \"I am\" at the top of the page, then ask again.";

    // Questions about the solves of one day, matched as a whole question after the day word is taken out.
    private static final Pattern TEAM_SOLVES = whole("(?:(?:what|(?:which|how many)"
            + "(?: (?:web|crypto|pwn|binary exploitation|rev|reversing|forensics|misc))? challenges)"
            + " (?:(?:is|are|was|were|got|has been|have been) (?:solved|finished|completed)"
            + "|(?:did|have|has) (?:we|the team) (?:solved?|finish(?:ed)?|completed?))"
            + "|(?:did|have|has) (?:we|the team) solved? (?:anything|something|any challenges?))");

    // Whether the pace is enough. Whole questions only, so "who is on track to ..." or "track down ..."
    // is not taken for one.
    private static final Pattern ON_TRACK = whole("(?:(?:are|is) (?:we|the team) (?:still )?on (?:track|course|schedule)"
            + "(?: to (?:finish|solve)(?: everything| it all| all(?: the)?(?: challenges)?)?(?: in time| before the end)?)?"
            + "|(?:will|can) (?:we|the team) (?:finish|solve|complete) (?:everything|it all|all(?: the)? challenges|all of them)"
            + "(?: in time| before the end)?"
            + "|(?:will|can) (?:we|the team) finish (?:in time|before the end)"
            + "|how (?:are|is) (?:we|the team) doing (?:against the clock|on time|for time)"
            + "|(?:what|where) (?:will|do) (?:we|the team) (?:end(?: up)?|finish)(?: (?:on|with))?)");

    /** Words that stand where a name can stand but mean no particular player. */
    private static final Set<String> NO_PLAYER = Set.of("anyone", "anybody", "someone", "somebody", "everyone",
            "everybody", "nobody", "who", "we", "you", "i", "it", "he", "she", "they", "team", "been", "that", "this");
    // "Who solved <name>?" with a name that no challenge has; words like "the" or "most" are not a name.
    private static final Pattern ABOUT_CHALLENGE = whole("who (?:solved|is working on) (.+?)");
    private static final Pattern NO_CHALLENGE = Pattern.compile(
            "\\b(what|which|that|this|it|them|the|a|an|our|any|anything|something|all|most|more|challenges?)\\b");

    /** Words a question may open with; a challenge can be called "Who" or "What Happened". */
    private static final Set<String> QUESTION_WORDS = Set.of("who", "what", "which", "how", "when", "is", "are",
            "did", "does", "do", "has", "have", "can", "should", "will", "show", "list");
    /** One-word names that are more likely an ordinary word of the question than the challenge. */
    private static final Set<String> COMMON_WORDS = Set.of("who", "what", "which", "how", "note", "notes", "attention",
            "problem", "badge", "badges", "achievement", "milestone", "milestones", "leader", "leading", "leaderboard",
            "ranking", "rank", "winning", "xp", "level", "mvp", "overload", "overloaded", "capacity", "room", "free",
            "time", "timer", "hours", "deadline", "end", "ends", "event", "score", "progress", "points", "total",
            "activity", "happened", "changed", "recent", "plan", "next", "pick", "recommend", "suggest", "estimate",
            "estimates", "stuck", "blocked", "blood", "working", "doing", "assigned", "unassigned", "busy", "open",
            "nobody", "untouched", "solved", "unsolved", "finished", "completed", "done", "summary", "recap", "web",
            "crypto", "pwn", "binary", "exploitation", "rev", "reversing", "forensics", "misc", "team", "challenge",
            "challenges", "all", "every", "everything", "full");

    private final HubReadApi api;
    private final Clock clock;

    public RuleBasedAssistant(HubReadApi api, Clock clock) {
        this.api = api;
        this.clock = clock;
    }

    @Override
    public Answer ask(long eventId, String question, String asker, ZoneId zone) {
        ZoneId local = zone == null ? clock.getZone() : zone;
        Session data = api.forEvent(eventId);
        // Lower case with only letters, digits and single spaces, padded so " next " matches whole words.
        String words = " " + question.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", " ").trim() + " ";
        Optional<Challenge> about = clearlyNamed(eventId, words);
        // Not in a name: "All Your Base" does not ask for everything.
        Listing all = new Listing(has(without(about, words), " all ", " every ", " everything ", " full "));
        // A closing "show all" is cut off, so questions that must match as a whole still do.
        String q = SHOW_ALL.matcher(words).replaceFirst(" ");
        // Timers first: they say what happens now, where the rules below only know who is assigned.
        return fromLog(eventId, q, asker, local, data)
                // Before the rules below, which know no days and would list every solve.
                .or(() -> solvesOfDay(eventId, without(about, q), asker, local, all, data))
                .or(() -> fromTimers(eventId, q, asker, all, data))
                .or(() -> asker == null ? Optional.empty() : aboutAsker(eventId, q, asker, all, data))
                // Before the rules below, where "how are we doing" is the score and " end " the time left.
                .or(() -> ON_TRACK.matcher(q.trim()).matches() ? Optional.of(onTrack(data)) : Optional.empty())
                .or(() -> answer(eventId, q, about, all, data))
                .map(text -> new Answer(text, data.used(), NAME, all.cut))
                // An unknown question is not based on any data, so it lists no sources. A personal
                // question that no rule can answer for the whole team needs to know who asks.
                .orElseGet(() -> new Answer(isPersonal(q) ? SAY_WHO_YOU_ARE : HELP, List.of(), NAME));
    }

    private static boolean isPersonal(String q) {
        return Stream.concat(Stream.of(MY_NEXT), LIKE.keySet().stream()).anyMatch(p -> p.matcher(q.trim()).matches());
    }

    /** An answer about the past from the activity log, or nothing when the question is not about that. */
    private Optional<String> fromLog(long eventId, String q, String asker, ZoneId zone, Session data) {
        String asked = q.trim();
        if (AWAY.matcher(asked).matches()) {
            return Optional.of(asker == null ? SAY_WHO_YOU_ARE : missed(asker, zone, data.getActivityLog()));
        }
        Matcher period = IN_PERIOD.matcher(asked);
        if (period.matches()) {
            if (period.group(2) == null) {
                return Optional.of(newest(today(data.getActivityLog(), zone), zone, "Today",
                        "Nothing is logged today."));
            }
            long amount = period.group(1) == null ? 1 : Long.parseLong(period.group(1));
            String unit = period.group(2);
            Duration length = unit.equals("hour") ? Duration.ofHours(amount) : Duration.ofMinutes(amount);
            String words = "the last " + (amount == 1 ? unit : amount + " " + unit + "s");
            return Optional.of(newest(within(length, data.getActivityLog()), zone, "In " + words,
                    "Nothing is logged in " + words + "."));
        }
        Matcher history = HISTORY.matcher(asked);
        if (history.matches()) {
            return history(eventId, q, history, zone, data);
        }
        Matcher did = DID.matcher(asked);
        if (did.matches()) {
            return didWhat(eventId, q, did.group(1) != null ? did.group(1) : did.group(2), asker, zone, data);
        }
        return Optional.empty();
    }

    /** The story of one challenge, oldest first. */
    private Optional<String> history(long eventId, String q, Matcher question, ZoneId zone, Session data) {
        String asked = question.group(1);
        // A name can end in a closing word itself: "Not Today" is not "Not" with a question about today.
        String whole = q.trim().substring(question.start(1));
        // Looked up outside the answer's session, so an unknown name lists no sources.
        List<Challenge> challenges = api.forEvent(eventId).getChallenges();
        Optional<Challenge> named = challenges.stream().filter(c -> normalise(c.name()).equals(whole)).findFirst();
        Optional<Challenge> found = named
                .or(() -> challenges.stream().filter(c -> normalise(c.name()).equals(asked)).findFirst());
        if (found.isEmpty()) {
            // Words such as "the web challenges" or a player's name are left to the other rules.
            return NO_CHALLENGE.matcher(asked).find() || NO_PLAYER.contains(asked) || categoryIn(q).isPresent()
                    || playerNamed(eventId, asked).isPresent() ? Optional.empty()
                            : Optional.of("I do not know which challenge you mean. Use its full name, "
                                    + "or ask what happened recently.");
        }
        data.getChallenges();
        String name = found.get().name();
        List<Activity> log = data.getChallengeActivity(found.get().id()).reversed();
        boolean today = named.isEmpty() && q.endsWith(" today ");
        if (today) {
            log = today(log, zone);
        }
        if (log.isEmpty()) {
            return Optional.of("The log has nothing about " + name + (today ? " today." : "."));
        }
        int left = Math.max(0, log.size() - LOG_LINES);
        String text = "%s, oldest first (%s):\n".formatted(name, zoneName(zone))
                + (left == 0 ? "" : "%d earlier %s left out.\n".formatted(left, left == 1 ? "entry" : "entries"))
                + logLines(log.subList(left, log.size()), zone);
        if (!q.startsWith(" who ")) {
            return Optional.of(text);
        }
        // Only the words before the name, which can be "Stuck on You".
        boolean stuck = q.trim().substring(0, question.start(1)).endsWith(" stuck on ");
        String players = log.stream().filter(a -> !stuck || a.kind() == Activity.Kind.STUCK)
                .map(Activity::player).filter(Objects::nonNull).distinct().collect(Collectors.joining(", "));
        String summary = stuck
                ? players.isEmpty() ? "The log shows nobody stuck on " + name + "." : "Stuck on it: " + players + "."
                : players.isEmpty() ? "The log names no player." : "Players involved: " + players + ".";
        return Optional.of(summary + "\n" + text);
    }

    /** What one player's log entries say, newest first. */
    private Optional<String> didWhat(long eventId, String q, String asked, String asker, ZoneId zone,
            Session data) {
        boolean me = asked.equals("i");
        if (me && asker == null) {
            return Optional.of(SAY_WHO_YOU_ARE);
        }
        Optional<String> player = me ? Optional.of(asker) : playerNamed(eventId, asked);
        if (player.isEmpty()) {
            // "What has been done?" or "What did we do?" is not about a player.
            return asked.contains(" ") || asked.equals("been") || NO_PLAYER.contains(asked)
                    || NO_CHALLENGE.matcher(asked).find() ? Optional.empty()
                            : Optional.of("I do not know which player you mean. Use their name as it is on the board.");
        }
        String name = player.get();
        boolean today = q.endsWith(" today ");
        List<Activity> log = data.getActivityLog().stream().filter(a -> name.equals(a.madeBy())).toList();
        return Optional.of(newest(today ? today(log, zone) : log, zone, name + (today ? " today" : ""),
                "Nothing is logged for " + name + (today ? " today." : ".")));
    }

    /**
     * What others did since the asker's own latest entry. The log has no "last seen", so that
     * entry is the best sign of when they were active.
     */
    private String missed(String asker, ZoneId zone, List<Activity> log) {
        int own = 0;
        while (own < log.size() && !asker.equals(log.get(own).madeBy())) {
            own++;
        }
        if (own == log.size()) {
            return "The hub cannot tell when you were last active, so this is about the last hour.\n"
                    + newest(within(Duration.ofHours(1), log), zone, "In the last hour",
                            "Nothing is logged in the last hour.");
        }
        String since = time(log.get(own), zone);
        return newest(log.subList(0, own), zone, "Since your last entry on " + since,
                "Nothing is logged by others since your last entry on " + since + " (" + zoneName(zone) + ").");
    }

    /** @param log newest first */
    private String newest(List<Activity> log, ZoneId zone, String heading, String nothing) {
        if (log.isEmpty()) {
            return nothing;
        }
        int left = log.size() - LOG_LINES;
        String text = "%s, newest first (%s):\n".formatted(heading, zoneName(zone))
                + logLines(log.stream().limit(LOG_LINES).toList(), zone);
        return left <= 0 ? text : text + "\n%d older %s left out.".formatted(left, left == 1 ? "entry" : "entries");
    }

    private List<Activity> within(Duration length, List<Activity> log) {
        Instant from = clock.instant().minus(length);
        return log.stream().filter(a -> !a.time().isBefore(from)).toList();
    }

    private List<Activity> today(List<Activity> log, ZoneId zone) {
        LocalDate today = LocalDate.ofInstant(clock.instant(), zone);
        return log.stream().filter(a -> LocalDate.ofInstant(a.time(), zone).equals(today)).toList();
    }

    private static String logLines(List<Activity> log, ZoneId zone) {
        return log.stream().map(a -> time(a, zone) + " " + a.text() + byOther(a)).collect(Collectors.joining("\n"));
    }

    /** Names who made the change when the sentence does not; the same rule as otherActor on the page. */
    private static String byOther(Activity a) {
        boolean note = a.kind() == Activity.Kind.NOTE_CHANGED || a.kind() == Activity.Kind.NOTE_CLEARED;
        boolean told = a.actor() == null || a.actor().equals(a.player())
                || note && a.text().endsWith(" by " + a.actor());
        return told ? "" : " (by " + a.actor() + ")";
    }

    private static String time(Activity entry, ZoneId zone) {
        return LOG_TIME.withZone(zone).format(entry.time());
    }

    /** Named in the answer, because a question without a zone gets the times of the server. */
    private static String zoneName(ZoneId zone) {
        return zone.normalized().equals(ZoneOffset.UTC) ? "UTC" : zone.getId();
    }

    /**
     * The solves of "today" or "yesterday" in the reader's zone, for the team or one player; nothing
     * for any other question.
     *
     * @param q with a clearly named challenge masked, so a day word in its name does not count
     */
    private Optional<String> solvesOfDay(long eventId, String q, String asker, ZoneId zone, Listing all,
            Session data) {
        boolean today = q.contains(" today ");
        // Neither word, or both: there is no single day to filter on.
        if (today == q.contains(" yesterday ")) {
            return Optional.empty();
        }
        String day = today ? "today" : "yesterday";
        String rest = q.replaceFirst(" " + day + " ", " ");
        LocalDate date = LocalDate.ofInstant(clock.instant(), zone).minusDays(today ? 0 : 1);
        Predicate<Challenge> solvedThen = c -> c.status() == SOLVED && c.solvedAt() != null
                && LocalDate.ofInstant(c.solvedAt(), zone).equals(date);
        if (TEAM_SOLVES.matcher(rest.trim()).matches()) {
            return Optional.of(teamSolves(data.getChallenges(), solvedThen, categoryIn(rest), day, all));
        }
        if (MY_SOLVES.matcher(rest.trim()).matches() && !rest.endsWith(" have ")) {
            return Optional.of(asker == null ? SAY_WHO_YOU_ARE
                    : playerSolves(asker, data.getChallenges(), solvedThen, day, all));
        }
        // "How many points does Maya have" asks for a total, not for the solves of a day.
        return Stream.of(SOLVES, POINTS)
                .flatMap(shape -> askedName(shape, rest).stream())
                .filter(asked -> !rest.endsWith(" have "))
                .flatMap(asked -> playerNamed(eventId, asked).stream())
                .findFirst()
                .map(name -> playerSolves(name, data.getChallenges(), solvedThen, day, all));
    }

    private static String teamSolves(List<Challenge> challenges, Predicate<Challenge> solvedThen,
            Optional<Category> category, String day, Listing all) {
        List<Challenge> solved = challenges.stream()
                .filter(solvedThen.and(c -> category.isEmpty() || c.category() == category.get()))
                .sorted(MOST_POINTS)
                .toList();
        String scope = scope(category);
        if (solved.isEmpty()) {
            return "Nothing was solved " + day + ".";
        }
        String count = solved.size() == 1 ? "1 " + scope + "challenge was"
                : solved.size() + " " + scope + "challenges were";
        return count + " solved " + day + ":\n" + lines(solved, all);
    }

    private static String playerSolves(String player, List<Challenge> challenges, Predicate<Challenge> solvedThen,
            String day, Listing all) {
        List<Challenge> solved = challenges.stream()
                .filter(solvedThen.and(c -> player.equals(c.assignee()))).toList();
        if (solved.isEmpty()) {
            return player + " solved nothing " + day + ".";
        }
        return "%s solved %s %s for %d points:\n%s".formatted(player,
                solved.size() == 1 ? "1 challenge" : solved.size() + " challenges", day,
                solved.stream().mapToInt(Challenge::points).sum(), solveLines(solved, all));
    }

    /** The answer to a personal question, or nothing when the question is not one. */
    private Optional<String> aboutAsker(long eventId, String q, String asker, Listing all, Session data) {
        if (MY_NEXT.matcher(q.trim()).matches()) {
            return Optional.of(planForAsker(asker, data, all));
        }
        if (has(q, "badge", "achievement") && has(q, " my ", " i ")) {
            return data.getGame().leaderboard().stream().filter(s -> s.name().equals(asker)).findFirst()
                    .map(RuleBasedAssistant::badgesOf);
        }
        return LIKE.entrySet().stream().filter(e -> e.getKey().matcher(q.trim()).matches()).findFirst()
                .map(e -> playerAnswer(eventId, e.getValue(), asker, all, data));
    }

    /**
     * An answer from the running timers, or nothing when the question is not about current work.
     * Without a matching timer only a question about "now" (or about everybody) is answered here,
     * so a team that does not use timers keeps getting the answers from the board.
     */
    private Optional<String> fromTimers(long eventId, String q, String asker, Listing all, Session data) {
        String asked = q.trim();
        boolean now = asked.endsWith(" now");
        boolean everybody = EVERYBODY.matcher(asked).matches();
        if (everybody || WHO_ON_WHAT.matcher(asked).matches()) {
            return running(eventId, data, t -> true,
                    now || everybody ? () -> "No timer is running. " + assigned(data.getChallenges(), all) : null, all);
        }
        Matcher work = WORK.matcher(asked);
        Optional<String> player = asker != null && MY_CURRENT.matcher(asked).matches() ? Optional.of(asker)
                : work.matches() ? playerNamed(eventId, work.group(1)) : Optional.empty();
        if (player.isPresent()) {
            String name = player.get();
            return running(eventId, data, t -> name.equals(t.player()), now
                    ? () -> "No timer is running for %s. %s".formatted(name,
                            unsolvedOf(name, data.getChallenges(), "", all))
                    : null, all);
        }
        Matcher on = ON_CHALLENGE.matcher(asked);
        return on.matches()
                ? running(eventId, data, t -> normalise(t.challenge()).equals(on.group(1)), null, all)
                : Optional.empty();
    }

    /** @param otherwise the answer without a matching timer, or null to leave the question to the other rules */
    private Optional<String> running(long eventId, Session data, Predicate<RunningTimer> wanted,
            Supplier<String> otherwise, Listing all) {
        // Looked up outside this answer's session, so an unused lookup is not listed as a source.
        if (otherwise == null && api.forEvent(eventId).getTimers().stream().noneMatch(wanted)) {
            return Optional.empty();
        }
        List<RunningTimer> timers = data.getTimers().stream().filter(wanted).toList();
        if (timers.isEmpty()) {
            return Optional.of(otherwise.get());
        }
        String count = timers.size() > MAX_ITEMS ? timers.size() + " timers are running:\n" : "";
        return Optional.of(count + listed(timers, t -> "%s: %s, for %s".formatted(
                t.player() == null ? "Somebody" : t.player(), t.challenge(),
                duration(Duration.ofMinutes(t.minutes()))), all));
    }

    private static String assigned(List<Challenge> challenges, Listing all) {
        List<Challenge> busy = challenges.stream()
                .filter(c -> c.status() == IN_PROGRESS && c.assignee() != null).toList();
        if (busy.isEmpty()) {
            return "Nobody is assigned to a challenge in progress.";
        }
        String heading = busy.size() > MAX_ITEMS ? busy.size() + " challenges are assigned" : "Assigned";
        return heading + " and in progress:\n" + lines(usefulFirst(busy, MOST_POINTS), all);
    }

    private Optional<String> playerNamed(long eventId, String asked) {
        // Looked up outside the answer's session, so an unknown name lists no sources.
        return api.forEvent(eventId).getCapacity().players().stream().map(Line::name)
                .filter(name -> normalise(name).equals(asked)).findFirst();
    }

    /**
     * The challenge that the question names, unless the name is one ordinary word or also a player's.
     * Looked up outside the answer's session, because the answer may not be about it.
     */
    private Optional<Challenge> clearlyNamed(long eventId, String q) {
        return named(q, api.forEvent(eventId).getChallenges().stream()
                .filter(c -> !COMMON_WORDS.contains(normalise(c.name()))
                        && playerNamed(eventId, normalise(c.name())).isEmpty())
                .toList());
    }

    /** The question with a mark instead of the name, so words in the name do not choose the rule. */
    private static String without(Optional<Challenge> named, String q) {
        return named.map(c -> q.replace(" " + normalise(c.name()) + " ", " * ")).orElse(q);
    }

    /** The first rule that matches wins, so the order below matters. */
    private Optional<String> answer(long eventId, String question, Optional<Challenge> about, Listing all,
            Session data) {
        String q = without(about, question);
        Optional<Category> category = categoryIn(q);

        // A whole question about a known player, before a player called "Badger" ends up in the badges.
        Optional<String> onePlayer = aboutPlayer(eventId, question, all, data);
        if (onePlayer.isPresent()) {
            return onePlayer;
        }
        // Before the other rules, so a note question about a challenge does not end up in the rule for that challenge.
        if (has(q, " note ", " notes ", "did we try", "have we tried")) {
            return Optional.of(notes(q, about, data.getChallenges(), data.getNotes(), category, all));
        }
        // Early, so "anything that needs attention before the end?" is not taken for a time question.
        if (has(q, "attention", "should we look at", "should i look at", " any problem")) {
            List<AttentionItem> items = data.getAttention();
            // Before the start the hub checks nothing, so "nothing needs attention" would be a judgement never made.
            if (items.isEmpty() && notStarted(eventId)) {
                data.getProgress();
                return Optional.of("The event has not started yet, so nothing is checked.");
            }
            return Optional.of(attention(items, all));
        }
        if (has(q, "badge", "achievement")) {
            return Optional.of(badges(q, data.getGame(), all));
        }
        if (has(q, "milestone")) {
            return Optional.of(milestones(data.getGame()));
        }
        if (has(q, "leading", "leader", "ranking", " rank ", "winning", " xp ", " level", " mvp ", "top player")) {
            return Optional.of(leaderboard(data.getGame(), all));
        }
        // Before the team-wide rules below, which would answer about everyone instead.
        if (about.isEmpty() && asksUnknownPlayer(q)) {
            return Optional.of("I do not know which player you mean. Use their name as it is on the board.");
        }
        if (has(q, "overload", "overbook", "too much", "over capacity")) {
            Capacity capacity = data.getCapacity();
            // "Nobody is overloaded" stays true after the end; work that no longer fits is no longer planned.
            return Optional.of(capacity.players().stream().anyMatch(Line::overloaded) && ended(eventId, data)
                    ? "The event has ended, so nobody is overloaded."
                    : overloaded(capacity, all));
        }
        if (has(q, "capacity", " room ", " free ", "who has time", "who still has", "hours left", "anyone have time",
                "anybody have time", "someone have time", "somebody have time")) {
            return Optional.of(ended(eventId, data) ? "The event has ended, so nobody has capacity to take anything on."
                    : capacity(data.getCapacity(), all));
        }
        // With a challenge in the question, its points, hours and status are asked and not those of the event.
        if (about.isEmpty()) {
            if (has(q, "time left", "how long", "how much time", "when does", "deadline", " end ", " ends ")) {
                return Optional.of(timeLeft(data.getProgress(), has(q, " start")));
            }
            if (has(q.replace(" in progress ", " "), "score", "progress", "how are we doing", "how is the team doing")
                    || (has(q, "points") && has(q, "how many", "how much", "total"))) {
                return Optional.of(score(data.getProgress(), category));
            }
            // "What happened to <challenge>?" is about that challenge, not the feed.
            if (has(q, "what happened", "activity", "what changed", "what has changed", "recent changes")
                    && !has(q, "happened to ")) {
                return Optional.of(recent(data.getActivity()));
            }
        }

        // Before the rules below: "pick", "next" and "suggest" would otherwise end up in "pick next".
        // Names are looked up outside this answer's session, so only data that the answer uses is listed as a source.
        if (has(q, "what should", "what can")) {
            Optional<String> player = longestIn(q, api.forEvent(eventId).getCapacity().players().stream(), Line::name)
                    .map(Line::name);
            if (player.isPresent()) {
                return Optional.of(planFor(player.get(), data, all));
            }
        }
        boolean wholePlan = has(q, " plan ", "who should do what", "who should take what", "who should work on what");
        if (wholePlan || has(q, "who should take", "who should pick up", "who should do", "who should work on",
                "who should solve")) {
            Optional<Challenge> asked = about.or(() -> named(q, api.forEvent(eventId).getChallenges()));
            if (asked.isPresent()) {
                data.getChallenges();
                return Optional.of(whoShouldTake(asked.get(), data));
            }
            return Optional.of(wholePlan ? plan(data, all)
                    : "I do not know which challenge you mean. Use its full name, or ask what the plan is.");
        }

        if (about.isPresent()) {
            data.getChallenges();
            return Optional.of(about(about.get()));
        }
        List<Challenge> challenges = data.getChallenges().stream()
                .filter(c -> category.isEmpty() || c.category() == category.get())
                .toList();
        String scope = scope(category);

        Optional<Challenge> named = named(q, challenges);
        if (named.isPresent()) {
            return Optional.of(about(named.get()));
        }
        Matcher unknown = ABOUT_CHALLENGE.matcher(q.trim());
        if (category.isEmpty() && unknown.matches() && !NO_CHALLENGE.matcher(unknown.group(1)).find()) {
            return Optional.of("I do not know which challenge you mean. Use its full name, or ask who is working on what.");
        }
        if (has(q, " next ", "pick", "recommend", "priorit", "suggest", "should we")) {
            // Without open challenges the usual answer is still true after the end.
            if (challenges.stream().anyMatch(c -> c.status() == OPEN) && ended(eventId, data)) {
                return Optional.of("The event has ended, so there is nothing left to pick.");
            }
            return Optional.of(pickNext(challenges, scope, data.getCapacity()));
        }
        if (has(q, "longer than", "than estimat", "over estimate", "our estimat", "underestimat")) {
            return Optional.of(estimates(challenges, scope, all));
        }
        // The opposite of a status first, or "not solved" would list what is solved.
        if (has(q, " unsolved ", " unfinished ", "nobody solved", "nobody has solved", "has nobody solved")
                || negated(q, "solved?|finish(?:ed)?|completed?|done")) {
            return Optional.of(list(challenges, c -> c.status() != SOLVED, scope, "unsolved", all));
        }
        if (negated(q, "stuck|blocked")) {
            return Optional.of(list(challenges, c -> c.status() != STUCK, scope, "not stuck", all));
        }
        if (negated(q, "open")) {
            return Optional.of(list(challenges, c -> c.status() != OPEN, scope, "not open", all));
        }
        if (negated(q, "in progress")) {
            return Optional.of(list(challenges, c -> c.status() != IN_PROGRESS, scope, "not in progress", all));
        }
        if (has(q, "stuck", "blocked")) {
            return Optional.of(list(challenges, c -> c.status() == STUCK, scope, "stuck", all));
        }
        if (has(q, "first blood")) {
            List<Challenge> firstBloods = challenges.stream().filter(Challenge::firstBlood).toList();
            if (firstBloods.isEmpty()) {
                return Optional.of("No " + scope + "first bloods yet.");
            }
            String count = firstBloods.size() > MAX_ITEMS ? " " + firstBloods.size() + " " + scope + "challenges" : "";
            return Optional.of("First blood on" + count + ":\n" + lines(usefulFirst(firstBloods, MOST_POINTS), all));
        }
        // Before "assigned" and "working on", which say the opposite.
        boolean untaken = has(q, "unassigned", "not assigned", " nobody ");
        if (!untaken && has(q, "working on", "works on", "who is on", " doing ", "assigned", "in progress", "busy with")) {
            return Optional.of(workingOn(q, challenges, scope, all));
        }
        if (untaken || has(q, " open ", "not started", "untouched")) {
            return Optional.of(list(challenges, c -> c.status() == OPEN, scope, "open", all));
        }
        if (has(q, "solved", "finished", "completed", " done ")) {
            return Optional.of(list(challenges, c -> c.status() == SOLVED, scope, "solved", all));
        }
        // Last, so it never takes a question away from a more specific rule.
        if (has(q, "summary", "summari", "recap", "how did the event", "how did the ctf", "how did it go",
                "how did we do")) {
            // Nothing to look back on yet.
            return Optional.of(notStarted(eventId) ? timeLeft(data.getProgress(), false)
                    : summary(data.getProgress(), data.getChallenges()));
        }
        return Optional.empty();
    }

    private boolean notStarted(long eventId) {
        // Looked up outside the answer's session, so it is only a source when the answer uses it.
        return clock.instant().isBefore(api.forEvent(eventId).getProgress().start());
    }

    /** True adds the progress to the sources, because then the answer rests on it. */
    private boolean ended(long eventId, Session data) {
        boolean ended = !clock.instant().isBefore(api.forEvent(eventId).getProgress().end());
        if (ended) {
            data.getProgress();
        }
        return ended;
    }

    /** An answer about one named player, or nothing when the question is not of that kind or the player unknown. */
    private Optional<String> aboutPlayer(long eventId, String q, Listing all, Session data) {
        for (Pattern shape : PLAYER_QUESTIONS) {
            Optional<String> player = askedName(shape, q).flatMap(asked -> playerNamed(eventId, asked));
            if (player.isPresent()) {
                return Optional.of(playerAnswer(eventId, shape, player.get(), all, data));
            }
        }
        return Optional.empty();
    }

    /** More than one word is more likely something else than a name, such as "the team". */
    private static boolean asksUnknownPlayer(String q) {
        // "Is Warmup stuck?" is more likely about a challenge, so that shape does not count.
        return Stream.of(WORK, PLATE, TIME, OVERLOAD, SOLVES, POINTS).flatMap(shape -> askedName(shape, q).stream())
                .anyMatch(asked -> !asked.contains(" ") && !NO_PLAYER.contains(asked)
                        && categoryIn(" " + asked + " ").isEmpty());
    }

    /** The name in a question of this shape; which group holds it depends on the wording. */
    private static Optional<String> askedName(Pattern shape, String q) {
        Matcher match = shape.matcher(q.trim());
        return !match.matches() ? Optional.empty()
                : IntStream.rangeClosed(1, match.groupCount()).mapToObj(match::group).filter(Objects::nonNull)
                        .findFirst();
    }

    /** The answer to a question of the given shape about a player who is known to exist. */
    private String playerAnswer(long eventId, Pattern shape, String name, Listing all, Session data) {
        // Hours that were never spent are not time anybody still has.
        if ((shape == TIME || shape == OVERLOAD) && ended(eventId, data)) {
            return "The event has ended, so %s %s.".formatted(name,
                    shape == TIME ? "has no time left in it" : "is not overloaded");
        }
        if (shape == TIME || shape == OVERLOAD) {
            // The player can be removed between the look-up of the name and this one.
            Line line = data.getCapacity().players().stream().filter(l -> l.name().equals(name)).findFirst()
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,
                            "Player " + name + " does not exist."));
            return shape == TIME ? hoursLeft(line) : overload(line);
        }
        List<Challenge> challenges = data.getChallenges();
        if (shape == STUCK_ON) {
            List<Challenge> stuck = challenges.stream()
                    .filter(c -> c.status() == STUCK && name.equals(c.assignee())).toList();
            return stuck.isEmpty() ? name + " is not stuck on a challenge."
                    : "%s is stuck on %s:\n%s".formatted(name,
                            stuck.size() == 1 ? "1 challenge" : stuck.size() + " challenges",
                            lines(usefulFirst(stuck, MOST_POINTS), all));
        }
        return shape == WORK || shape == PLATE ? unsolvedOf(name, challenges, "", all)
                : solvedBy(name, challenges, all);
    }

    private static String hoursLeft(Line line) {
        double free = freeHours(line);
        if (line.remainingHours() < 0) {
            return "%s is already %s over the available hours, with %s of work still planned.".formatted(line.name(),
                    hours(-line.remainingHours()), hours(line.plannedHours()));
        }
        return "%s has %s left and %s of work still planned, so %s.".formatted(line.name(),
                hours(line.remainingHours()), hours(line.plannedHours()),
                free < 0 ? hours(-free) + " too little" : hours(free) + " free");
    }

    private static String overload(Line line) {
        return line.overloaded() ? overloadedLine(line)
                : "No, %s is not overloaded: %s of planned work and %s left.".formatted(line.name(),
                        hours(line.plannedHours()), hours(line.remainingHours()));
    }

    private static String solvedBy(String player, List<Challenge> challenges, Listing all) {
        List<Challenge> solved = challenges.stream()
                .filter(c -> c.status() == SOLVED && player.equals(c.assignee())).toList();
        if (solved.isEmpty()) {
            return player + " has not solved a challenge yet.";
        }
        return "%s solved %s for %d points:\n%s".formatted(player,
                solved.size() == 1 ? "1 challenge" : solved.size() + " challenges",
                solved.stream().mapToInt(Challenge::points).sum(), solveLines(solved, all));
    }

    private static String solveLines(List<Challenge> solved, Listing all) {
        return listed(usefulFirst(solved, MOST_POINTS),
                c -> "- %s (%s, %d points)".formatted(c.name(), c.category(), c.points()), all);
    }

    /** Compares solved work with its estimate, and warns about unsolved work that is already over. */
    private static String estimates(List<Challenge> challenges, String scope, Listing all) {
        List<Challenge> solved = challenges.stream().filter(c -> c.status() == SOLVED).toList();
        List<Challenge> late = solved.stream().filter(c -> c.hoursSpent() > c.estimateHours()).toList();
        List<Challenge> running = challenges.stream()
                .filter(c -> c.status() != SOLVED && c.hoursSpent() > c.estimateHours()).toList();
        String text = solved.isEmpty() ? "No solved " + scope + "challenges to compare yet."
                : "Solved %schallenges that took longer than estimated: %d of %d (%s spent in total, %s estimated)."
                        .formatted(scope, late.size(), solved.size(),
                                hours(solved.stream().mapToDouble(Challenge::hoursSpent).sum()),
                                hours(solved.stream().mapToDouble(Challenge::estimateHours).sum()));
        if (!late.isEmpty()) {
            text += "\n" + overEstimate(late, all);
        }
        if (running.isEmpty()) {
            return text;
        }
        String count = running.size() > MAX_ITEMS ? " (" + running.size() + " challenges)" : "";
        return text + "\nNot solved and already over estimate" + count + ":\n" + overEstimate(running, all);
    }

    private static String overEstimate(List<Challenge> challenges, Listing all) {
        Comparator<Challenge> mostOver = Comparator.comparingDouble(c -> c.estimateHours() - c.hoursSpent());
        return listed(usefulFirst(challenges, mostOver.thenComparing(Challenge::name)),
                c -> "- %s: %s spent, %s estimated".formatted(c.name(), hours(c.hoursSpent()),
                        hours(c.estimateHours())),
                all);
    }

    private static String notes(String q, Optional<Challenge> about, List<Challenge> challenges, Map<Long, String> notes,
            Optional<Category> category, Listing all) {
        Optional<Challenge> named = about.or(() -> named(q, challenges));
        if (named.isPresent()) {
            String note = notes.get(named.get().id());
            return note == null ? named.get().name() + " has no note."
                    : "Note on %s:\n%s".formatted(named.get().name(), note);
        }
        // "The full note on Quantum Cat" asks for one note, so it must not list them all.
        boolean everyNote = all.asked && (category.isPresent() || !has(q, " on ", " for ", " of ", " about "));
        if (!everyNote && !has(q, "which", "have notes", "have a note", "any notes", "all notes", "all the notes")) {
            return "I do not know which challenge you mean. Use its full name, or ask which challenges have notes.";
        }
        boolean without = has(q, " no note", " without ", " t have a note", " t have notes", " not have ");
        List<Challenge> noted = challenges.stream()
                .filter(c -> notes.containsKey(c.id()) != without
                        && (category.isEmpty() || c.category() == category.get()))
                .toList();
        if (noted.isEmpty()) {
            return without ? "No " + scope(category) + "challenges are without a note."
                    : "No " + scope(category) + "challenges have a note.";
        }
        String heading = noted.size() > MAX_ITEMS ? noted.size() + " challenges" : "Challenges";
        return heading + (without ? " without a note:\n" : " with a note:\n")
                + listed(usefulFirst(noted, MOST_POINTS), c -> "- " + c.name(), all);
    }

    private static String summary(Progress progress, List<Challenge> challenges) {
        Progress.Point latest = progress.points().getLast();
        List<Challenge> solved = challenges.stream().filter(c -> c.status() == SOLVED).toList();
        String totals = "The team has %d of %d points and solved %d of %d challenges.".formatted(latest.solvedPoints(),
                progress.totalPoints(), solved.size(), challenges.size());
        if (latest.solvedPoints() == 0) {
            return totals;
        }
        Map<String, Integer> byPlayer = solved.stream().filter(c -> Objects.nonNull(c.assignee()))
                .collect(Collectors.groupingBy(Challenge::assignee, Collectors.summingInt(Challenge::points)));
        return totals + "\n" + best("Best category", latest.solvedByCategory())
                + (byPlayer.isEmpty() ? "" : "\n" + best("Top solver", byPlayer));
    }

    /** The entry with the most points; a tie names everyone who has that many. */
    private static <K> String best(String label, Map<K, Integer> points) {
        int most = points.values().stream().mapToInt(Integer::intValue).max().orElseThrow();
        List<String> names = points.entrySet().stream().filter(e -> e.getValue() == most)
                .map(e -> e.getKey().toString()).sorted().toList();
        return "%s: %s with %d points%s.".formatted(label, String.join(" and ", names), most,
                names.size() == 1 ? "" : " each");
    }

    private static String recent(List<Activity> activities) {
        return activities.isEmpty() ? "Nothing has happened yet."
                : activities.stream().limit(5).map(a -> "- " + a.text()).collect(Collectors.joining("\n"));
    }

    private static String leaderboard(Game game, Listing all) {
        List<PlayerScore> scores = game.leaderboard();
        if (scores.isEmpty() || scores.getFirst().xp() == 0) {
            return "Nobody has XP yet. Solve a challenge to get on the leaderboard.";
        }
        List<String> leaders = scores.stream().filter(s -> s.rank() == 1).map(PlayerScore::name).toList();
        String lead = leaders.size() == 1 ? leaders.getFirst() + " is leading" : String.join(" and ", leaders) + " share the lead";
        String count = scores.size() > MAX_ITEMS ? " " + scores.size() + " players are ranked." : "";
        return lead + " with " + scores.getFirst().xp() + " XP." + count + "\n" + listed(scores,
                s -> "%d. %s: %d XP, level %d, %s".formatted(s.rank(), s.name(), s.xp(), s.level(),
                        s.solves() == 1 ? "1 solve" : s.solves() + " solves"),
                all);
    }

    private static String badges(String q, Game game, Listing all) {
        Optional<PlayerScore> player = longestIn(q, game.leaderboard().stream(), PlayerScore::name);
        if (player.isPresent()) {
            return badgesOf(player.get());
        }
        List<PlayerScore> holders = game.leaderboard().stream().filter(s -> !s.badges().isEmpty()).toList();
        if (holders.isEmpty()) {
            return "Nobody has a badge yet.";
        }
        String count = holders.size() > MAX_ITEMS ? " (" + holders.size() + " players)" : "";
        return "Badges so far" + count + ":\n" + listed(holders, s -> "- %s: %s".formatted(s.name(),
                s.badges().stream().map(BadgeInfo::title).collect(Collectors.joining(", "))), all);
    }

    private static String badgesOf(PlayerScore player) {
        List<BadgeInfo> badges = player.badges();
        return badges.isEmpty() ? player.name() + " has no badges yet."
                : player.name() + " has " + (badges.size() == 1 ? "1 badge" : badges.size() + " badges") + ":\n"
                        + badges.stream().map(b -> "- %s: %s".formatted(b.title(), b.description()))
                                .collect(Collectors.joining("\n"));
    }

    private static String milestones(Game game) {
        // Without challenges every milestone is at 0 points and none is reached.
        if (game.milestones().stream().allMatch(m -> m.points() == 0)) {
            return "There are no milestones yet: the event has no challenges.";
        }
        List<Milestone> reached = game.milestones().stream().filter(Milestone::reached).toList();
        Optional<Milestone> next = game.milestones().stream().filter(m -> !m.reached()).findFirst();
        String done = reached.isEmpty() ? "No team milestones reached yet."
                : "The team reached " + reached.stream().map(m -> m.percent() + "%").collect(Collectors.joining(", "))
                        + " of the points.";
        return next.map(m -> done + "\nNext: %d%% at %d points.".formatted(m.percent(), m.points()))
                .orElse(done + "\nThat is every milestone.");
    }

    private static String attention(List<AttentionItem> items, Listing all) {
        if (items.isEmpty()) {
            return "Nothing needs attention right now.";
        }
        String count = items.size() > MAX_ITEMS ? items.size() + " things need attention:\n" : "";
        // The warning that the event ends soon comes last from the hub and must not fall off.
        Comparator<AttentionItem> endingFirst = Comparator.comparing(i -> i.kind() != AttentionItem.Kind.ENDING_SOON);
        return count + listed(usefulFirst(items, endingFirst), item -> "- " + item.text(), all);
    }

    private static String plan(Session data, Listing all) {
        Plan plan = data.getPlan();
        if (plan.suggestions().isEmpty() && plan.leftOver().isEmpty()) {
            return freeToTake(data) ? "The plan is empty: the event is not running."
                    : "There are no open challenges to plan.";
        }
        List<String> lines = Stream.concat(plan.suggestions().stream().map(RuleBasedAssistant::line),
                plan.leftOver().stream().map(RuleBasedAssistant::line)).toList();
        String count = lines.size() > MAX_ITEMS ? lines.size() + " challenges are in the plan:\n" : "";
        return count + listed(lines, Function.identity(), all);
    }

    /** With an empty plan this means the event is not running, or the challenge would be in the plan. */
    private static boolean freeToTake(Session data) {
        return data.getChallenges().stream().anyMatch(c -> c.status() == OPEN && c.assignee() == null);
    }

    private static String whoShouldTake(Challenge c, Session data) {
        if (c.status() == SOLVED) {
            return c.name() + " is solved.";
        }
        if (c.assignee() != null) {
            return "%s is already with %s.".formatted(c.name(), c.assignee());
        }
        if (c.status() != OPEN) {
            return "%s is %s, so it is not part of the plan.".formatted(c.name(), label(c.status()));
        }
        Plan plan = data.getPlan();
        return plan.suggestions().stream().filter(s -> s.challengeId() == c.id()).map(RuleBasedAssistant::line)
                .findFirst()
                .or(() -> plan.leftOver().stream().filter(l -> l.challengeId() == c.id()).map(RuleBasedAssistant::line)
                        .findFirst())
                // An open challenge is in neither list only when the event is not running.
                .orElse("The plan has nothing for %s: the event is not running.".formatted(c.name()));
    }

    private static String planFor(String player, Session data, Listing all) {
        Capacity capacity = data.getCapacity();
        Plan plan = data.getPlan();
        List<String> suggested = plan.suggestions().stream().filter(s -> s.player().equals(player))
                .map(RuleBasedAssistant::line)
                .toList();
        if (!suggested.isEmpty()) {
            String count = suggested.size() > MAX_ITEMS
                    ? "The plan has %d challenges for %s:\n".formatted(suggested.size(), player) : "";
            return count + listed(suggested, Function.identity(), all);
        }
        return "The plan has nothing for " + player + whyNothing(player, capacity, plan, data);
    }

    /** As {@link #planFor}, but spoken to the player, so it is clear whom the answer is about. */
    private static String planForAsker(String asker, Session data, Listing all) {
        Capacity capacity = data.getCapacity();
        Plan plan = data.getPlan();
        List<String> suggested = plan.suggestions().stream().filter(s -> s.player().equals(asker))
                .map(s -> "%s, the plan has %s for you: %s".formatted(asker, s.challenge(), s.reason()))
                .toList();
        if (suggested.isEmpty()) {
            return asker + ", the plan has nothing for you" + whyNothing(asker, capacity, plan, data);
        }
        String count = suggested.size() > MAX_ITEMS
                ? "%s, the plan has %d challenges for you:\n".formatted(asker, suggested.size()) : "";
        return count + listed(suggested, Function.identity(), all);
    }

    private static String whyNothing(String player, Capacity capacity, Plan plan, Session data) {
        if (plan.suggestions().isEmpty() && plan.leftOver().isEmpty()) {
            return freeToTake(data) ? ": the event is not running." : ": there are no open challenges to plan.";
        }
        boolean busy = capacity.players().stream()
                .anyMatch(l -> l.name().equals(player) && freeHours(l) <= 0);
        return busy ? ": no free hours left." : " right now.";
    }

    private static String line(Plan.Suggestion s) {
        return "%s -> %s: %s".formatted(s.challenge(), s.player(), s.reason());
    }

    private static String line(Plan.LeftOver l) {
        return "%s: %s".formatted(l.challenge(), l.reason());
    }

    private static String overloaded(Capacity capacity, Listing all) {
        List<Line> lines = capacity.players().stream().filter(Line::overloaded).toList();
        if (lines.isEmpty()) {
            return "Nobody is overloaded.";
        }
        String count = lines.size() > MAX_ITEMS ? lines.size() + " players are overloaded:\n" : "";
        return count + listed(usefulFirst(lines, Comparator.comparingDouble(RuleBasedAssistant::freeHours)
                .thenComparing(Line::name)), RuleBasedAssistant::overloadedLine, all);
    }

    private static String overloadedLine(Line l) {
        if (l.remainingHours() < 0) {
            return "%s is overloaded: already %s over the available hours, with %s of work still planned."
                    .formatted(l.name(), hours(-l.remainingHours()), hours(l.plannedHours()));
        }
        return "%s is overloaded: %s of planned work but only %s left.".formatted(l.name(), hours(l.plannedHours()),
                hours(l.remainingHours()));
    }

    private static String capacity(Capacity capacity, Listing all) {
        List<Line> free = byFreeHours(capacity).stream().filter(l -> freeHours(l) > 0).toList();
        String overloaded = capacity.players().stream().filter(Line::overloaded).map(Line::name)
                .collect(Collectors.joining(", "));
        String text = free.isEmpty() ? "Nobody has capacity left."
                : (free.size() == 1 ? "1 player still has capacity:\n" : free.size() + " players still have capacity:\n")
                        + listed(free, l -> "- %s: %s free (%s left, %s already planned)".formatted(l.name(),
                                hours(freeHours(l)), hours(l.remainingHours()), hours(l.plannedHours())), all);
        return overloaded.isEmpty() ? text : text + "\nOverloaded: " + overloaded + ".";
    }

    private String timeLeft(Progress progress, boolean start) {
        Instant now = clock.instant();
        if (now.isBefore(progress.start())) {
            return "The event has not started yet. It starts in " + duration(Duration.between(now, progress.start())) + ".";
        }
        if (!now.isBefore(progress.end())) {
            return "The event has ended.";
        }
        if (start) {
            return "The event started %s ago and ends in %s.".formatted(
                    duration(Duration.between(progress.start(), now)), duration(Duration.between(now, progress.end())));
        }
        return "The event ends in " + duration(Duration.between(now, progress.end())) + ".";
    }

    /**
     * The same straight line as the forecast on the page (burnup-forecast.ts), with the same cases in
     * which it gives none, so the two do not contradict each other.
     */
    private String onTrack(Session data) {
        Progress progress = data.getProgress();
        Instant now = clock.instant();
        if (now.isBefore(progress.start())) {
            return timeLeft(progress, false);
        }
        if (!now.isBefore(progress.end())) {
            return "The event has ended. " + summary(progress, data.getChallenges());
        }
        Progress.Point latest = progress.points().getLast();
        int solved = latest.solvedPoints();
        int total = progress.totalPoints();
        if (total == 0) {
            return "There is nothing to project: the event has no points to solve.";
        }
        if (solved >= total) {
            return "The team has all %d points: everything is solved.".formatted(total);
        }
        Duration elapsed = Duration.between(progress.start(), latest.time());
        // Under one hour a single solve would swing the pace wildly.
        if (elapsed.compareTo(Duration.ofHours(1)) < 0) {
            return ("There is too little to project from: the event has only run for %s, and in the first hour "
                    + "one solve changes the pace too much.").formatted(duration(elapsed));
        }
        if (solved == 0) {
            return "There is too little to project from: no points are solved yet, so there is no pace.";
        }
        double hour = elapsed.toMillis() / 3_600_000.0;
        double endHour = Duration.between(progress.start(), progress.end()).toMillis() / 3_600_000.0;
        double pace = solved / hour;
        double projected = pace * endHour;
        String outcome;
        if (projected < total) {
            outcome = "the team ends on about %d of %d points".formatted(Math.round(projected), total);
        } else {
            long spare = Math.round(endHour - total / pace);
            outcome = "the team solves everything " + (spare > 0 ? "about " + spare + " h" : "just") + " before the end";
        }
        return ("The team has %d of %d points: %d%% of the points with %d%% of the time gone.\n"
                + "At this pace %s. That is a straight line from the points so far, not a promise.")
                .formatted(solved, total, percent(solved, total), percent(hour, endHour), outcome);
    }

    /** Rounded, but 0% only for nothing and 100% only for all: one point short is not everything. */
    private static long percent(double part, double whole) {
        if (part <= 0 || whole <= 0) {
            return 0;
        }
        return part >= whole ? 100 : Math.clamp(Math.round(100 * part / whole), 1, 99);
    }

    private static String score(Progress progress, Optional<Category> category) {
        Progress.Point latest = progress.points().getLast();
        if (category.isPresent()) {
            int total = progress.totalByCategory().getOrDefault(category.get(), 0);
            int solved = latest.solvedByCategory().getOrDefault(category.get(), 0);
            return "%s: %d of %d points solved.".formatted(category.get(), solved, total);
        }
        String perCategory = progress.totalByCategory().entrySet().stream()
                .map(e -> "- %s: %d of %d".formatted(e.getKey(), latest.solvedByCategory().getOrDefault(e.getKey(), 0),
                        e.getValue()))
                .collect(Collectors.joining("\n"));
        return "The team has %d of %d points (%d%%).\n%s".formatted(latest.solvedPoints(), progress.totalPoints(),
                percent(latest.solvedPoints(), progress.totalPoints()), perCategory).strip();
    }

    private static String about(Challenge c) {
        String who = c.assignee() == null ? "nobody is on it" : "with " + c.assignee();
        return "%s (%s, %d points) is %s, %s, %s spent of an estimated %s.".formatted(c.name(), c.category(),
                c.points(), label(c.status()), who, hours(c.hoursSpent()), hours(c.estimateHours()));
    }

    /** Best value first: the most points per estimated hour. */
    private static String pickNext(List<Challenge> challenges, String scope, Capacity capacity) {
        List<Challenge> open = challenges.stream().filter(c -> c.status() == OPEN)
                .sorted(Comparator.comparingDouble(RuleBasedAssistant::pointsPerHour).reversed()
                        .thenComparing(Challenge::name))
                .toList();
        if (open.isEmpty()) {
            return "There are no open " + scope + "challenges left to pick.";
        }
        Challenge best = open.getFirst();
        StringBuilder text = new StringBuilder(
                "Pick %s next (%s, %d points, about %s): it gives the most points per estimated hour of the open %schallenges."
                        .formatted(best.name(), best.category(), best.points(), hours(best.estimateHours()), scope));

        Line freest = byFreeHours(capacity).getFirst();
        if (freeHours(freest) >= best.estimateHours()) {
            text.append("\n%s has the most free time (%s), enough for it.".formatted(freest.name(),
                    hours(freeHours(freest))));
        } else if (freeHours(freest) > 0) {
            text.append("\nNobody has %s free. %s comes closest with %s.".formatted(hours(best.estimateHours()),
                    freest.name(), hours(freeHours(freest))));
        } else {
            text.append("\nNobody has free time left for it.");
        }
        if (open.size() > 1) {
            text.append("\nAfter that: ").append(open.stream().skip(1).limit(2)
                    .map(c -> "%s (%d points, about %s)".formatted(c.name(), c.points(), hours(c.estimateHours())))
                    .collect(Collectors.joining(", "))).append(".");
        }
        return text.toString();
    }

    private static String workingOn(String q, List<Challenge> challenges, String scope, Listing all) {
        Optional<String> player = longestIn(q, challenges.stream().map(Challenge::assignee).filter(Objects::nonNull),
                name -> name);
        return player.map(name -> unsolvedOf(name, challenges, scope, all))
                .orElseGet(() -> list(challenges, c -> c.status() == IN_PROGRESS, scope, "in progress",
                        all));
    }

    private static String unsolvedOf(String player, List<Challenge> challenges, String scope, Listing all) {
        List<Challenge> mine = challenges.stream()
                .filter(c -> player.equals(c.assignee()) && c.status() != SOLVED).toList();
        if (mine.isEmpty()) {
            return player + " has no unsolved " + scope + "challenges.";
        }
        String count = mine.size() > MAX_ITEMS ? " " + mine.size() + " " + scope + "challenges" : "";
        return player + " is on" + count + ":\n" + lines(usefulFirst(mine, MOST_POINTS), all);
    }

    private static String list(List<Challenge> challenges, Predicate<Challenge> wanted, String scope, String word,
            Listing all) {
        List<Challenge> matches = challenges.stream().filter(wanted)
                .sorted(Comparator.comparingInt(Challenge::points).reversed().thenComparing(Challenge::name))
                .toList();
        if (matches.isEmpty()) {
            return "No " + scope + "challenges are " + word + ".";
        }
        String count = matches.size() == 1 ? "1 " + scope + "challenge is " : matches.size() + " " + scope + "challenges are ";
        return count + word + ":\n" + lines(matches, all);
    }

    private static String lines(List<Challenge> challenges, Listing all) {
        return listed(challenges, c -> "- %s (%s, %d points, %s), %s, %s spent".formatted(c.name(), c.category(),
                c.points(), label(c.status()), c.assignee() == null ? "nobody yet" : c.assignee(),
                hours(c.hoursSpent())), all);
    }

    /** What one question wants of its lists, and whether one of them was cut. */
    private static final class Listing {
        private final boolean asked;
        private boolean cut;

        Listing(boolean all) {
            asked = all;
        }
    }

    /** Every list goes through here: one line per item, cut after {@link #MAX_ITEMS} unless all are asked for. */
    private static <T> String listed(List<T> items, Function<T, String> line, Listing all) {
        int more = all.asked ? 0 : Math.max(0, items.size() - MAX_ITEMS);
        all.cut |= more > 0;
        String text = items.stream().limit(items.size() - more).map(line).collect(Collectors.joining("\n"));
        return more == 0 ? text
                : text + "\n…and %d more. Ask again with \"show all\" to see every one.".formatted(more);
    }

    /** Only a list that does not fit is reordered, so a short one reads as it always did. */
    private static <T> List<T> usefulFirst(List<T> items, Comparator<? super T> order) {
        return items.size() > MAX_ITEMS ? items.stream().sorted(order).toList() : items;
    }

    private static List<Line> byFreeHours(Capacity capacity) {
        return capacity.players().stream()
                .sorted(Comparator.comparingDouble(RuleBasedAssistant::freeHours).reversed().thenComparing(Line::name))
                .toList();
    }

    /** Hours a player can still take on: what is left minus what is already planned. */
    private static double freeHours(Line line) {
        return line.remainingHours() - line.plannedHours();
    }

    private static double pointsPerHour(Challenge c) {
        return c.points() / Math.max(c.estimateHours(), 0.25);
    }

    private static Optional<Category> categoryIn(String q) {
        if (has(q, " web ")) return Optional.of(Category.WEB);
        if (has(q, " crypto")) return Optional.of(Category.CRYPTO);
        if (has(q, " pwn ", " binary ", " exploitation ")) return Optional.of(Category.PWN);
        if (has(q, " rev ", " revers")) return Optional.of(Category.REVERSING);
        if (has(q, " forensic")) return Optional.of(Category.FORENSICS);
        if (has(q, " misc ", " miscellaneous ")) return Optional.of(Category.MISC);
        return Optional.empty();
    }

    /** The challenge whose full name is in the question. */
    private static Optional<Challenge> named(String q, List<Challenge> challenges) {
        String rest = q.replaceFirst(" [a-z0-9]+", "");
        // "Who is stuck?" does not name the challenge "Who", but "Who is working on Who?" does.
        return longestIn(q, challenges.stream().filter(c -> {
            String name = normalise(c.name());
            return !QUESTION_WORDS.contains(name.split(" ")[0]) || !q.startsWith(" " + name + " ")
                    || q.trim().equals(name) || rest.contains(" " + name + " ");
        }), Challenge::name);
    }

    /** The longest name wins, because "Baby RSA" is also in a question about "Baby RSA 2". */
    private static <T> Optional<T> longestIn(String q, Stream<T> items, Function<T, String> name) {
        ToIntFunction<T> length = item -> normalise(name.apply(item)).length();
        return items
                // A name without a letter or digit from a to z has nothing left to recognise it by.
                .filter(item -> length.applyAsInt(item) > 0 && q.contains(" " + normalise(name.apply(item)) + " "))
                // Sorting keeps the order of equal ones, so between those the first still wins.
                .sorted(Comparator.comparingInt(length).reversed())
                .findFirst();
    }

    private static String scope(Optional<Category> category) {
        return category.map(c -> c.name().toLowerCase(Locale.ROOT) + " ").orElse("");
    }

    /** A pattern for a whole question, allowing a closing "now", "today" or the like. */
    private static Pattern whole(String question) {
        return Pattern.compile(question + "(?: right now| now| today| so far| yet)?");
    }

    /** "not solved", "haven't we solved" (without its apostrophe) and "not yet solved". */
    private static boolean negated(String q, String words) {
        return Pattern.compile(" (?:not|[a-z]+n t)(?: yet| been| we| i)* (?:" + words + ") ").matcher(q).find();
    }

    private static boolean has(String q, String... words) {
        for (String word : words) {
            if (q.contains(word)) {
                return true;
            }
        }
        return false;
    }

    private static String normalise(String name) {
        return name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", " ").trim();
    }

    private static String label(Status status) {
        return status.name().toLowerCase(Locale.ROOT).replace('_', ' ');
    }

    /** 6.0 becomes "6 h" and 2.5 stays "2.5 h". */
    static String hours(double hours) {
        double rounded = Math.round(hours * 100) / 100.0;
        return (rounded == Math.rint(rounded) ? String.valueOf((long) rounded) : String.valueOf(rounded)) + " h";
    }

    private static String duration(Duration duration) {
        long minutes = duration.toMinutes();
        return minutes < 60 ? minutes + " min" : "%d h %d min".formatted(minutes / 60, minutes % 60);
    }
}
