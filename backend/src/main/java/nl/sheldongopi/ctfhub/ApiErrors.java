package nl.sheldongopi.ctfhub;

import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.beans.TypeMismatchException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

import nl.sheldongopi.ctfhub.event.FlagChangedException;
import nl.sheldongopi.ctfhub.event.PinChangedException;
import nl.sheldongopi.ctfhub.event.TimerTooLongException;
import tools.jackson.core.JacksonException;
import tools.jackson.core.exc.StreamReadException;

/**
 * Turns every wrong request into a ProblemDetail whose "detail" the UI can show to a player. The
 * base class does the same for the other Spring errors, such as 404 and 405.
 */
@RestControllerAdvice
public class ApiErrors extends ResponseEntityExceptionHandler {

    private static final String PLAYER_NAME =
            "Give the player a name of 1 to 40 characters, without line breaks or slashes and not just dots.";

    // Keyed by request body and field, so one text covers a missing, wrong and out of range value.
    private static final Map<String, String> FIELDS = Map.ofEntries(
            Map.entry("eventDetails.name", "Give the event a name of at most 60 characters."),
            Map.entry("eventDetails.start", "Give the event a valid start time."),
            Map.entry("eventDetails.end", "Give the event a valid end time."),
            Map.entry("challengeDetails.name", "Give the challenge a name of at most 80 characters."),
            Map.entry("challengeDetails.category",
                    "Pick a category: WEB, CRYPTO, PWN, REVERSING, FORENSICS or MISC."),
            Map.entry("challengeDetails.points", "Points must be a number from 1 to 1000."),
            Map.entry("challengeDetails.estimateHours", "The estimate must be more than 0 and at most 48 hours."),
            Map.entry("challengeDetails.link", "Link must start with http:// or https://."),
            Map.entry("challengeUpdate.status", "Pick a status: OPEN, IN_PROGRESS, STUCK or SOLVED."),
            Map.entry("challengeUpdate.hoursSpent", "Hours spent must be a number from 0 to 1000."),
            Map.entry("challengeUpdate.addHours", "Hours to add must be a number above 0."),
            Map.entry("challengeUpdate.firstBlood", "First blood must be true or false."),
            Map.entry("challengeUpdate.flag", "A flag must be text of at most 200 characters."),
            Map.entry("playerHours.availableHours", "Available hours must be a number from 0 to 48."),
            Map.entry("newPlayer.name", PLAYER_NAME),
            Map.entry("newPlayer.availableHours", "Available hours must be a number from 0 to 48."),
            Map.entry("playerName.name", PLAYER_NAME),
            Map.entry("noteText.text", "A note must be text of at most 2000 characters."),
            Map.entry("pinText.text", "A pinned message must be text of at most 280 characters."),
            Map.entry("pinText.expected", "Expected must be the time of the pinned message you last saw."),
            Map.entry("question.question", "Ask a question of at most 500 characters."),
            Map.entry("question.asker", "Pick a player of the team as \"I am\", or leave it empty."),
            // Only a loaded file can bring these in.
            Map.entry("player.name", "A player name has at most 40 characters."),
            Map.entry("activity.challengeName", "The log entry is too long."),
            Map.entry("activity.player", "The log entry is too long."),
            Map.entry("activity.text", "The log entry is too long."),
            Map.entry("activity.actor", "The log entry is too long."));

    static final String TOO_LARGE = "This is too large: send at most 1 MB.";

    /** Also for a value that does not arrive as a request of its own, such as one from a loaded file. */
    public static String fieldText(String body, String field) {
        return FIELDS.getOrDefault(body + "." + field, "Check the value of \"" + field + "\".");
    }

    /** A broken board rule becomes a 400 with the reason in "detail". */
    @ExceptionHandler(IllegalArgumentException.class)
    public ProblemDetail brokenRule(IllegalArgumentException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage());
    }

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(MethodArgumentNotValidException e,
            HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        String detail = e.getBindingResult().getFieldErrors().stream()
                .map(error -> fieldText(error.getObjectName(), error.getField()))
                .distinct()
                .sorted()
                .collect(Collectors.joining(" "));
        return answer(e, detail, headers, status, request);
    }

    @Override
    protected ResponseEntity<Object> handleHttpMessageNotReadable(HttpMessageNotReadableException e,
            HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        return answer(e, unreadable(e.getCause()), headers, status, request);
    }

    /** The body carries the hours, so the page can ask whether all of them may be counted. */
    @ExceptionHandler(TimerTooLongException.class)
    public ProblemDetail timerTooLong(TimerTooLongException e) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
        problem.setProperty("elapsedHours", e.elapsedHours());
        return problem;
    }

    /** The body carries the message that is there now, so the page can show it. */
    @ExceptionHandler(PinChangedException.class)
    public ProblemDetail pinChanged(PinChangedException e) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
        problem.setProperty("pin", e.current());
        return problem;
    }

    /** The body carries the flag that is there now, so the page can show it. */
    @ExceptionHandler(FlagChangedException.class)
    public ProblemDetail flagChanged(FlagChangedException e) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
        problem.setProperty("flag", e.current());
        return problem;
    }

    /** What is converted is a path id, which is always a number, or a request parameter. */
    @Override
    protected ResponseEntity<Object> handleTypeMismatch(TypeMismatchException e, HttpHeaders headers,
            HttpStatusCode status, WebRequest request) {
        if (e instanceof MethodArgumentTypeMismatchException wrong
                && wrong.getParameter().hasParameterAnnotation(RequestParam.class)) {
            return answer(e, "Check the value of \"" + wrong.getName() + "\".", headers, status, request);
        }
        return answer(e, "The id in the address must be a whole number, not \"" + e.getValue() + "\".", headers,
                status, request);
    }

    private ResponseEntity<Object> answer(Exception e, String detail, HttpHeaders headers, HttpStatusCode status,
            WebRequest request) {
        return handleExceptionInternal(e, ProblemDetail.forStatusAndDetail(status, detail), headers, status, request);
    }

    /** Says what is wrong with a body, without the Java names that the parser puts in its message. */
    private static String unreadable(Throwable cause) {
        if (cause == null) {
            return "The request has no body.";
        }
        if (cause instanceof StreamReadException) {
            return "The request body is not valid JSON.";
        }
        if (!(cause instanceof JacksonException e) || e.getPath().isEmpty()) {
            return "The request body does not have the expected shape.";
        }
        StringBuilder path = new StringBuilder();
        for (JacksonException.Reference step : e.getPath()) {
            if (step.getPropertyName() == null) {
                path.append('[').append(step.getIndex()).append(']');
            } else {
                path.append(path.isEmpty() ? "" : ".").append(step.getPropertyName());
            }
        }
        JacksonException.Reference first = e.getPath().getFirst();
        if (first.from() == null) {
            // The parser did not say which body it was reading; the path alone still helps.
            return "Check the value of \"" + path + "\".";
        }
        Class<?> body = first.from() instanceof Class<?> type ? type : first.from().getClass();
        String known = FIELDS.get(Character.toLowerCase(body.getSimpleName().charAt(0))
                + body.getSimpleName().substring(1) + "." + path);
        return known != null ? known : "Check the value of \"" + path + "\".";
    }
}
