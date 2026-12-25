package nl.sheldongopi.ctfhub.event;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import jakarta.validation.Valid;
import nl.sheldongopi.ctfhub.ApiErrors;
import nl.sheldongopi.ctfhub.activity.Activity;
import nl.sheldongopi.ctfhub.capacity.Capacity;
import nl.sheldongopi.ctfhub.capacity.CapacityService;
import nl.sheldongopi.ctfhub.challenge.Challenge;
import nl.sheldongopi.ctfhub.challenge.ChallengeDetails;
import nl.sheldongopi.ctfhub.challenge.ChallengePatch;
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

    static final int MAX_BULK = 50;

    private final EventStore store;
    private final CapacityService capacityService;
    private final ProgressService progressService;
    private final GameService gameService;
    private final JsonMapper mapper;

    public EventController(EventStore store, CapacityService capacityService, ProgressService progressService,
            GameService gameService, JsonMapper mapper) {
        this.store = store;
        this.capacityService = capacityService;
        this.progressService = progressService;
        this.gameService = gameService;
        this.mapper = mapper;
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

    /** Not cut to the feed size: a card shows everything the log still has about its challenge. */
    @GetMapping("/challenges/{challengeId}/activity")
    public List<Activity> challengeActivity(@PathVariable long challengeId) {
        return store.challengeActivity(challengeId)
                .orElseThrow(() -> unknown("Challenge", challengeId));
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

    /** 204 when nothing is pinned. */
    @GetMapping("/events/{eventId}/pin")
    public ResponseEntity<Pin> pin(@PathVariable long eventId) {
        requireEvent(eventId);
        return pinned(store.pin(eventId));
    }

    @PutMapping("/events/{eventId}/pin")
    public ResponseEntity<Pin> setPin(@PathVariable long eventId, @Valid @RequestBody PinText pin) {
        requireEvent(eventId);
        return pinned(store.setPin(eventId, pin));
    }

    private static ResponseEntity<Pin> pinned(Optional<Pin> pin) {
        return pin.map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.noContent().build());
    }

    /** Challenge id to the running work timer of that challenge. */
    @GetMapping("/events/{eventId}/timers")
    public Map<Long, Timer> timers(@PathVariable long eventId) {
        requireEvent(eventId);
        return store.timers(eventId);
    }

    /** Answers with the running timer, which is an earlier one when there was one. */
    @PutMapping("/challenges/{challengeId}/timer")
    public Timer startTimer(@PathVariable long challengeId, @RequestBody TimerStart start) {
        return store.startTimer(challengeId, start.player(), start.startedAt())
                .orElseThrow(() -> unknown("Challenge", challengeId));
    }

    /**
     * With {@code count} the time goes to the hours in the same step, and the answer is a
     * {@link StoppedTimer}. Without it the answer is the timer, or 204 when none ran, and its time
     * is dropped or added by the caller.
     */
    @DeleteMapping("/challenges/{challengeId}/timer")
    public ResponseEntity<?> stopTimer(@PathVariable long challengeId,
            @RequestParam(defaultValue = "false") boolean count,
            @RequestParam(defaultValue = "false") boolean solve,
            @RequestParam(required = false) Double maxHours) {
        if (count) {
            return ResponseEntity.ok(store.countTimer(challengeId, solve, maxHours)
                    .orElseThrow(() -> unknown("Challenge", challengeId)));
        }
        if (!store.hasChallenge(challengeId)) {
            throw unknown("Challenge", challengeId);
        }
        return store.stopTimer(challengeId)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.noContent().build());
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

    /** Changes only the fields in the body; what the page uses, so teammates do not undo each other. */
    @PatchMapping("/challenges/{challengeId}")
    public Challenge patch(@PathVariable long challengeId, @RequestBody JsonNode changes) {
        return store.patch(challengeId, ChallengePatch.from(changes))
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

    /** Changes only the fields in the body; what the page uses, so two admins do not undo each other. */
    @PatchMapping("/events/{eventId}")
    public CtfEvent patchEvent(@PathVariable long eventId, @RequestBody JsonNode changes) {
        return store.patchEvent(eventId, EventPatch.from(changes))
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

    /** All or nothing, for the start of a CTF. The entries arrive raw, so a wrong one can be named by its line. */
    @PostMapping("/events/{eventId}/challenges/bulk")
    @ResponseStatus(HttpStatus.CREATED)
    public List<Challenge> addAll(@PathVariable long eventId, @RequestBody List<JsonNode> entries) {
        if (entries.isEmpty() || entries.size() > MAX_BULK) {
            throw new IllegalArgumentException("Send 1 to %d challenges at a time.".formatted(MAX_BULK));
        }
        List<EventStore.BulkLine> lines = entries.stream()
                .map(entry -> new EventStore.BulkLine(entry.path("name").asString("").strip(), () -> read(entry)))
                .toList();
        return store.addAll(eventId, lines)
                .orElseThrow(() -> unknown("Event", eventId));
    }

    /** Gives a value of the wrong type the same text as the single endpoint gives it. */
    private ChallengeDetails read(JsonNode entry) {
        if (!entry.isObject()) {
            throw new IllegalArgumentException("This is not a challenge.");
        }
        try {
            return mapper.treeToValue(entry, ChallengeDetails.class);
        } catch (JacksonException e) {
            String field = e.getPath().isEmpty() ? null : e.getPath().getFirst().getPropertyName();
            String text = field == null ? "This is not a challenge." : ApiErrors.fieldText("challengeDetails", field);
            throw new IllegalArgumentException(text);
        }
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

    @PostMapping("/players")
    @ResponseStatus(HttpStatus.CREATED)
    public Player addPlayer(@Valid @RequestBody NewPlayer player) {
        return store.addPlayer(player.name(), player.availableHours());
    }

    @PostMapping("/players/{name}/rename")
    public Player renamePlayer(@PathVariable String name, @Valid @RequestBody PlayerName newName) {
        return store.renamePlayer(name, newName.name())
                .orElseThrow(() -> unknown("Player", name));
    }

    /** Answers with what changed on the board, so the page can tell the admin. */
    @DeleteMapping("/players/{name}")
    public PlayerRemoval removePlayer(@PathVariable String name) {
        return store.removePlayer(name)
                .orElseThrow(() -> unknown("Player", name));
    }

    @GetMapping("/state")
    public HubState state() {
        return store.exportState();
    }

    @GetMapping("/state/status")
    public StateStatus stateStatus() {
        return store.stateStatus();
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
