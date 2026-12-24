package nl.sheldongopi.ctfhub.activity;

import java.nio.charset.StandardCharsets;

import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.util.UriUtils;

/**
 * The request header in which the page says who "I am", so the activity log can name who made a
 * change. Anybody can set it, so it is only a label: never decide on it what somebody may do.
 */
public final class ActorHeader {

    /** The value is percent-encoded UTF-8, because a header cannot safely hold a name like "René". */
    public static final String NAME = "X-Hub-Player";

    private ActorHeader() {
    }

    /**
     * Reads the request that this thread is handling. Spring binds it to the thread and takes it
     * off again in a finally, so requests cannot see each other's name.
     *
     * @return the name as it was sent, not checked; null without a request or a readable header
     */
    public static String read() {
        if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes current)) {
            return null;
        }
        String value = current.getRequest().getHeader(NAME);
        try {
            return value == null || value.isBlank() ? null : UriUtils.decode(value, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException e) {
            // A garbled header must not make the change itself fail.
            return null;
        }
    }
}
