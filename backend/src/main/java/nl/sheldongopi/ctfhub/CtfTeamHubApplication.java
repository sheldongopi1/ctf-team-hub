package nl.sheldongopi.ctfhub;

import java.time.Clock;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
public class CtfTeamHubApplication {

	public static void main(String[] args) {
		SpringApplication.run(CtfTeamHubApplication.class, args);
	}

	/** The clock is a bean so tests can replace it with a fixed time. */
	@Bean
	Clock clock() {
		return Clock.systemUTC();
	}

}
