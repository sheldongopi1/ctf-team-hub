package nl.sheldongopi.ctfhub.event;

/** The timer ran longer than the caller wants to count without asking; it is still running. */
public class TimerTooLongException extends RuntimeException {

    private final double elapsedHours;

    TimerTooLongException(double elapsedHours) {
        super("This timer ran longer than maxHours, so it was not stopped.");
        this.elapsedHours = elapsedHours;
    }

    public double elapsedHours() {
        return elapsedHours;
    }
}
