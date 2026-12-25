package nl.sheldongopi.ctfhub.event;

/** Another message was pinned than the one the caller last saw; it is still there. */
public class PinChangedException extends RuntimeException {

    private final transient Pin current;

    PinChangedException(Pin current) {
        super("%s pinned something else meanwhile, so nothing was changed."
                .formatted(current.author() == null ? "Somebody" : current.author()));
        this.current = current;
    }

    public Pin current() {
        return current;
    }
}
