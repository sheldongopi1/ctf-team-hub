package nl.sheldongopi.ctfhub.challenge;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.net.URI;
import java.net.URISyntaxException;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;

/**
 * An absolute http or https address, or null. The board shows it as a clickable link, so
 * anything a browser could run or read locally (javascript:, data:, file:) must not get in.
 */
@Target({ ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT })
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = WebLink.Check.class)
public @interface WebLink {

    int MAX_LENGTH = 300;

    String message() default "not a web link";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Check implements ConstraintValidator<WebLink, String> {

        @Override
        public boolean isValid(String value, ConstraintValidatorContext context) {
            return value == null || isWebLink(value);
        }

        private static boolean isWebLink(String value) {
            // Browsers strip or reinterpret some of these, so they can hide what a link really is.
            if (value.length() > MAX_LENGTH || value.codePoints().anyMatch(Check::isHidden)) {
                return false;
            }
            try {
                URI uri = new URI(value);
                String scheme = uri.getScheme();
                return ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))
                        && uri.getHost() != null
                        // "https://ctf.example.org@other.example" looks like one site and opens another.
                        && uri.getUserInfo() == null;
            } catch (URISyntaxException e) {
                return false;
            }
        }

        /** Whitespace, control and invisible formatting characters. */
        private static boolean isHidden(int c) {
            return Character.isWhitespace(c) || Character.isSpaceChar(c) || Character.isISOControl(c)
                    || Character.getType(c) == Character.FORMAT;
        }
    }
}
