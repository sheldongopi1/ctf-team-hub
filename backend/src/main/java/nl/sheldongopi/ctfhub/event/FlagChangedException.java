package nl.sheldongopi.ctfhub.event;

/** Another flag is there than the one the caller last saw; it is still there. */
public class FlagChangedException extends RuntimeException {

    private final transient String current;

    FlagChangedException(String current) {
        // Never the flag in the message: that ends up in logs.
        super("Another flag was saved for this challenge.");
        this.current = current;
    }

    /** @return null when the challenge has no flag now */
    public String current() {
        return current;
    }
}
