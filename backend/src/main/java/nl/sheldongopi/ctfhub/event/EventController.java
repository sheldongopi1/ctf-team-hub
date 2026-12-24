package nl.sheldongopi.ctfhub.event;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import jakarta.validation.Valid;
import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.capacity.Capacity;
import nl.sheldongopi.ctfhub.capacity.CapacityService;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengeUpdate;
import nl.sheldongopi.ctfhub.challenge.Note;
import nl.sheldongopi.ctfhub.challenge.NoteDetails;
import nl.sheldongopi.ctfhub.challenge.NoteText;
import nl.sheldongopi.ctfhub.game.Game;
import nl.sheldongopi.ctfhub.game.GameService;
import nl.sheldongopi.ctfhub.progress.Progress;
import nl.sheldongopi.ctfhub.progress.ProgressService;

/** REST endpoints for the event board. */
@RestController
@RequestMapping("/api")
public class EventController {

    private final EventStore store;
    private final CapacityService capacityService;
    private final ProgressService progressService;
    private final GameService gameService;

    public EventController(EventStore store, CapacityService capacityService, ProgressService progressService,
            GameService gameService) {
        this.store = store;
        this.capacityService = capacityService;
        this.progressService = progressService;
        this.gameService = gameService;
    }

    @GetMapping("/events")
    public List<CtfEvent> events() {
        return store.events();
    }

    @GetMapping("/players")
    public List<Player> players() {
        return store.players();
    }

    @GetMapping("/events/{eventId}/challenges")
    public List<Challenge> challenges(@PathVariable long eventId) {
        requireEvent(eventId);
        return store.challenges(eventId);
    }

    @GetMapping("/events/{eventId}/capacity")
    public Capacity capacity(@PathVariable long eventId) {
        requireEvent(eventId);
        return capacityService.forEvent(eventId);
    }

    @GetMapping("/events/{eventId}/progress")
    public Progress progress(@PathVariable long eventId) {
        return progressService.forEvent(eventId).orElseThrow(() -> unknown("Event", eventId));
    }

    @GetMapping("/events/{eventId}/game")
    public Game game(@PathVariable long eventId) {
        requireEvent(eventId);
        return gameService.forEvent(eventId);
    }

    @GetMapping("/events/{eventId}/activity")
    public List<Activity> activity(@PathVariable long eventId) {
        requireEvent(eventId);
        return store.activity(eventId).stream().limit(EventStore.FEED_SIZE).toList();
    }

    @GetMapping("/events/{eventId}/notes")
    public Map<Long, String> notes(@PathVariable long eventId) {
        requireEvent(eventId);
        return store.notes(eventId);
    }

    /** Apart from the plain notes, so their readers keep the shape they know. */
    @GetMapping("/events/{eventId}/notes/details")
    public Map<Long, NoteDetails> noteDetails(@PathVariable long eventId) {
        requireEvent(eventId);
        return store.noteDetails(eventId);
    }

    private void requireEvent(long eventId) {
        if (store.event(eventId).isEmpty()) {
            throw unknown("Event", eventId);
        }
    }

    /** A 404 that names what was asked for, so the UI can show it. */
    private static ResponseStatusException unknown(String kind, Object id) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "%s %s does not exist.".formatted(kind, id));
    }

    @PutMapping("/challenges/{challengeId}")
    public Challenge update(@PathVariable long challengeId, @Valid @RequestBody ChallengeUpdate update) {
        return store.update(challengeId, update)
                .orElseThrow(() -> unknown("Challenge", challengeId));
    }

    @PutMapping("/challenges/{challengeId}/notes")
    public Note setNote(@PathVariable long challengeId, @Valid @RequestBody NoteText note) {
        return store.setNote(challengeId, note.text(), note.author())
                .orElseThrow(() -> unknown("Challenge", challengeId));
    }

    // Admin mode. There is no login, so anyone who can reach the API can call these.

    @PostMapping("/events")
    @ResponseStatus(HttpStatus.CREATED)
    public CtfEvent addEvent(@Valid @RequestBody EventDetails details) {
        return store.addEvent(details);
    }

    @PutMapping("/events/{eventId}")
    public CtfEvent editEvent(@PathVariable long eventId, @Valid @RequestBody EventDetails details) {
        return store.editEvent(eventId, details)
                .orElseThrow(() -> unknown("Event", eventId));
    }

    @DeleteMapping("/events/{eventId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteEvent(@PathVariable long eventId) {
        if (!store.deleteEvent(eventId)) {
            throw unknown("Event", eventId);
        }
    }

    @PostMapping("/events/{eventId}/challenges")
    @ResponseStatus(HttpStatus.CREATED)
    public Challenge add(@PathVariable long eventId, @Valid @RequestBody ChallengeDetails details) {
        return store.add(eventId, details)
                .orElseThrow(() -> unknown("Event", eventId));
    }

    @PutMapping("/challenges/{challengeId}/details")
    public Challenge edit(@PathVariable long challengeId, @Valid @RequestBody ChallengeDetails details) {
        return store.edit(challengeId, details)
                .orElseThrow(() -> unknown("Challenge", challengeId));
    }

    @DeleteMapping("/challenges/{challengeId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable long challengeId) {
        if (!store.delete(challengeId)) {
            throw unknown("Challenge", challengeId);
        }
    }

    @PutMapping("/players/{name}")
    public Player setAvailableHours(@PathVariable String name, @Valid @RequestBody PlayerHours hours) {
        return store.setAvailableHours(name, hours.availableHours())
                .orElseThrow(() -> unknown("Player", name));
    }

    @GetMapping("/state")
    public HubState state() {
        return store.exportState();
    }

    @PutMapping("/state")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void loadState(@RequestBody HubState state) {
        // The store fails on an empty entry with a NullPointerException, which would be a 500.
        if (hasGap(state.events()) || hasGap(state.players()) || hasGap(state.challenges())
                || hasGap(state.activities()) || state.notes() != null && hasGap(state.notes().values())) {
            throw new IllegalArgumentException("The file is damaged: an entry misses a field.");
        }
        store.importState(state);
    }

    private static boolean hasGap(Collection<?> entries) {
        return entries != null && entries.stream().anyMatch(Objects::isNull);
    }
}
