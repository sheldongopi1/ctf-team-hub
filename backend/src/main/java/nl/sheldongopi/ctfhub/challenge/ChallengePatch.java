package nl.sheldongopi.ctfhub.challenge;

import java.util.Set;

import nl.sheldongopi.ctfhub.ApiErrors;
import nl.sheldongopi.ctfhub.challenge.Challenge.Status;
import tools.jackson.databind.JsonNode;

/**
 * Only the fields that somebody changed, so a page with an old copy of the card cannot put old
 * values back in the others. Null means "not sent"; {@code setsAssignee} is there because a null
 * assignee can also mean "nobody".
 *
 * @param addHours hours to put on top of the stored ones; never together with hoursSpent
 */
public record ChallengePatch(Status status, boolean setsAssignee, String assignee, Double hoursSpent,
        Double addHours, Boolean firstBlood) {

    private static final Set<String> FIELDS = Set.of("status", "assignee", "hoursSpent", "addHours", "firstBlood");

    /**
     * Read by hand: bound to a record, a field that is left out would look the same as a null.
     *
     * @throws IllegalArgumentException when the body has a wrong, unknown or no field
     */
    public static ChallengePatch from(JsonNode body) {
        if (!body.isObject()) {
            throw new IllegalArgumentException("The request body does not have the expected shape.");
        }
        if (body.isEmpty()) {
            throw new IllegalArgumentException("Send at least one field to change.");
        }
        for (String name : body.propertyNames()) {
            if (!FIELDS.contains(name)) {
                throw new IllegalArgumentException("Unknown field \"" + name + "\".");
            }
        }
        if (body.has("hoursSpent") && body.has("addHours")) {
            throw new IllegalArgumentException("Send hoursSpent or addHours, not both.");
        }
        Double hoursSpent = hours(body, "hoursSpent");
        check(hoursSpent == null || hoursSpent >= 0, "hoursSpent");
        Double addHours = hours(body, "addHours");
        check(addHours == null || addHours > 0, "addHours");
        JsonNode assignee = body.path("assignee");
        check(assignee.isMissingNode() || assignee.isNull() || assignee.isString(), "assignee");
        JsonNode firstBlood = body.path("firstBlood");
        check(firstBlood.isMissingNode() || firstBlood.isBoolean(), "firstBlood");
        return new ChallengePatch(status(body), body.has("assignee"),
                assignee.isString() ? assignee.stringValue() : null, hoursSpent, addHours,
                firstBlood.isBoolean() ? firstBlood.booleanValue() : null);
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

    private static Status status(JsonNode body) {
        if (!body.has("status")) {
            return null;
        }
        try {
            return Status.valueOf(body.path("status").asString(""));
        } catch (IllegalArgumentException e) {
            throw wrong("status");
        }
    }

    private static Double hours(JsonNode body, String field) {
        JsonNode value = body.path(field);
        check(value.isMissingNode() || value.isNumber(), field);
        // A number too big for a double counts as infinite, which is over the limit.
        return value.isNumber() ? value.asDouble(Double.POSITIVE_INFINITY) : null;
    }

    private static void check(boolean good, String field) {
        if (!good) {
            throw wrong(field);
        }
    }

    private static IllegalArgumentException wrong(String field) {
        return new IllegalArgumentException(ApiErrors.fieldText("challengeUpdate", field));
    }
}
