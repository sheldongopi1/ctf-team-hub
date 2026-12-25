package nl.sheldongopi.ctfhub.challenge;

import java.util.Set;

import nl.sheldongopi.ctfhub.ApiErrors;
import nl.sheldongopi.ctfhub.challenge.Challenge.Category;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import tools.jackson.databind.JsonNode;

/**
 * Only the fields that somebody changed, so a page with an old copy of the card cannot put old
 * values back in the others. Null means "not sent"; {@code setsAssignee} is there because a null
 * assignee can also mean "nobody"; {@code setsLink} and {@code setsFlag} because a null there can mean
 * "clear it". {@code setsExpectedFlag} is there because an expected null means "I saw no flag".
 *
 * @param addHours hours to put on top of the stored ones; never together with hoursSpent
 * @param expectedFlag the flag the sender last saw, only together with a flag; never stored, so it is
 *                     no change by itself
 */
public record ChallengePatch(Status status, boolean setsAssignee, String assignee, Double hoursSpent,
        Double addHours, Boolean firstBlood, String name, Category category, Integer points, Double estimateHours,
        boolean setsLink, String link, boolean setsFlag, String flag, boolean setsExpectedFlag, String expectedFlag) {

    private static final Set<String> FIELDS = Set.of("status", "assignee", "hoursSpent", "addHours", "firstBlood",
            "name", "category", "points", "estimateHours", "link", "flag", "expectedFlag");
    private static final String BOARD = "challengeUpdate";
    private static final String DETAILS = "challengeDetails";

    /**
     * Read by hand: bound to a record, a field that is left out would look the same as a null.
     *
     * @throws IllegalArgumentException when the body has a wrong, unknown or no field
     */
    public static ChallengePatch from(JsonNode body) {
        checkShape(body, FIELDS);
        if (body.has("hoursSpent") && body.has("addHours")) {
            throw new IllegalArgumentException("Send hoursSpent or addHours, not both.");
        }
        Double hoursSpent = hours(body, BOARD, "hoursSpent");
        check(hoursSpent == null || hoursSpent >= 0, BOARD, "hoursSpent");
        Double addHours = hours(body, BOARD, "addHours");
        check(addHours == null || addHours > 0, BOARD, "addHours");
        JsonNode assignee = body.path("assignee");
        check(assignee.isMissingNode() || assignee.isNull() || assignee.isString(), BOARD, "assignee");
        JsonNode firstBlood = body.path("firstBlood");
        check(firstBlood.isMissingNode() || firstBlood.isBoolean(), BOARD, "firstBlood");
        JsonNode name = body.path("name");
        check(name.isMissingNode() || name.isString(), DETAILS, "name");
        JsonNode points = body.path("points");
        check(points.isMissingNode() || points.isIntegralNumber() && points.canConvertToInt(), DETAILS, "points");
        JsonNode link = body.path("link");
        check(link.isMissingNode() || link.isNull() || link.isString(), DETAILS, "link");
        JsonNode flag = body.path("flag");
        check(flag.isMissingNode() || flag.isNull()
                || flag.isString() && Challenge.trimFlag(flag.stringValue()).length() <= Challenge.MAX_FLAG_LENGTH,
                BOARD, "flag");
        // The page's field drops a line break, Copy keeps it and the write-up makes it a space. Only asked
        // here, not of a loaded or imported file: a hub must always be able to load its own file.
        if (flag.isString() && Challenge.trimFlag(flag.stringValue()).chars().anyMatch(Character::isISOControl)) {
            throw new IllegalArgumentException("A flag must be one line of text.");
        }
        JsonNode expectedFlag = body.path("expectedFlag");
        if (body.has("expectedFlag") && !body.has("flag")) {
            throw new IllegalArgumentException("Send expectedFlag only together with flag.");
        }
        // No length or line limit: it is only compared, and a loaded flag may have a line break.
        if (!(expectedFlag.isMissingNode() || expectedFlag.isNull() || expectedFlag.isString())) {
            throw new IllegalArgumentException("Expected flag must be the flag you last saw, or null.");
        }
        return new ChallengePatch(choice(body, Status.class, BOARD, "status"), body.has("assignee"),
                assignee.isString() ? assignee.stringValue() : null, hoursSpent, addHours,
                firstBlood.isBoolean() ? firstBlood.booleanValue() : null,
                name.isString() ? name.stringValue() : null, choice(body, Category.class, DETAILS, "category"),
                points.isMissingNode() ? null : points.intValue(), hours(body, DETAILS, "estimateHours"),
                body.has("link"), link.isString() ? link.stringValue() : null, body.has("flag"),
                flag.isString() ? flag.stringValue() : null, body.has("expectedFlag"),
                expectedFlag.isString() ? expectedFlag.stringValue() : null);
    }

    /** What every partial update asks of its body, whatever the fields are. */
    public static void checkShape(JsonNode body, Set<String> fields) {
        if (!body.isObject()) {
            throw new IllegalArgumentException("The request body does not have the expected shape.");
        }
        if (body.isEmpty()) {
            throw new IllegalArgumentException("Send at least one field to change.");
        }
        for (String name : body.propertyNames()) {
            if (!fields.contains(name)) {
                throw new IllegalArgumentException("Unknown field \"" + name + "\".");
            }
        }
    }

    public boolean changesBoard() {
        return status != null || setsAssignee || hoursSpent != null || addHours != null || firstBlood != null;
    }

    public boolean changesDetails() {
        return name != null || category != null || points != null || estimateHours != null || setsLink;
    }

    /** The full details this means for the challenge as it is stored now; their limits are not checked yet. */
    public ChallengeDetails detailsOn(Challenge current) {
        return new ChallengeDetails(name != null ? name : current.name(),
                category != null ? category : current.category(), points != null ? points : current.points(),
                estimateHours != null ? estimateHours : current.estimateHours(), setsLink ? link : current.link());
    }

    /** The full update this means for the challenge as it is stored now. */
    public ChallengeUpdate on(Challenge current) {
        Status newStatus = status != null ? status : current.status();
        // Picking somebody for an open challenge starts it: an open one belongs to nobody. Decided
        // here and not by the page, whose copy may still say open after a teammate solved it.
        if (status == null && assignee != null && newStatus == Status.OPEN) {
            newStatus = Status.IN_PROGRESS;
        }
        double hours = hoursSpent != null ? hoursSpent : current.hoursSpent();
        if (addHours != null) {
            // Two decimals, like the page rounds the time of a timer.
            hours = Math.round((hours + addHours) * 100) / 100.0;
        }
        return new ChallengeUpdate(newStatus, setsAssignee ? assignee : current.assignee(), hours,
                firstBlood != null ? firstBlood : current.firstBlood());
    }

    private static <E extends Enum<E>> E choice(JsonNode body, Class<E> type, String group, String field) {
        if (!body.has(field)) {
            return null;
        }
        try {
            return Enum.valueOf(type, body.path(field).asString(""));
        } catch (IllegalArgumentException e) {
            throw wrong(group, field);
        }
    }

    private static Double hours(JsonNode body, String group, String field) {
        JsonNode value = body.path(field);
        check(value.isMissingNode() || value.isNumber(), group, field);
        // A number too big for a double counts as infinite, which is over the limit.
        return value.isNumber() ? value.asDouble(Double.POSITIVE_INFINITY) : null;
    }

    private static void check(boolean good, String group, String field) {
        if (!good) {
            throw wrong(group, field);
        }
    }

    private static IllegalArgumentException wrong(String group, String field) {
        return new IllegalArgumentException(ApiErrors.fieldText(group, field));
    }
}
