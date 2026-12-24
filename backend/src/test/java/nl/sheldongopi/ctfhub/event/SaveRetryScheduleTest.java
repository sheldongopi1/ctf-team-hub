package nl.sheldongopi.ctfhub.event;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.scheduling.config.ScheduledTaskHolder;

/** Without the scheduling switched on, the retry would silently never run. */
@SpringBootTest
class SaveRetryScheduleTest {

    @Autowired
    ScheduledTaskHolder scheduler;

    @Test
    void theRetryIsScheduled() {
        assertThat(scheduler.getScheduledTasks()).anySatisfy(t -> assertThat(t.toString()).contains("retrySave"));
    }
}
