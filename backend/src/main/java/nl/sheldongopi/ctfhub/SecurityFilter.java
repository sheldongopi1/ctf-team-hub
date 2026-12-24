package nl.sheldongopi.ctfhub;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerExceptionResolver;

import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;

/** Sets the security headers on every response and refuses a request body that is too large. */
@Component
public class SecurityFilter implements Filter {

    /** Far above 50 pasted challenges or the state file of a few events. */
    public static final int MAX_BODY_BYTES = 1024 * 1024;

    static final String CONTENT_SECURITY_POLICY = String.join("; ",
            // Everything not named below (images, fonts, API calls) only from the hub itself.
            "default-src 'self'",
            // The hash allows the one inline script the Angular build adds to load the stylesheet.
            // It changes if that script changes; then the page shows with only part of its styling.
            "script-src 'self' 'sha256-LMY6wYoFV9I4wWzxaq1N/dTpl4iurQktw706UCHK3vM='",
            // Angular adds component styles as <style> elements, and the build inlines one too.
            "style-src 'self' 'unsafe-inline'",
            // No plugins.
            "object-src 'none'",
            // An injected <base> cannot move the relative addresses elsewhere.
            "base-uri 'self'",
            // A form can only send to the hub.
            "form-action 'self'",
            // No other site can put the hub in a frame.
            "frame-ancestors 'none'");

    private final HandlerExceptionResolver errors;

    public SecurityFilter(@Qualifier("handlerExceptionResolver") HandlerExceptionResolver errors) {
        this.errors = errors;
    }

    @Override
    public void doFilter(ServletRequest servletRequest, ServletResponse servletResponse, FilterChain chain)
            throws IOException, ServletException {
        HttpServletRequest request = (HttpServletRequest) servletRequest;
        HttpServletResponse response = (HttpServletResponse) servletResponse;

        // Set before the request is handled, so error answers carry them too.
        response.setHeader("Content-Security-Policy", CONTENT_SECURITY_POLICY);
        response.setHeader("X-Content-Type-Options", "nosniff");
        response.setHeader("X-Frame-Options", "DENY");
        response.setHeader("Referrer-Policy", "no-referrer");
        response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        if (request.getRequestURI().startsWith(request.getContextPath() + "/api/")) {
            response.setHeader("Cache-Control", "no-store");
        }

        long length = request.getContentLengthLong();
        if (length > MAX_BODY_BYTES) {
            refuse(request, response);
            return;
        }
        // A chunked request does not say its length, so it is read here, never further than the limit.
        if (length < 0) {
            byte[] body = request.getInputStream().readNBytes(MAX_BODY_BYTES + 1);
            if (body.length > MAX_BODY_BYTES) {
                refuse(request, response);
                return;
            }
            request = new ReadBody(request, body);
        }
        chain.doFilter(request, response);
    }

    /** Through the normal error handling, so the answer looks like every other error. */
    private void refuse(HttpServletRequest request, HttpServletResponse response) {
        errors.resolveException(request, response, null,
                new ResponseStatusException(HttpStatus.CONTENT_TOO_LARGE, ApiErrors.TOO_LARGE));
    }

    /** Hands out a body that was already read. */
    private static final class ReadBody extends HttpServletRequestWrapper {

        private final ServletInputStream stream;

        ReadBody(HttpServletRequest request, byte[] body) {
            super(request);
            ByteArrayInputStream bytes = new ByteArrayInputStream(body);
            stream = new ServletInputStream() {
                @Override
                public int read() {
                    return bytes.read();
                }

                @Override
                public int read(byte[] into, int offset, int count) {
                    return bytes.read(into, offset, count);
                }

                @Override
                public boolean isFinished() {
                    return bytes.available() == 0;
                }

                @Override
                public boolean isReady() {
                    return true;
                }

                @Override
                public void setReadListener(ReadListener listener) {
                    throw new IllegalStateException("The body is already read.");
                }
            };
        }

        @Override
        public ServletInputStream getInputStream() {
            return stream;
        }

        @Override
        public BufferedReader getReader() {
            String encoding = getCharacterEncoding();
            return new BufferedReader(new InputStreamReader(stream,
                    encoding == null ? StandardCharsets.UTF_8 : Charset.forName(encoding)));
        }
    }
}
