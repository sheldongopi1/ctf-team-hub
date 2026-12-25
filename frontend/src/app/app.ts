import { Observable, Subscription, filter, finalize, forkJoin, of, switchMap } from 'rxjs';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivityPanel } from './activity-panel';
import { AdminPanel, BulkRequest, PlayerRequest } from './admin-panel';
import { AssistantPanel } from './assistant-panel';
import { AttentionPanel } from './attention-panel';
import {
  BoardFilter,
  BoardFilterBar,
  BoardSort,
  isCompact,
  NO_FILTER,
  isFiltering,
  matches,
  sorted,
  usableFilter,
} from './board-filter';
import { readView, writeView } from './board-filter-store';
import { readStored, removeStored, writeStored } from './browser-storage';
import { BurnupChart } from './burnup-chart';
import { historyByChallenge } from './card-history';
import { CapacityPanel } from './capacity-panel';
import { Celebration, ChallengeCard, NoteChange, STATUSES, formatNoteTime } from './challenge-card';
import { EventCountdown } from './event-countdown';
import { EventSummary } from './event-summary';
import { GameChanges, NO_CHANGES, gameChanges } from './game-changes';
import { GettingStarted, rememberWelcome, welcomeDismissed } from './getting-started';
import {
  Activity,
  AttentionItem,
  Capacity,
  Challenge,
  ChallengeDetails,
  ChallengePatch,
  CtfEvent,
  EventDetails,
  Game,
  HubService,
  NoteDetails,
  Pin,
  Plan,
  Player,
  Progress,
  Status,
  Timer,
  changedDetails,
  changedEvent,
} from './hub.service';
import { LeaderboardPanel } from './leaderboard-panel';
import { MyWorkPanel } from './my-work-panel';
import { PageNotice } from './page-notice';
import { PanelFailure } from './panel-failure';
import { PanelNav } from './panel-nav';
import { PanelSection } from './panel-section';
import { pickEvent } from './pick-event';
import { PinnedMessage } from './pinned-message';
import { PlanPanel } from './plan-panel';
import { SaveStatus } from './save-status';
import { SHORTCUT_HELP, shortcutFor } from './shortcuts';
import { UndoBar, changeSentence, undoPatch, withoutChange } from './undo-bar';
import {
  HOUR_MS,
  LONG_HOURS,
  confirmLongTimer,
  formatRunning,
  ranTooLong,
  solvedChange,
  takeOldTimers,
} from './work-timer';

const UNREACHABLE = 'Could not load the board. Is the backend running?';
const NOTES_FAILED =
  'Could not load the notes. The board still works; reload the page to try again.';
/** How often the board asks the backend for changes made by teammates. */
const REFRESH_MS = 10_000;
/** What a stop of a timer is for. `added` is what it has put on the hours so far. */
interface StopGoal {
  solve: boolean;
  refocus: boolean;
  added: number;
  /** Its place in the queue of the card, so a later solve knows what was asked in between. */
  send?: (card: Challenge) => void;
}

/** A flag that is typed but not saved. */
interface FlagDraft {
  text: string;
  /** The saved flag that was in view when typing started, or since the question; null for none. */
  seen: string | null;
  /** The server refused it, because a teammate changed the flag to `seen`: the card asks. */
  asked?: boolean;
}

/** How long the last change can be taken back, and how long "Undone." stays. */
const UNDO_MS = 15_000;
const UNDONE_MS = 4_000;
/** Browser storage keys for the two personal settings. There are no accounts yet. */
const ME_KEY = 'ctfhub.me';
const SHORTCUTS_KEY = 'ctfhub.shortcuts';
const ADMIN_KEY = 'ctfhub.admin';
const THEME_KEY = 'ctfhub.theme';
const PIN_CHANGED = 'Pinned message changed.';
const NO_EVENT_FOR_CHALLENGE = 'Add an event first: a challenge belongs to an event.';
/** What leaves the page when there is no event left; the admin panel's other forms stay. */
const EVENT_PARTS =
  '.skip-link, .event-picker, app-board-filter, .board, app-panel-nav, app-undo-bar, ' +
  'app-panel-section:not(#panel-admin), .event-edit-form, .pin-form';

/**
 * No answer at all, or a proxy in front saying the backend is away (the dev server answers 502).
 */
const isConnectionFailure = (response: HttpErrorResponse): boolean =>
  [0, 502, 503, 504].includes(response.status);

/** The panels with a request of their own, and how a failure message names each. */
const PANEL_NOUNS = {
  capacity: 'the capacity',
  progress: 'the progress',
  leaderboard: 'the leaderboard',
  activity: 'the activity',
  attention: 'the attention list',
  plan: 'the plan',
};
type PanelKey = keyof typeof PANEL_NOUNS;

@Component({
  selector: 'app-root',
  imports: [
    ActivityPanel,
    AdminPanel,
    AssistantPanel,
    AttentionPanel,
    BoardFilterBar,
    BurnupChart,
    CapacityPanel,
    ChallengeCard,
    DatePipe,
    EventCountdown,
    EventSummary,
    GettingStarted,
    LeaderboardPanel,
    MyWorkPanel,
    PageNotice,
    SaveStatus,
    PanelFailure,
    PanelNav,
    PanelSection,
    PinnedMessage,
    PlanPanel,
    UndoBar,
  ],
  styleUrl: './app.css',
  templateUrl: './app.html',
  // Listening on the document makes the shortcuts work wherever the focus is.
  host: {
    '(document:keydown)': 'onKey($event)',
    '(document:change)': 'settle($event.target)',
    '(document:pointerdown)': 'settle(null)',
    // Back on the tab: what is on screen can be hours old, so do not wait for the next round.
    '(document:visibilitychange)': 'refresh()',
    '(window:storage)': 'followMe()',
  },
})
export class App {
  private readonly hub = inject(HubService);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly assistant = viewChild(AssistantPanel);
  private readonly adminPanel = viewChild(AdminPanel);
  private readonly cards = viewChildren(ChallengeCard);
  /** The panels on the page right now, in page order. */
  protected readonly panels = viewChildren(PanelSection);

  protected readonly columns = STATUSES;
  protected readonly shortcutHelp = SHORTCUT_HELP;
  protected readonly events = signal<CtfEvent[]>([]);
  /** An empty list only means something once the server has sent it. */
  private readonly eventsKnown = signal(false);
  /** The hub answered and has no event at all: nothing is loading then. */
  protected readonly noEvent = computed(
    () => this.eventsKnown() && this.events().length === 0 && !this.unreachable(),
  );
  // toSignal subscribes to the HTTP call and gives the template a signal to read.
  protected readonly players = signal<Player[]>([]);
  /** Admin mode is a view, not security: there are no accounts, so anyone can switch it on. */
  protected readonly admin = signal(readStored('local', ADMIN_KEY) === 'on');
  /** Dark is the default look; a player can pick light for a bright room. */
  protected readonly light = signal(readStored('local', THEME_KEY) === 'light');
  /** The challenge the admin is editing; null while the admin form adds a new one. */
  protected readonly editing = signal<Challenge | null>(null);
  protected readonly selectedEventId = signal<number | null>(null);
  /** null while the challenges of the selected event are loading. */
  protected readonly challenges = signal<Challenge[] | null>(null);
  /** null until the capacity of the selected event has arrived. */
  protected readonly capacity = signal<Capacity | null>(null);
  protected readonly progress = signal<Progress | null>(null);
  protected readonly error = signal('');
  /** True when not even the events could be loaded, so there is nothing to show. */
  protected readonly unreachable = signal(false);
  /** True when the connection dropped while a board was on screen. */
  protected readonly offline = signal(false);
  /** When the board on screen was last loaded; tells how old it is while offline. */
  protected readonly lastLoaded = signal<Date | null>(null);

  /** Who is using this browser; used by the "assign to me" shortcut. */
  protected readonly me = signal(readStored('local', ME_KEY) ?? '');
  /** "I am", once it is known to be a player: the server refuses a question from anyone else. */
  protected readonly knownMe = computed(() =>
    this.players().some((p) => p.name === this.me()) ? this.me() : '',
  );
  protected readonly shortcutsOn = signal(readStored('local', SHORTCUTS_KEY) !== 'off');
  protected readonly helpOpen = signal(false);
  /** True while the Getting started card is on the page. */
  protected readonly welcome = signal(!welcomeDismissed());
  /** The card that was just solved, for a moment, so it can play its animation. */
  protected readonly celebration = signal<{ id: number; kind: Celebration } | null>(null);
  /** Read out by screen readers, so the celebration is not only visual. */
  protected readonly announcement = signal('');
  /** A warning that has to be seen, not only heard. One at a time: the newest wins. */
  protected readonly notice = signal('');
  /** Why the hub cannot save its data; null when nothing is wrong. */
  protected readonly saveError = signal<string | null>(null);
  /** What the visitor asked to see on the board, remembered per event. */
  private readonly chosenFilter = signal<BoardFilter>(NO_FILTER);
  protected readonly filter = computed(() =>
    usableFilter(this.chosenFilter(), this.players(), this.me()),
  );
  protected readonly filtering = computed(() => isFiltering(this.filter()));
  protected readonly compact = computed(() =>
    isCompact(this.filter(), this.challenges()?.length ?? 0),
  );
  protected readonly sort = signal<BoardSort>('BOARD');
  protected readonly shown = computed(() =>
    sorted(
      (this.challenges() ?? []).filter(
        // A half-typed flag keeps its card in view, or nobody would know that it is not saved.
        (c) => c.id in this.flagDrafts() || matches(c, this.filter(), this.me()),
      ),
      this.sort(),
    ),
  );
  /** XP, levels, badges and milestones of the selected event; null until loaded. */
  protected readonly game = signal<Game | null>(null);
  /** The pinned message; null when there is none, undefined until loaded. */
  protected readonly pin = signal<Pin | null | undefined>(undefined);
  /** Running work timers per challenge id, of everybody. */
  protected readonly timers = signal<Record<number, Timer>>({});
  /** Notes per challenge id. Missing means no note. */
  protected readonly notes = signal<Record<number, string>>({});
  /** Who wrote each note and when; null until loaded. */
  protected readonly noteDetails = signal<Record<number, NoteDetails> | null>(null);
  /** Note texts that were not saved, because the player did not want to overwrite a teammate. */
  protected readonly drafts = signal<Record<number, string>>({});
  /** Half-typed flags of rebuilt cards, and refused ones; gone once the user is done with them. */
  protected readonly flagDrafts = signal<Record<number, FlagDraft | undefined>>({});
  /**
   * Per challenge the last flag sent from here, and what could be in view until its answer came:
   * also an earlier own flag, when several were sent in a row. Text typed on top of one of those
   * replaces the own flag, not a teammate's.
   */
  private readonly ownFlags = new Map<
    number,
    { seen: ReadonlySet<string | null>; flag: string | null }
  >();
  /** Set once a note section was opened; only there the details show, so only then they load. */
  private noteDetailsWanted = false;
  /** Notes whose last save failed, with what the writer had seen; leaving the field retries. */
  private readonly unsavedNotes = signal<ReadonlyMap<number, Pick<NoteChange, 'seen'>>>(new Map());
  /** Per challenge: the number of the latest note save, so an older answer leaves its text alone. */
  private readonly noteSentAt = new Map<number, number>();
  /** The newest changes on the board; null until loaded. */
  protected readonly activities = signal<Activity[] | null>(null);
  /** The same entries per challenge id, for the history on each card. */
  protected readonly histories = computed(() => historyByChallenge(this.activities() ?? []));
  /** What the team should look at now; null until loaded. */
  protected readonly attention = signal<AttentionItem[] | null>(null);
  /** Who could take which open challenge; null until loaded. */
  protected readonly plan = signal<Plan | null>(null);
  /** Undefined when nobody is picked as "I am", or that player is unknown. */
  protected readonly myLine = computed(() =>
    this.capacity()?.players.find((line) => line.name === this.me()),
  );
  protected readonly panelNouns = PANEL_NOUNS;
  /** Panels whose last request was refused; each says so itself, so the others stay usable. */
  protected readonly failed = signal<ReadonlySet<PanelKey>>(new Set());
  /** True while a panel of the selected event has not arrived yet; a failed one is not on its way. */
  protected readonly numbersLoading = computed(
    () =>
      !this.noEvent() &&
      Object.entries({
        capacity: this.capacity(),
        progress: this.progress(),
        leaderboard: this.game(),
        activity: this.activities(),
        attention: this.attention(),
        plan: this.plan(),
      }).some(([key, data]) => data === null && !this.failed().has(key as PanelKey)),
  );
  /** What was just gained, for a few seconds, so the leaderboard can animate it. */
  protected readonly gameChanges = signal<GameChanges>(NO_CHANGES);
  /** Short messages about level-ups, badges and milestones. A milestone is the big one. */
  protected readonly toasts = signal<{ text: string; big: boolean }[]>([]);
  private toastTimer?: ReturnType<typeof setTimeout>;
  protected readonly levels = computed(() =>
    Object.fromEntries((this.game()?.leaderboard ?? []).map((score) => [score.name, score.level])),
  );
  private celebrationTimer?: ReturnType<typeof setTimeout>;
  /**
   * One step only. `before` is the card without the step; null when there is nothing left to undo.
   * `after` is the assignee the step gave the card, which the text can name; `change` undoes it.
   */
  protected readonly undoBar = signal<{
    text: string;
    before: Challenge | null;
    after?: string | null;
    change?: ChallengePatch;
  } | null>(null);
  private undoTimer?: ReturnType<typeof setTimeout>;
  private focusBeforeHelp: HTMLElement | null = null;

  protected readonly selectedEvent = computed(() =>
    this.events().find((e) => e.id === this.selectedEventId()),
  );

  /** Something a plan could be about, so an empty plan does not mean that nothing is open. */
  protected readonly openLeft = computed(() =>
    (this.challenges() ?? []).some((c) => c.status === 'OPEN' && c.assignee === null),
  );

  // computed re-runs only when the challenges signal changes.
  protected readonly score = computed(() =>
    (this.challenges() ?? [])
      .filter((c) => c.status === 'SOLVED')
      .reduce((sum, c) => sum + c.points, 0),
  );

  constructor() {
    // The theme is an attribute on <html>, so the variables in styles.css switch as one.
    effect(() => {
      document.documentElement.dataset['theme'] = this.light() ? 'light' : 'dark';
    });
    const timer = setInterval(() => this.refresh(), REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    this.hub.challengeMissing.pipe(takeUntilDestroyed()).subscribe((id) => {
      const challenge = this.challenges()?.find((c) => c.id === id);
      if (challenge) {
        this.dropChallenge(challenge);
      }
    });
    this.loadEvents();
  }

  /** Read out and shown; for what matters to sighted users too but is not an error. */
  private warn(text: string): void {
    this.announcement.set(text);
    this.notice.set(text);
  }

  /** Where the focus goes when its control disappears and nothing closer is left. */
  private parkFocus(): void {
    // The notices are sticky, so they are in view and nothing has to scroll.
    this.host.querySelector<HTMLElement>('.notices')?.focus({ preventScroll: true });
  }

  protected dismissError(): void {
    this.parkFocus();
    this.error.set('');
  }

  protected dismissNotice(): void {
    this.parkFocus();
    this.notice.set('');
  }

  private eventsAsked?: Subscription;

  /** Asks for the players and the events, and shows one event. */
  protected loadEvents(): void {
    // A second answer would no longer count as a fresh page, and jump to the first event.
    this.eventsAsked?.unsubscribe();
    this.hub.getPlayers().subscribe({
      next: (players) => {
        this.setPlayers(players);
        this.moveOldTimers();
      },
      error: () => this.error.set(UNREACHABLE),
    });
    this.eventsAsked = this.hub.getEvents().subscribe({
      next: (events) => {
        // "Try again" is about to go.
        if (document.activeElement?.classList.contains('retry')) {
          this.parkFocus();
        }
        this.unreachable.set(false);
        this.eventsKnown.set(true);
        this.events.set(events);
        if (events.length > 0) {
          // Only a fresh page looks for the live event; a loaded file starts at its first.
          const fresh = this.selectedEventId() === null;
          this.selectEvent((fresh ? pickEvent(events, Date.now())! : events[0]).id);
        } else if (this.selectedEventId() !== null) {
          this.showNoEvent();
        }
      },
      error: (response: HttpErrorResponse) => {
        if (this.events().length > 0) {
          this.loadFailed(response);
          return;
        }
        this.unreachable.set(true);
        this.announcement.set('Cannot reach the backend.');
      },
    });
  }

  private setPlayers(players: Player[]): void {
    this.players.set(players);
    // A loaded file can have other players. A remembered name that no longer exists
    // would show as "Not set" while "Only mine" and the shortcuts still used it.
    if (this.me() && !players.some((p) => p.name === this.me())) {
      this.me.set('');
      removeStored('local', ME_KEY);
    }
  }

  /** Takes over what was changed to the team in another tab or browser. */
  private refreshPlayers(): void {
    const known = this.players();
    this.hub.getPlayers().subscribe({
      next: (players) => {
        // An answer from before a change made here is old news, and one that overtakes
        // that change would call the renamed "I am" gone. Nor may it replace the options
        // of a select that was opened meanwhile. The next refresh asks again.
        if (this.players() !== known || this.changingTeam || this.fieldFocused()) {
          return;
        }
        // The backend sends the same list in the same order while nothing changed.
        if (JSON.stringify(players) === JSON.stringify(known)) {
          return;
        }
        const me = this.me();
        this.setPlayers(players);
        if (me && !this.me()) {
          this.warn(`${me} is no longer a player, so "I am" was reset.`);
        }
        const bar = this.undoBar();
        const named = [bar?.before?.assignee, bar?.after];
        if (named.some((name) => name && !players.some((p) => p.name === name))) {
          this.leaveUndoBar();
        }
      },
      // Silent: the list stays as it was, and the board reports a backend that is away.
      error: () => {},
    });
  }

  /** A select that was just used: it keeps the focus, but it is closed and its value is sent. */
  private settledSelect: Element | null = null;

  protected settle(used: EventTarget | null): void {
    this.settledSelect = used instanceof HTMLSelectElement ? used : null;
  }

  /** Whether a refresh could disturb what somebody is typing or picking. */
  private fieldFocused(): boolean {
    const field = document.activeElement;
    // Nothing is half-typed in these, and they can keep the focus for hours.
    if (field === this.settledSelect || field?.matches('[type=checkbox]')) {
      return false;
    }
    return ['INPUT', 'SELECT', 'TEXTAREA'].includes(field?.tagName ?? '');
  }

  /** Numbers the questions and the accepted changes, so the order they were made in is known. */
  private clock = 0;
  /** Per kind and event: the number of the question whose answer is on screen. */
  private readonly shownAt = new Map<string, number>();
  /** Per kind and event: the number of the last change made here. */
  private readonly changedAt = new Map<string, number>();

  private markChanged(kind: string, eventId: number | null): void {
    this.changedAt.set(`${kind} ${eventId}`, ++this.clock);
  }

  /**
   * Answers can overtake each other. One that is older than what is on screen is dropped; one
   * that was asked for before a change made here could undo it on screen, so it is asked again.
   */
  private latest<T>(kind: string, eventId: number, request: Observable<T>): Observable<T> {
    const key = `${kind} ${eventId}`;
    const asked = ++this.clock;
    return request.pipe(
      filter(() => asked > (this.shownAt.get(key) ?? 0)),
      switchMap((answer) => {
        if (asked < (this.changedAt.get(key) ?? 0)) {
          return this.latest(kind, eventId, request);
        }
        this.shownAt.set(key, asked);
        return of(answer);
      }),
    );
  }

  /**
   * Loads the board again without clearing it, so a teammate's change shows up by itself.
   * It waits while the tab is hidden, and while a field has the focus, so it never
   * replaces a value somebody is typing.
   */
  refresh(): void {
    // Nothing is on screen yet, so there is nothing a retry could overwrite.
    if (this.unreachable()) {
      if (!document.hidden) {
        this.loadEvents();
      }
      return;
    }
    if (document.hidden || this.fieldFocused()) {
      return;
    }
    const eventId = this.selectedEventId();
    // Without any event there is no board, but one can still be added elsewhere.
    if (eventId !== null) {
      this.reload(eventId);
      this.refreshPlayers();
    }
    this.refreshEvents();
  }

  /** The admin's own changes to the events that wait for the server. */
  private changingEvents = 0;

  /** Takes over events that were added, changed or deleted in another tab or browser. */
  private refreshEvents(): Subscription | undefined {
    // The page's own load is on its way, and decides which event to open.
    if (this.eventsAsked && !this.eventsAsked.closed) {
      return;
    }
    const known = this.events();
    const selected = this.selectedEventId();
    return this.latest('events', 0, this.hub.getEvents()).subscribe({
      next: (events) => {
        // Old news after a change or a switch made here, and it could undo one on its way.
        // An open picker is not disturbed. The next refresh asks again.
        if (
          this.events() !== known ||
          this.selectedEventId() !== selected ||
          this.changingEvents > 0 ||
          this.fieldFocused()
        ) {
          return;
        }
        this.takeEvents(events);
      },
      // Silent: the board reports a backend that is away.
      error: () => {},
    });
  }

  private takeEvents(events: CtfEvent[]): void {
    // The same list would re-render the picker and all that follows from the event.
    if (JSON.stringify(events) === JSON.stringify(this.events())) {
      return;
    }
    const current = this.selectedEvent();
    this.events.set(events);
    if (events.some((e) => e.id === this.selectedEventId())) {
      return;
    }
    const next = pickEvent(events, Date.now());
    if (next) {
      // The card or undo button with the focus is about to go.
      if (document.activeElement?.closest('app-challenge-card, app-undo-bar')) {
        this.parkFocus();
      }
      this.selectEvent(next.id);
    } else {
      this.showNoEvent();
    }
    if (current) {
      const now = next ? ` You are now on ${next.name}.` : '';
      this.warn(`${current.name} was deleted.${now}`);
    }
  }

  private showNoEvent(): void {
    if (document.activeElement?.closest(EVENT_PARTS)) {
      this.parkFocus();
    }
    this.selectedEventId.set(null);
    this.clearEvent();
  }

  private goneAsked?: Subscription;

  /**
   * A 404 for the event on screen means it was deleted elsewhere. No part of the page is at
   * fault, and the list of events says where to go.
   */
  private eventGone(response: HttpErrorResponse, eventId: number): boolean {
    if (response.status !== 404 || eventId !== this.selectedEventId()) {
      return false;
    }
    // All requests of a board fail together; one question is enough.
    if (!this.goneAsked || this.goneAsked.closed) {
      this.goneAsked = this.refreshEvents();
    }
    return true;
  }

  /** Asks the backend for the board and its numbers again, keeping what is on screen meanwhile. */
  private reload(eventId: number, celebrateGains = true): void {
    this.latest('board', eventId, this.hub.getChallenges(eventId)).subscribe({
      next: (challenges) => {
        if (this.selectedEventId() !== eventId) {
          return;
        }
        this.welcomeBack(challenges);
        this.showBoard(challenges);
        this.lastLoaded.set(new Date());
        if (this.offline()) {
          this.offline.set(false);
          this.announcement.set('Back online.');
        }
        // The backend answers again, so the "is it running?" message can go.
        if (this.error() === UNREACHABLE) {
          this.error.set('');
        }
      },
      error: (response: HttpErrorResponse) => this.boardFailed(response, eventId),
    });
    this.loadNumbers(eventId, celebrateGains);
  }

  private boardFailed(response: HttpErrorResponse, eventId: number): void {
    if (!this.eventGone(response, eventId)) {
      this.loadFailed(response, eventId);
    }
  }

  /** A board or panel did not arrive. */
  private loadFailed(response: HttpErrorResponse, eventId = this.selectedEventId()): void {
    // An event that was left, or just deleted, is no longer this page's problem.
    if (eventId !== this.selectedEventId() && !isConnectionFailure(response)) {
      return;
    }
    const wasOffline = this.offline();
    this.goOfflineIfCutOff(response);
    // Say it once; the banner carries it from there, so a dismissed message stays away.
    if (!wasOffline || !isConnectionFailure(response)) {
      this.error.set(UNREACHABLE);
    }
  }

  /** Only the notes are missing, so do not blame the whole board. */
  private notesFailed(response: HttpErrorResponse, eventId: number): void {
    if (isConnectionFailure(response)) {
      this.loadFailed(response);
    } else if (
      !this.eventGone(response, eventId) &&
      this.selectedEventId() === eventId &&
      !this.error()
    ) {
      // A board that failed too is the bigger news, and "the board still works" would be untrue.
      // Nor may it replace why a save was refused; the next refresh says it again.
      this.error.set(NOTES_FAILED);
    }
  }

  /** A change was not accepted: show the server's reason, or what went wrong without one. */
  private saveFailed(response: HttpErrorResponse, what: string, fallback: string): void {
    this.goOfflineIfCutOff(response);
    this.error.set(`${what}: ${response.error?.detail ?? fallback}`);
  }

  private goOfflineIfCutOff(response: HttpErrorResponse): void {
    // Without a board on screen there is no "board as of" to talk about.
    if (isConnectionFailure(response) && this.challenges() !== null && !this.offline()) {
      this.offline.set(true);
      // Emptied, so the next "Back online." is new text and gets read out again.
      this.announcement.set('');
    }
  }

  protected onEventPicked(event: Event): void {
    this.selectEvent(Number((event.target as HTMLSelectElement).value));
  }

  protected onMePicked(event: Event): void {
    this.setMe((event.target as HTMLSelectElement).value);
  }

  private setMe(name: string): void {
    this.me.set(name);
    writeStored('local', ME_KEY, name);
  }

  /**
   * "I am" was picked in another tab. Every change is sent under the stored name, so the one on
   * this page has to be the same.
   */
  protected followMe(): void {
    this.me.set(readStored('local', ME_KEY) ?? '');
  }

  protected onThemeToggled(event: Event): void {
    const light = (event.target as HTMLInputElement).checked;
    this.light.set(light);
    writeStored('local', THEME_KEY, light ? 'light' : 'dark');
  }

  protected onAdminToggled(event: Event): void {
    const on = (event.target as HTMLInputElement).checked;
    this.admin.set(on);
    this.removalAsked?.unsubscribe();
    this.editing.set(null);
    writeStored('local', ADMIN_KEY, on ? 'on' : 'off');
  }

  /** Adds a challenge, or saves the one that is being edited. */
  protected saveDetails(details: ChallengeDetails): void {
    const eventId = this.selectedEventId();
    if (eventId === null) {
      this.error.set(NO_EVENT_FOR_CHALLENGE);
      // The form empties itself right after this, so put the text back afterwards.
      setTimeout(() => this.adminPanel()?.restore(details));
      return;
    }
    const editing = this.editing();
    const request = editing
      ? this.hub.patchChallenge(editing.id, this.editOf(editing, details))
      : this.hub.createChallenge(eventId, details);
    this.error.set('');
    request.subscribe({
      next: (saved) => {
        // Not the form of another challenge that was opened meanwhile.
        if (this.editing()?.id === editing?.id) {
          this.editing.set(null);
        }
        this.announcement.set(`${saved.name} ${editing ? 'changed' : 'added'}.`);
        this.reload(eventId);
      },
      error: (response: HttpErrorResponse) => {
        // Only the edit is about one challenge; a 404 on an add is about the event.
        if (editing && this.challengeGone(editing, response)) {
          return;
        }
        const what = editing
          ? `Could not save ${editing.name}`
          : `Could not add ${details.name || 'the challenge'}`;
        this.saveFailed(response, what, 'the server did not save it');
        if (!editing) {
          this.adminPanel()?.restore(details);
        }
      },
    });
  }

  /**
   * `editing` is the challenge as the form was filled with it, so what differs was typed here. A
   * save without a change is still sent, as the name on the board now: that is the newest known.
   */
  private editOf(editing: Challenge, details: ChallengeDetails): Partial<ChallengeDetails> {
    const change = changedDetails(editing, details);
    if (Object.keys(change).length > 0) {
      return change;
    }
    return { name: (this.challenges()?.find((c) => c.id === editing.id) ?? editing).name };
  }

  private addingChallenges = false;

  protected addChallenges({ challenges, done }: BulkRequest): void {
    const eventId = this.selectedEventId();
    if (eventId === null) {
      this.error.set(NO_EVENT_FOR_CHALLENGE);
      return;
    }
    // A double click must not send the same list twice: the second would be refused as duplicates.
    if (this.addingChallenges) {
      return;
    }
    this.addingChallenges = true;
    this.error.set('');
    this.hub
      .createChallenges(eventId, challenges)
      .pipe(finalize(() => (this.addingChallenges = false)))
      .subscribe({
        next: (added) => {
          done();
          const noun = added.length === 1 ? 'challenge' : 'challenges';
          this.announcement.set(`${added.length} ${noun} added.`);
          this.reload(eventId);
        },
        error: (response: HttpErrorResponse) =>
          this.saveFailed(response, 'Could not add the challenges', 'could not save them'),
      });
  }

  private addingEvent = false;

  /** Adds an event and switches to it, so the admin can fill it with challenges right away. */
  protected addEvent(details: EventDetails): void {
    // Two events may have the same name, so the server would accept a double click twice.
    if (this.addingEvent) {
      return;
    }
    this.addingEvent = true;
    this.error.set('');
    this.changeEvents(this.hub.createEvent(details))
      .pipe(finalize(() => (this.addingEvent = false)))
      .subscribe({
        next: (added) => {
          this.events.update((events) => [...events, added]);
          this.announcement.set(`${added.name} added.`);
          this.selectEvent(added.id);
        },
        error: (response: HttpErrorResponse) =>
          this.saveFailed(response, details.name, 'could not add the event'),
      });
  }

  /** Marks an own change to the events, so a refresh does not get in its way. */
  private changeEvents<T>(request: Observable<T>): Observable<T> {
    this.changingEvents++;
    return request.pipe(finalize(() => this.changingEvents--));
  }

  protected startTimer(challenge: Challenge): void {
    this.error.set('');
    this.hub.startTimer(challenge.id, this.me() || undefined).subscribe({
      next: (timer) => {
        if (this.selectedEventId() === challenge.eventId) {
          this.setTimer(challenge.id, timer);
        }
      },
      error: (response: HttpErrorResponse) => {
        if (!this.challengeGone(challenge, response)) {
          this.saveFailed(response, challenge.name, 'could not start the timer');
        }
      },
    });
  }

  protected stopTimer(challenge: Challenge): void {
    this.stopAndSave(challenge, false);
  }

  /** Challenges whose stop waits for the server, so a second try cannot overtake it. */
  private readonly stopping = new Map<number, StopGoal>();

  /**
   * The one way to end a timer, for "Stop timer" and for a solve. The server stops it, adds the
   * time and solves in one step, so nothing is lost or counted twice when an answer gets lost.
   */
  private stopAndSave(challenge: Challenge, solve: boolean, refocus = false): void {
    const waiting = this.stopping.get(challenge.id);
    if (waiting) {
      const last = this.saving.get(challenge.id)?.at(-1);
      if (solve && (last === undefined || last === waiting.send)) {
        // A solve during a plain stop is not a second stop: it goes along with this one.
        Object.assign(waiting, { solve, refocus });
      } else if (solve) {
        // Another change was made in between; the solve has to come after it, or it is undone.
        this.inTurn(challenge, (card) => {
          const goal = { solve, refocus, added: 0 };
          this.stopping.set(card.id, goal);
          this.sendStop(card, goal);
        });
      }
      return;
    }
    const goal: StopGoal = { solve, refocus, added: 0 };
    goal.send = (card) => this.sendStop(card, goal);
    this.stopping.set(challenge.id, goal);
    this.error.set('');
    this.inTurn(challenge, goal.send);
  }

  private sendStop(challenge: Challenge, goal: StopGoal): void {
    const timer = this.timers()[challenge.id];
    const start = timer ? Date.parse(timer.startedAt) : null;
    const now = Date.now();
    if (start === null || !ranTooLong(start, now)) {
      this.countTimer(challenge, goal, LONG_HOURS);
    } else if (confirmLongTimer(start, now)) {
      this.countTimer(challenge, goal);
    } else {
      this.dropTimer(challenge, goal);
    }
  }

  /** @param maxHours left out once the user agreed to a very long time */
  private countTimer(challenge: Challenge, goal: StopGoal, maxHours?: number): void {
    const { id } = challenge;
    const { solve } = goal;
    this.hub.countTimer(id, solve, maxHours).subscribe({
      next: (answer) => {
        if (answer === null || 'startedAt' in answer) {
          this.countHere(challenge, goal, answer, maxHours === undefined);
          return;
        }
        const { challenge: saved, added } = answer;
        goal.added += added;
        this.setTimer(id, null);
        this.showSaved(saved, goal.refocus);
        if (solve || added > 0) {
          // The hours on this page can be old, and an undo needs the total from before.
          // Not rounded when nothing was added: typed hours can have more decimals.
          const hoursSpent = goal.added
            ? Math.round((saved.hoursSpent - goal.added) * 100) / 100
            : saved.hoursSpent;
          const change: ChallengePatch = {
            ...(solve && { status: 'SOLVED' }),
            addHours: goal.added,
          };
          this.offerUndoOf({ ...challenge, hoursSpent }, change, saved);
          this.loadNumbers(challenge.eventId);
        }
        if (goal.solve && !solve) {
          // Asked for while the stop was on its way.
          this.countTimer(saved, goal, LONG_HOURS);
        } else {
          this.stopping.delete(id);
          this.saveNext(saved);
        }
      },
      error: (response: HttpErrorResponse) => {
        // Deleted meanwhile, and its timer with it: there is nothing left to ask or tell.
        if (this.gone.has(id)) {
          return;
        }
        const ranHours: unknown = response.status === 409 && response.error?.elapsedHours;
        if (typeof ranHours !== 'number') {
          this.stopFailed(challenge, goal, response);
          return;
        }
        // Nobody can judge the hours of a card that is not in front of them.
        if (!this.onPage(challenge)) {
          this.stopping.delete(id);
          // The solve went with the refused stop, so nothing else will tell that it is lost.
          const lost = goal.solve ? ' It was not marked solved.' : '';
          this.warn(`The timer on "${challenge.name}" ran very long and is still running.${lost}`);
          this.saveNext(challenge);
          return;
        }
        // The timer on this page was an older one, so only now it is clear that it ran very long.
        const now = Date.now();
        if (confirmLongTimer(now - Math.round(ranHours * HOUR_MS), now)) {
          this.countTimer(challenge, goal);
        } else {
          this.dropTimer(challenge, goal);
        }
      },
    });
  }

  /** The user does not want the hours: the timer goes without them, and a solve is all that is left. */
  private dropTimer(challenge: Challenge, goal: StopGoal): void {
    this.hub.stopTimer(challenge.id).subscribe({
      next: () => {
        this.stopping.delete(challenge.id);
        this.setTimer(challenge.id, null);
        if (goal.solve) {
          this.sendSave(challenge, { status: 'SOLVED' }, goal.refocus, false);
        } else {
          this.saveNext(challenge);
        }
      },
      error: (response: HttpErrorResponse) => this.stopFailed(challenge, goal, response),
    });
  }

  private stopFailed(challenge: Challenge, goal: StopGoal, response: HttpErrorResponse): void {
    this.stopping.delete(challenge.id);
    if (this.challengeGone(challenge, response)) {
      return;
    }
    const what = goal.solve ? 'could not save the change' : 'could not stop the timer';
    this.saveFailed(response, challenge.name, what);
    this.saveNext(challenge);
  }

  /**
   * For a backend from before the counting stop: it has only stopped the timer, so the page adds
   * the time in a second request. The board is read again, because an undo needs the total from
   * before.
   */
  private countHere(
    challenge: Challenge,
    goal: StopGoal,
    timer: Timer | null,
    agreed: boolean,
  ): void {
    const { id, eventId } = challenge;
    const stoppedAt = Date.now();
    // Somebody else stopped it first and added the time: only a solve is left to save.
    if (!timer && !goal.solve) {
      this.stopping.delete(id);
      this.setTimer(id, null);
      this.saveNext(challenge);
      return;
    }
    this.hub.getChallenges(eventId).subscribe({
      next: (list) => {
        this.stopping.delete(id);
        this.setTimer(id, null);
        const current = list.find((c) => c.id === id) ?? challenge;
        let refused = false;
        const solved = solvedChange(
          current,
          timer ? Date.parse(timer.startedAt) : null,
          stoppedAt,
          () => (refused = true),
          agreed ? () => true : undefined,
        );
        // The time itself and not the new total, so hours a teammate adds meanwhile stay.
        const change: ChallengePatch = {
          ...(goal.solve && { status: 'SOLVED' }),
          ...(timer &&
            solved.hoursSpent !== undefined && {
              addHours: (stoppedAt - Date.parse(timer.startedAt)) / HOUR_MS,
            }),
        };
        if (Object.keys(change).length === 0) {
          this.saveNext(current);
          return;
        }
        this.sendSave(current, change, goal.refocus, false, () => {
          // Hours the user refused are not lost, so there is nothing to bring back then.
          if (timer && !refused) {
            this.restartTimer(challenge, timer, stoppedAt);
          }
        });
      },
      error: (response: HttpErrorResponse) => {
        this.stopping.delete(id);
        this.saveFailed(response, challenge.name, 'could not save the change');
        if (timer) {
          this.restartTimer(challenge, timer, stoppedAt);
        }
        this.saveNext(challenge);
      },
    });
  }

  /**
   * Only after countHere. The time of a stopped timer was not saved, so the timer goes on from its old start. The
   * server may start it "now" instead, or not at all; then the user has to add the time.
   */
  private restartTimer(challenge: Challenge, stopped: Timer, stoppedAt: number): void {
    const { id, eventId, name } = challenge;
    const elapsed = stoppedAt - Date.parse(stopped.startedAt);
    const lost = () => {
      // Less than a minute is not worth adding by hand.
      if (elapsed >= 60_000) {
        this.warn(`Could not save ${formatRunning(elapsed)} on ${name}. Add it by hand.`);
      }
    };
    this.hub.startTimer(id, stopped.player ?? undefined, stopped.startedAt).subscribe({
      next: (timer) => {
        if (this.selectedEventId() === eventId) {
          this.setTimer(id, timer);
        }
        if (Date.parse(timer.startedAt) !== Date.parse(stopped.startedAt)) {
          lost();
        }
      },
      error: (response: HttpErrorResponse) => {
        if (!this.challengeGone(challenge, response)) {
          lost();
        }
      },
    });
  }

  private setTimer(challengeId: number, timer: Timer | null): void {
    this.markChanged('timers', this.selectedEventId());
    this.timers.update((timers) => {
      const rest = { ...timers };
      delete rest[challengeId];
      return timer ? { ...rest, [challengeId]: timer } : rest;
    });
    // The start and the stop button replace each other.
    this.holdFocus(challengeId);
  }

  private loadTimers(eventId: number): void {
    this.latest('timers', eventId, this.hub.getTimers(eventId)).subscribe({
      next: (timers) => {
        if (this.selectedEventId() === eventId) {
          this.timers.set(timers);
        }
      },
      // Silent, like the pin: the board reports a backend that is away.
      error: (response: HttpErrorResponse) => this.eventGone(response, eventId),
    });
  }

  /** Timers that an older version kept in this browser go to the server, once. */
  private moveOldTimers(): void {
    for (const [id, start] of takeOldTimers()) {
      this.hub.startTimer(id, this.me() || undefined, new Date(start).toISOString()).subscribe({
        next: (timer) => this.setTimer(id, timer),
        // The challenge was solved or deleted meanwhile; there is nothing left to time.
        error: () => {},
      });
    }
  }

  /** Undefined while the details are not loaded; null for a note nobody is known to have written. */
  protected detailsFor(challengeId: number): NoteDetails | null | undefined {
    const details = this.noteDetails();
    return details === null ? undefined : (details[challengeId] ?? null);
  }

  protected showNoteDetails(): void {
    this.noteDetailsWanted = true;
    const eventId = this.selectedEventId();
    if (eventId !== null) {
      this.loadNoteDetails(eventId);
    }
  }

  private loadNoteDetails(eventId: number): void {
    this.latest('noteDetails', eventId, this.hub.getNoteDetails(eventId)).subscribe({
      next: (details) => {
        if (this.selectedEventId() === eventId) {
          this.noteDetails.set(details);
        }
      },
      error: (response: HttpErrorResponse) => this.notesFailed(response, eventId),
    });
  }

  /**
   * Asks before overwriting what a teammate wrote in the meantime. Known limit: only this page
   * checks, the backend takes the last write, so two saves at the same moment still overwrite.
   */
  protected saveNote(challenge: Challenge, change: NoteChange): void {
    // Removing the card can still report what was typed on it.
    if (this.gone.has(challenge.id)) {
      return;
    }
    const { text } = change;
    let { seen } = change;
    this.error.set('');
    // Typed on top of a text that never arrived: nothing newer has been in view since.
    const failed = this.unsavedNotes().get(challenge.id);
    if (failed) {
      seen = failed.seen;
      this.forgetUnsaved(challenge.id);
    }
    if (seen === undefined) {
      this.putNote(challenge, text, seen);
      return;
    }
    const asked = ++this.clock;
    this.noteSentAt.set(challenge.id, asked);
    // A newer text can be on its way by the time of the answer, and must not be overwritten.
    const latest = () => this.noteSentAt.get(challenge.id) === asked;
    // Asked again now: the board does not refresh while somebody is typing.
    this.hub.getNoteDetails(challenge.eventId).subscribe({
      next: (details) => {
        if (!latest()) {
          return;
        }
        if (this.mayOverwrite(details[challenge.id], seen)) {
          this.putNote(challenge, text, seen);
        } else {
          this.drafts.update((drafts) => ({ ...drafts, [challenge.id]: text }));
          // The hint under the field changes too, but silently.
          this.announcement.set(`Note for ${challenge.name} not saved.`);
        }
      },
      // Saving reports what is wrong.
      error: () => {
        if (latest()) {
          this.putNote(challenge, text, seen);
        }
      },
    });
  }

  private mayOverwrite(current: NoteDetails | undefined, seen: string | null): boolean {
    const changed = current?.updatedAt;
    if (!changed || (seen !== null && Date.parse(changed) <= Date.parse(seen))) {
      return true;
    }
    if (current.author !== null && current.author === this.me()) {
      return true;
    }
    const who = current.author ?? 'Somebody';
    return confirm(
      `${who} changed this note at ${formatNoteTime(changed)}. Overwrite it with your text?`,
    );
  }

  /**
   * Leaving the field again retries a failed save: the card reports only a changed text, and a
   * kept one looks unchanged to the browser.
   */
  protected retryNote(challenge: Challenge, { target }: FocusEvent): void {
    const failed = this.unsavedNotes().get(challenge.id);
    if (!failed || !(target instanceof HTMLTextAreaElement)) {
      return;
    }
    const text = target.value.trim();
    if (text === (this.notes()[challenge.id] ?? '')) {
      // Put back to the saved note by hand, so the kept text is discarded.
      this.forgetUnsaved(challenge.id);
      this.dropDraft(challenge.id);
    } else {
      this.saveNote(challenge, { text, seen: failed.seen });
    }
  }

  /** What the card says under a kept note; undefined leaves the card its own text. */
  protected draftHintFor(challengeId: number): string | undefined {
    return this.unsavedNotes().has(challengeId)
      ? 'Not saved yet. Change the note or leave the field to try again.'
      : undefined;
  }

  private forgetUnsaved(challengeId: number): void {
    this.unsavedNotes.update(
      (unsaved) => new Map([...unsaved].filter(([id]) => id !== challengeId)),
    );
  }

  private dropDraft(challengeId: number): void {
    this.drafts.update((drafts) => {
      const rest = { ...drafts };
      delete rest[challengeId];
      return rest;
    });
  }

  protected leaveFlag(challenge: Challenge): void {
    if (!this.changedColumn(challenge)) {
      this.dropFlagDraft(challenge.id);
      // After Enter the filter can hide the card, with the field that has the focus.
      this.holdFocus(challenge.id);
    }
  }

  private dropFlagDraft(challengeId: number): void {
    this.flagDrafts.update((drafts) => {
      const rest = { ...drafts };
      delete rest[challengeId];
      return rest;
    });
  }

  /** The question stays with the text as it is now, also when the card is rebuilt. */
  protected editFlag({ id }: Challenge, text: string): void {
    const draft = this.flagDrafts()[id];
    if (draft) {
      this.flagDrafts.update((drafts) => ({ ...drafts, [id]: { ...draft, text } }));
    }
  }

  /** The user saw the teammate's flag and wants this one instead. */
  protected forceFlag(challenge: Challenge, flag: string | null): void {
    const question = this.flagDrafts()[challenge.id];
    if (question) {
      this.leaveFlag(challenge);
      this.saveFlag(challenge, flag, question.seen, true);
    }
  }

  /**
   * @param seen the flag the user saw when typing started, null for none
   * @param answered this is the answer to the question, so it is always checked and never lost
   */
  private saveFlag(
    challenge: Challenge,
    flag: string | null,
    seen: string | null,
    answered = false,
  ): void {
    this.error.set('');
    this.inTurn(challenge, (card) => {
      const now = card.flag ?? null;
      const own = this.ownFlags.get(card.id);
      const onOwn = own !== undefined && own.flag === now && own.seen.has(seen);
      const expectedFlag = onOwn ? now : seen;
      // Typed back to what was there: that must not undo what a teammate saved meanwhile. An own
      // flag saved meanwhile is what the user wants to take back, so that one is replaced.
      if (flag === expectedFlag && !answered) {
        this.saveNext(card);
        return;
      }
      const inView = new Set([...(onOwn ? own.seen : []), seen, expectedFlag]);
      this.ownFlags.set(card.id, { seen: inView, flag });
      // Left out for a first flag as far as this page knows, so two of those are not caught yet.
      const checked = answered || expectedFlag !== null || now !== null;
      const change = checked ? { flag, expectedFlag } : { flag };
      const failed = () => this.askAboutFlag(card, flag, seen);
      this.sendSave(card, change, false, false, answered ? failed : undefined);
    });
  }

  /** @returns false when the save failed for another reason than a teammate's flag */
  private flagRefused(
    challenge: Challenge,
    { flag }: ChallengePatch,
    response: HttpErrorResponse,
  ): boolean {
    if (flag === undefined || response.status !== 409) {
      return false;
    }
    if (this.onPage(challenge)) {
      const theirs: string | null = response.error?.flag ?? null;
      this.askAboutFlag(challenge, flag, theirs);
      this.markChanged('board', challenge.eventId);
      this.challenges.update(
        (list) => list?.map((c) => (c.id === challenge.id ? { ...c, flag: theirs } : c)) ?? null,
      );
    } else {
      // In our own words: the server's could have the flag in them.
      this.error.set(`${challenge.name}: flag not saved, a teammate changed it first`);
    }
    return true;
  }

  /** Puts the text back in the field, with the teammate's flag and the two buttons under it. */
  private askAboutFlag(challenge: Challenge, flag: string | null, theirs: string | null): void {
    if (!this.onPage(challenge)) {
      return;
    }
    const { id } = challenge;
    const draft = this.flagDrafts()[id];
    const field = this.card(id)?.querySelector<HTMLInputElement>('input.flag');
    const held =
      this.cards()
        .find((c) => c.challenge().id === id)
        ?.heldFlag() ?? null;
    // Not over what was typed since.
    const newer =
      field && ((draft && !draft.asked) || (held !== null && field.value.trim() !== held));
    const text = newer ? field.value : (flag ?? '');
    this.flagDrafts.update((drafts) => ({ ...drafts, [id]: { text, seen: theirs, asked: true } }));
  }

  /** True for a card that is about to be rebuilt: its removal can still report a half-typed flag. */
  private changedColumn({ id, status }: Challenge): boolean {
    const now = this.challenges()?.find((c) => c.id === id);
    return now !== undefined && now.status !== status;
  }

  private putNote(challenge: Challenge, text: string, seen?: NoteChange['seen']): void {
    if (this.gone.has(challenge.id)) {
      return;
    }
    const sent = ++this.clock;
    this.noteSentAt.set(challenge.id, sent);
    const latest = () => this.noteSentAt.get(challenge.id) === sent;
    this.hub.setNote(challenge.id, text, this.me() || undefined).subscribe({
      next: (saved) => {
        this.markChanged('notes', challenge.eventId);
        this.markChanged('noteDetails', challenge.eventId);
        if (latest()) {
          this.notes.update((notes) => ({ ...notes, [saved.challengeId]: saved.text }));
          this.dropDraft(saved.challengeId);
        }
        this.announcement.set(`Note for ${challenge.name} ${saved.text ? 'saved' : 'cleared'}.`);
        if (this.noteDetailsWanted) {
          this.loadNoteDetails(challenge.eventId);
        }
      },
      error: (response: HttpErrorResponse) => {
        if (this.challengeGone(challenge, response)) {
          return;
        }
        // A newer save has the newer text, and another event's cards are not on the page.
        const keep = latest() && this.selectedEventId() === challenge.eventId;
        const kept = keep ? '; the text is still in the field' : '';
        this.saveFailed(response, challenge.name, `could not save the note${kept}`);
        if (keep) {
          this.keepNote(challenge.id, text, seen);
        }
      },
    });
  }

  /** The text would be gone with the next rebuild of the card, so it becomes the draft. */
  private keepNote(challengeId: number, text: string, seen: NoteChange['seen']): void {
    const field = this.card(challengeId)?.querySelector('textarea');
    // Not over what is being typed right now.
    const draft = field && field === document.activeElement ? field.value : text;
    this.unsavedNotes.update((unsaved) => new Map(unsaved).set(challengeId, { seen }));
    this.drafts.update((drafts) => ({ ...drafts, [challengeId]: draft }));
  }

  /**
   * A card that changes column is rebuilt, also while a note or flag is typed on it. The text
   * goes along as a draft and the cursor goes back in it: on the card, the next letters would be
   * shortcuts.
   */
  private showBoard(next: Challenge[]): void {
    // A loaded file can bring a deleted card back; its half-typed flag must not come along.
    for (const id of Object.keys(this.flagDrafts()).map(Number)) {
      if (!next.some((c) => c.id === id)) {
        this.dropFlagDraft(id);
      }
    }
    const field = document.activeElement;
    const card = field?.closest<HTMLElement>('app-challenge-card article');
    const id = Number(card?.dataset['id']);
    const statusIn = (list: Challenge[] | null) => list?.find((c) => c.id === id)?.status;
    if (card && statusIn(next) === undefined) {
      // Deleted elsewhere. Not to its neighbour: the next key would change that one.
      this.parkFocus();
      this.challenges.set(next);
      return;
    }
    const moves = statusIn(next) !== statusIn(this.challenges());
    const flagIn = (list: Challenge[] | null) => list?.find((c) => c.id === id)?.flag ?? '';
    const typedOn = this.cards().find((c) => c.challenge().id === id);
    // Typed text equal to either has nothing left to save: a teammate can have sent the same flag.
    const savedFlags = [flagIn(this.challenges()), flagIn(next)];
    this.challenges.set(next);
    const inFlag = field instanceof HTMLInputElement && field.matches('.flag');
    if (!moves || !(inFlag || field instanceof HTMLTextAreaElement)) {
      return;
    }
    if (inFlag) {
      const seen = (typedOn?.heldFlag() ?? savedFlags[0]) || null;
      const draft = { ...(this.flagDrafts()[id] ?? { seen }), text: field.value };
      this.dropFlagDraft(id);
      if (!savedFlags.includes(field.value.trim())) {
        this.flagDrafts.update((drafts) => ({ ...drafts, [id]: draft }));
      }
    } else if (field.value.trim() !== (this.notes()[id] ?? '')) {
      const failed = this.unsavedNotes().get(id);
      this.keepNote(id, field.value, failed ? failed.seen : typedOn?.seen);
      // The answer to an earlier save of this note must not take the draft away.
      this.noteSentAt.set(id, ++this.clock);
    }
    const caret = field.selectionStart;
    setTimeout(() => {
      const again = this.card(id)?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        inFlag ? 'input.flag' : 'textarea',
      );
      if (again && this.focusLost()) {
        const section = again.closest('details');
        if (section) {
          section.open = true;
        }
        again.focus();
        again.setSelectionRange(caret, caret);
      }
    });
  }

  /** Saves a new name or new dates for the event on screen. */
  protected saveEvent(details: EventDetails): void {
    const event = this.selectedEvent();
    if (!event) {
      return;
    }
    const eventId = event.id;
    this.error.set('');
    // The form follows the event on screen, so what differs from it was typed here.
    const change = changedEvent(event, details);
    if (Object.keys(change).length === 0) {
      this.announcement.set('Nothing to save: the event was not changed.');
      return;
    }
    this.changeEvents(this.hub.patchEvent(eventId, change)).subscribe({
      next: (saved) => {
        this.events.update((events) => events.map((e) => (e.id === saved.id ? saved : e)));
        this.announcement.set(`${saved.name} saved.`);
        // The progress line runs from start to end, so the numbers have to be asked again.
        this.reload(eventId);
      },
      error: (response: HttpErrorResponse) =>
        this.saveFailed(response, details.name, 'could not save the event'),
    });
  }

  protected removeEvent(): void {
    const event = this.selectedEvent();
    if (
      !event ||
      !confirm(`Delete ${event.name} with all its challenges? This cannot be undone.`)
    ) {
      return;
    }
    this.error.set('');
    this.changeEvents(this.hub.deleteEvent(event.id)).subscribe({
      next: () => {
        this.events.update((events) => events.filter((e) => e.id !== event.id));
        this.announcement.set(`${event.name} deleted.`);
        // With one event left the Delete button is disabled, which would drop the focus.
        if (this.events().length <= 1 && document.activeElement?.closest('app-admin-panel')) {
          this.host.querySelector<HTMLElement>('#panel-admin')?.focus({ preventScroll: true });
        }
        // Unless another event was picked while the server was busy.
        if (this.selectedEventId() === event.id) {
          const left = this.events()[0];
          if (left) {
            this.selectEvent(left.id);
          } else {
            this.showNoEvent();
          }
        }
      },
      error: (response: HttpErrorResponse) =>
        this.saveFailed(response, event.name, 'could not delete the event'),
    });
  }

  /** Downloads the whole state as a JSON file. */
  protected saveState(): void {
    this.error.set('');
    this.hub.getState().subscribe({
      next: (state) => {
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }),
        );
        const link = document.createElement('a');
        link.href = url;
        link.download = `ctf-team-hub-${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        URL.revokeObjectURL(url);
        this.announcement.set('State saved to a file.');
      },
      error: (response: HttpErrorResponse) => {
        this.goOfflineIfCutOff(response);
        this.error.set('Could not save the state. Is the backend running?');
      },
    });
  }

  /** Replaces everything in the hub with the content of a saved file. */
  protected loadState(text: string): void {
    let state: unknown;
    try {
      state = JSON.parse(text);
    } catch {
      this.error.set('That file is not a saved hub state: it is not JSON.');
      return;
    }
    if (!confirm('Replace everything in the hub with this file? This cannot be undone.')) {
      return;
    }
    this.error.set('');
    this.changeEvents(this.hub.loadState(state)).subscribe({
      next: () => {
        this.editing.set(null);
        this.announcement.set('State loaded from the file.');
        this.loadEvents();
      },
      error: (response: HttpErrorResponse) =>
        this.saveFailed(response, 'Could not load the file', 'the server refused it'),
    });
  }

  protected removeChallenge(challenge: Challenge): void {
    // Deleting cannot be undone, so the admin confirms it first.
    if (!confirm(`Delete "${challenge.name}"? This cannot be undone.`)) {
      return;
    }
    this.error.set('');
    this.hub.deleteChallenge(challenge.id).subscribe({
      next: () => {
        // A second delete still on its way must not blame a teammate.
        this.gone.add(challenge.id);
        this.forget(challenge.id);
        // An older answer on its way would bring the card back.
        this.markChanged('board', challenge.eventId);
        if (this.editing()?.id === challenge.id) {
          this.editing.set(null);
        }
        this.leaveCard(challenge.id);
        // There is no card left to take a change back on.
        if (this.undoBar()?.before?.id === challenge.id) {
          this.leaveUndoBar();
        }
        this.announcement.set(`${challenge.name} deleted.`);
        this.reload(challenge.eventId);
      },
      error: (response: HttpErrorResponse) => {
        if (!this.challengeGone(challenge, response)) {
          this.saveFailed(response, challenge.name, 'could not delete it');
        }
      },
    });
  }

  protected saveHours(player: Player): void {
    this.error.set('');
    this.hub.setAvailableHours(player).subscribe({
      next: (saved) => {
        this.players.update((list) => list.map((p) => (p.name === saved.name ? saved : p)));
        this.announcement.set(`${saved.name} now has ${saved.availableHours} hours.`);
        const eventId = this.selectedEventId();
        if (eventId !== null) {
          this.loadNumbers(eventId);
        }
      },
      error: (response: HttpErrorResponse) =>
        this.saveFailed(response, player.name, 'could not save the hours'),
    });
  }

  protected addPlayer({ value: player, done }: PlayerRequest): void {
    this.changeTeam(this.hub.addPlayer(player), `Could not add ${player.name}`, (added) => {
      this.setPlayers([...this.players(), added]);
      this.announcement.set(`${added.name} added.`);
      done();
    });
  }

  protected renamePlayer({
    value: { name, newName },
    done,
  }: PlayerRequest<{ name: string; newName: string }>): void {
    this.changeTeam(this.hub.renamePlayer(name, newName), `Could not rename ${name}`, (saved) => {
      // The step back could still have the old name.
      this.leaveUndoBar();
      // Before the players, or the old name would count as a player who is gone.
      if (this.me() === name) {
        this.setMe(saved.name);
      }
      this.setPlayers(this.players().map((p) => (p.name === name ? saved : p)));
      this.announcement.set(`${name} is now called ${saved.name}.`);
      done();
    });
  }

  /** True while the numbers for the removal question are on their way. */
  private countingRemoval = false;
  private removalAsked?: Subscription;

  /** Counts from the server: the lists on the page can be a refresh behind. */
  protected removePlayer(request: PlayerRequest): void {
    if (this.countingRemoval || this.changingTeam) {
      return;
    }
    const eventId = this.selectedEventId();
    const onPage = () => ({ board: this.challenges(), timers: this.timers() });
    if (eventId === null) {
      this.confirmRemoval(request, onPage());
      return;
    }
    this.countingRemoval = true;
    this.removalAsked = forkJoin({
      board: this.hub.getChallenges(eventId),
      timers: this.hub.getTimers(eventId),
    })
      .pipe(finalize(() => (this.countingRemoval = false)))
      .subscribe({
        next: (current) => {
          // "This event" would be another one by now.
          if (this.selectedEventId() === eventId) {
            this.confirmRemoval(request, current);
          }
        },
        error: () => {
          if (this.selectedEventId() === eventId) {
            this.confirmRemoval(request, onPage());
          }
        },
      });
  }

  private confirmRemoval(
    { value: { name }, done }: PlayerRequest,
    { board, timers }: { board: Challenge[] | null; timers: Record<number, Timer> },
  ): void {
    // Removed or renamed while the numbers were on their way.
    if (!this.players().some((p) => p.name === name)) {
      return;
    }
    if (!confirm(this.removalQuestion(name, board, timers))) {
      return;
    }
    this.changeTeam(this.hub.removePlayer(name), `Could not remove ${name}`, (removal) => {
      this.leaveUndoBar();
      this.setPlayers(this.players().filter((p) => p.name !== name));
      const { unassigned, timersStopped } = removal;
      const challenges = `${unassigned} ${unassigned === 1 ? 'challenge' : 'challenges'}`;
      const timers = `${timersStopped} ${timersStopped === 1 ? 'timer' : 'timers'}`;
      // Shown too: these numbers cover all events, the question only knew this one.
      this.warn(`${name} removed: ${challenges} unassigned, ${timers} stopped.`);
      done();
    });
  }

  private removalQuestion(
    name: string,
    board: Challenge[] | null,
    current: Record<number, Timer>,
  ): string {
    if (board === null) {
      return `Remove ${name}? Their unfinished challenges become unassigned and their timers stop.`;
    }
    const mine = board.filter((c) => c.assignee === name && c.status !== 'SOLVED');
    const running = Object.values(current).filter((timer) => timer.player === name).length;
    const challenges =
      mine.length === 1 ? '1 challenge becomes' : `${mine.length} challenges become`;
    const timers = running === 1 ? '1 timer stops' : `${running} timers stop`;
    return (
      `Remove ${name}? ${challenges} unassigned and ${timers}.` +
      (mine.some((c) => c.status === 'IN_PROGRESS') ? ' Work in progress goes back to Open.' : '') +
      (this.events().length > 1 ? ' That is this event; the other events change too.' : '')
    );
  }

  private changingTeam = false;

  /** Sends one change to the team at a time, and reloads what shows the names. */
  private changeTeam<T>(request: Observable<T>, what: string, show: (answer: T) => void): void {
    // A double click must not send it twice: the second would be refused.
    if (this.changingTeam) {
      return;
    }
    this.changingTeam = true;
    this.error.set('');
    request.pipe(finalize(() => (this.changingTeam = false))).subscribe({
      next: (answer) => {
        show(answer);
        const eventId = this.selectedEventId();
        if (eventId !== null) {
          // A place gained because somebody left is nothing to celebrate.
          this.reload(eventId, false);
        }
      },
      error: (response: HttpErrorResponse) =>
        this.saveFailed(response, what, 'the server did not save it'),
    });
  }

  protected startEditing(challenge: Challenge): void {
    this.editing.set(challenge);
    // The form sits below the board, so bring it into view and put the cursor in it.
    setTimeout(() => {
      this.expandPanel('admin');
      const name = this.host.querySelector<HTMLInputElement>('app-admin-panel [name=name]');
      name?.scrollIntoView?.({ block: 'center' });
      name?.focus();
    });
  }

  protected onShortcutsToggled(event: Event): void {
    const on = (event.target as HTMLInputElement).checked;
    this.shortcutsOn.set(on);
    writeStored('local', SHORTCUTS_KEY, on ? 'on' : 'off');
  }

  /**
   * The event on screen when it is over and its board is loaded; null otherwise. Not a
   * computed: time passes without any signal changing, and the page re-renders on each refresh.
   */
  protected endedEvent(): CtfEvent | null {
    return this.ended() && this.challenges() !== null ? (this.selectedEvent() ?? null) : null;
  }

  /** For the panels that do not need the board, which can arrive before it or without it. */
  protected ended(): boolean {
    const event = this.selectedEvent();
    return event !== undefined && Date.now() >= Date.parse(event.end);
  }

  /** The same moment the header stops saying "Starts in"; not a computed, as above. */
  protected notStarted(): boolean {
    const event = this.selectedEvent();
    return event !== undefined && Date.now() < Date.parse(event.start);
  }

  protected setFilter(filter: BoardFilter): void {
    // "Clear filters" empties the filter, not the choice of card size.
    this.chosenFilter.set({ compact: this.chosenFilter().compact, ...filter });
    this.rememberView();
  }

  protected setSort(sort: BoardSort): void {
    this.sort.set(sort);
    this.rememberView();
  }

  private rememberView(): void {
    const eventId = this.selectedEventId();
    if (eventId !== null) {
      writeView(eventId, { filter: this.chosenFilter(), sort: this.sort() });
    }
  }

  /** The number in a column heading; hidden solves are still counted, so they are not "gone". */
  protected countIn(status: Status): string {
    if (status === 'SOLVED' && this.filter().hideSolved) {
      const solved = (this.challenges() ?? []).filter((c) => c.status === status).length;
      return `${this.inColumn(status).length} of ${solved} shown`;
    }
    return String(this.inColumn(status).length);
  }

  protected inColumn(status: Status): Challenge[] {
    return this.shown().filter((c) => c.status === status);
  }

  protected celebrationFor(challenge: Challenge): Celebration | null {
    const celebration = this.celebration();
    return celebration?.id === challenge.id ? celebration.kind : null;
  }

  /** Cards with a save on its way, and the changes to them that wait for its answer. */
  private readonly saving = new Map<number, ((card: Challenge) => void)[]>();

  /** @param heldFlag what the card had as saved flag when typing started; null: what it has now */
  protected saveCard(challenge: Challenge, change: ChallengePatch, heldFlag: string | null): void {
    if (change.flag === undefined) {
      this.save(challenge, change);
    } else if (!this.changedColumn(challenge)) {
      const draft = this.flagDrafts()[challenge.id];
      const seen = draft ? draft.seen : (heldFlag ?? challenge.flag) || null;
      this.saveFlag(challenge, change.flag, seen);
    }
  }

  /**
   * One save per card at a time, so the changes arrive in the order they were made and each undo
   * step starts from the answer before it.
   *
   * @param refocus put the keyboard focus back on the card after it moved to another column
   * @param undoing true when this save takes a change back: nothing to celebrate or undo then
   */
  protected save(
    challenge: Challenge,
    change: ChallengePatch,
    refocus = false,
    undoing = false,
  ): void {
    if (change.status === 'SOLVED' && !undoing && this.timers()[challenge.id]) {
      // Solving ends the work, so the running timer is counted in the same go.
      this.stopAndSave(challenge, true, refocus);
      return;
    }
    this.error.set('');
    this.inTurn(challenge, (card) => this.sendSave(card, change, refocus, undoing));
  }

  /** Sends now, or after the save of this card that is on its way. What is sent ends in saveNext. */
  private inTurn(challenge: Challenge, send: (card: Challenge) => void): void {
    if (this.gone.has(challenge.id)) {
      return;
    }
    const waiting = this.saving.get(challenge.id);
    if (waiting) {
      waiting.push(send);
      return;
    }
    this.saving.set(challenge.id, []);
    send(challenge);
  }

  /** Goes on with the next change that waited for this card, on top of the card as it is now. */
  private saveNext(card: Challenge): void {
    const next = this.saving.get(card.id)?.shift();
    if (next) {
      next(card);
    } else {
      this.saving.delete(card.id);
    }
  }

  /** @param failed runs after a refused or unanswered save */
  private sendSave(
    challenge: Challenge,
    change: ChallengePatch,
    refocus: boolean,
    undoing: boolean,
    failed?: () => void,
  ): void {
    this.hub.patchChallenge(challenge.id, change).subscribe({
      next: (saved) => {
        this.showSaved(saved, refocus);
        if (undoing) {
          this.confirmUndone(saved.id);
        } else {
          this.offerUndoOf(challenge, change, saved);
        }
        // The backend owns the capacity and progress maths, so ask again instead of recalculating here.
        this.loadNumbers(challenge.eventId, !undoing);
        this.saveNext(saved);
      },
      error: (response: HttpErrorResponse) => {
        if (this.challengeGone(challenge, response)) {
          return;
        }
        if (!this.flagRefused(challenge, change, response)) {
          this.saveFailed(response, challenge.name, 'could not save the change');
          failed?.();
        }
        this.saveNext(this.challenges()?.find((c) => c.id === challenge.id) ?? challenge);
      },
    });
  }

  /** Challenges this page knows to be deleted; nothing more is sent for them. */
  private readonly gone = new Set<number>();

  /** A loaded file can bring a deleted challenge back; what is on the server can be changed again. */
  private welcomeBack(fresh: Challenge[]): void {
    for (const { id } of fresh) {
      if (this.gone.delete(id)) {
        this.forget(id);
      }
    }
  }

  /** Drops what waits or is kept for a challenge that is gone. */
  private forget(id: number): void {
    this.saving.delete(id);
    this.stopping.delete(id);
    this.noteSentAt.delete(id);
    this.forgetUnsaved(id);
    this.dropDraft(id);
    this.dropFlagDraft(id);
    this.ownFlags.delete(id);
  }

  /**
   * For a request about one challenge: a 404 means that challenge was deleted elsewhere. A
   * deleted event answers the same, and the reload after it finds that out.
   */
  private challengeGone(challenge: Challenge, response: HttpErrorResponse): boolean {
    if (response.status !== 404) {
      return false;
    }
    this.dropChallenge(challenge);
    return true;
  }

  /** Takes the card away, with everything that could still send something for it. */
  private dropChallenge({ id, eventId, name }: Challenge): void {
    // Several requests can fail for the same card; once is enough.
    if (this.gone.has(id)) {
      return;
    }
    this.gone.add(id);
    const known = this.challenges()?.find((c) => c.id === id);
    this.forget(id);
    if (this.editing()?.id === id) {
      this.editing.set(null);
    }
    if (this.undoBar()?.before?.id === id) {
      // Not leaveUndoBar: that puts the focus on the card that is about to go.
      if (document.activeElement?.closest('app-undo-bar')) {
        this.parkFocus();
      }
      this.hideUndoBar();
    }
    if (this.selectedEventId() === eventId) {
      // Not to a neighbour: nobody chose this, and the next key would change that card.
      if (this.card(id)?.contains(document.activeElement)) {
        this.parkFocus();
      }
      // An older answer on its way would bring the card back.
      this.markChanged('board', eventId);
      this.challenges.update((list) => list?.filter((c) => c.id !== id) ?? null);
      this.setTimer(id, null);
      this.reload(eventId, false);
    }
    // Of a deleted event the page has told already, or the user deleted it here.
    const event = this.events().find((e) => e.id === eventId);
    if (event) {
      // Told on another board, the name alone does not say where the change was lost.
      const where = this.selectedEventId() === eventId ? '' : ` in ${event.name}`;
      this.warn(`"${known?.name ?? name}"${where} was deleted by a teammate.`);
    }
  }

  private onPage({ id, eventId }: Challenge): boolean {
    return this.selectedEventId() === eventId && !!this.challenges()?.some((c) => c.id === id);
  }

  /** Puts the answer to a save on the board, and keeps the focus on the card. */
  private showSaved(saved: Challenge, refocus: boolean): void {
    this.markChanged('board', saved.eventId);
    const list = this.challenges();
    if (list) {
      this.showBoard(list.map((c) => (c.id === saved.id ? saved : c)));
    }
    if (refocus) {
      // Wait one tick, so the card exists in its new column before it gets the focus.
      setTimeout(() => {
        // Not away from where the user went meanwhile: typing there would become shortcuts here.
        if (this.focusLost() || document.activeElement?.matches('.notices')) {
          this.card(saved.id)?.focus();
        }
      });
    } else {
      this.holdFocus(saved.id);
    }
  }

  /** The control that had the focus is gone, and the user did not go anywhere else. */
  private focusLost(): boolean {
    return document.activeElement === null || document.activeElement === document.body;
  }

  /** Call it right after a change that can replace the control with the focus on this card. */
  private holdFocus(id: number): void {
    const held = document.activeElement;
    if (held && this.card(id)?.contains(held)) {
      setTimeout(() => this.restoreFocus(id, held as HTMLElement));
    }
  }

  private offerUndoOf(challenge: Challenge, change: ChallengePatch, saved: Challenge): void {
    const before = withoutChange(challenge, change, saved);
    this.offerUndo(before, saved, this.celebrate(before, saved));
  }

  /** A new status rebuilds the card in another column: go back to the same control there. */
  private restoreFocus(id: number, held: HTMLElement): void {
    // Still there, or the user went somewhere else meanwhile.
    if (!this.focusLost()) {
      return;
    }
    const card = this.card(id);
    const target = card?.querySelector<HTMLElement>(`.${held.classList[0]}`) ?? card;
    if (target) {
      target.focus();
      // The rebuilt select is as closed as the one that was just used.
      this.settle(target);
    } else {
      // The filter hides the card now.
      this.parkFocus();
    }
  }

  /** Before a card the user deleted goes: focus its neighbour, unless somebody is typing. */
  private leaveCard(id: number): void {
    const card = this.card(id);
    if (!card?.contains(document.activeElement)) {
      return;
    }
    if (this.fieldFocused()) {
      // The next letters would be shortcuts on the neighbour.
      this.parkFocus();
      return;
    }
    const cards = [...this.host.querySelectorAll<HTMLElement>('app-challenge-card article')];
    const at = cards.indexOf(card);
    const next = cards[at + 1] ?? cards[at - 1];
    if (next) {
      next.focus();
    } else {
      this.parkFocus();
    }
  }

  private offerUndo(before: Challenge, after: Challenge, announced: boolean): void {
    const text = changeSentence(before, after);
    // A save that changed nothing keeps the earlier step. A late answer for another event
    // has no card on screen to take back.
    if (text === null || this.selectedEventId() !== before.eventId || this.gone.has(before.id)) {
      return;
    }
    // A solve or first blood was just read out in its own words.
    if (!announced) {
      this.announcement.set(text);
    }
    const change = undoPatch(before, after);
    this.showUndoBar({ text, before, after: after.assignee, change }, UNDO_MS);
  }

  private confirmUndone(challengeId: number): void {
    // The card may still be playing the animation of the change that is now gone.
    if (this.celebration()?.id === challengeId) {
      this.celebration.set(null);
    }
    // A newer change made while this was saving keeps its own bar.
    if (this.undoBar() === null) {
      this.announcement.set('Undone.');
      this.showUndoBar({ text: 'Undone.', before: null }, UNDONE_MS);
    }
  }

  private showUndoBar(bar: NonNullable<ReturnType<typeof this.undoBar>>, ms: number): void {
    this.hideUndoBar();
    this.undoBar.set(bar);
    this.undoTimer = setTimeout(() => this.leaveUndoBar(), ms);
  }

  /** Hides the bar, and keeps the focus if it was on one of its buttons. */
  protected leaveUndoBar(): void {
    const before = this.undoBar()?.before;
    if (document.activeElement?.closest('app-undo-bar')) {
      const card = before ? this.card(before.id) : null;
      if (card) {
        card.focus({ preventScroll: true });
      } else {
        this.parkFocus();
      }
    }
    this.hideUndoBar();
  }

  private hideUndoBar(): void {
    clearTimeout(this.undoTimer);
    this.undoBar.set(null);
  }

  /** Sends back the old values of what the step changed; the server has the last word. */
  protected undo(): void {
    const { before, change } = this.undoBar() ?? {};
    if (!before || !change) {
      return;
    }
    const focused = document.activeElement;
    const refocus =
      focused !== null &&
      (focused === this.card(before.id) || focused.closest('app-undo-bar') !== null);
    // Gone before the answer, so it cannot be sent twice and a refusal leaves no bar behind.
    this.leaveUndoBar();
    this.save(before, change, refocus, true);
  }

  protected assignSuggested({ challengeId, player }: { challengeId: number; player: string }) {
    const challenge = this.challenges()?.find((c) => c.id === challengeId);
    if (challenge) {
      // The suggestion leaves the list with the next plan; the panel stays.
      document.activeElement
        ?.closest<HTMLElement>('app-panel-section')
        ?.focus({ preventScroll: true });
      this.save(challenge, { assignee: player });
    }
  }

  /** Brings the card of a challenge into view and puts the focus on it. */
  protected openCard(id: number): void {
    // A card the filter hides is not on the board, so show everything first.
    if (!this.card(id)) {
      this.setFilter(NO_FILTER);
    }
    setTimeout(() => {
      this.card(id)?.scrollIntoView?.({ block: 'center' });
      this.card(id)?.focus();
    });
  }

  protected toggleHelp(open = !this.helpOpen()): void {
    if (open === this.helpOpen()) {
      return;
    }
    if (open) {
      this.focusBeforeHelp = document.activeElement as HTMLElement | null;
    }
    this.helpOpen.set(open);
    // Move the focus into the dialog when it opens, and back where it was when it closes.
    setTimeout(() =>
      open
        ? this.host.querySelector<HTMLElement>('.help .close')?.focus()
        : this.focusBeforeHelp?.focus(),
    );
  }

  /** By hand: with the base href, following "#board" would load the front page. */
  protected skipToBoard(event: Event): void {
    event.preventDefault();
    this.host.querySelector<HTMLElement>('.board')?.focus();
  }

  protected focusMePicker(): void {
    this.host.querySelector<HTMLElement>('.me-picker')?.focus();
  }

  protected dismissWelcome(): void {
    rememberWelcome(true);
    this.welcome.set(false);
    // The Dismiss button is about to go; park the focus where the card can be opened again.
    this.host.querySelector<HTMLElement>('.help-button')?.focus();
  }

  protected showWelcome(): void {
    rememberWelcome(false);
    this.welcome.set(true);
    this.toggleHelp(false);
  }

  /** The dialog is modal, so Tab goes round inside it instead of on to the page behind. */
  private trapFocus(event: KeyboardEvent): void {
    const controls = [...this.host.querySelectorAll<HTMLElement>('.help input, .help button')];
    const at = controls.indexOf(document.activeElement as HTMLElement);
    const leaving = event.shiftKey ? at <= 0 : at === -1 || at === controls.length - 1;
    if (leaving) {
      event.preventDefault();
      controls[event.shiftKey ? controls.length - 1 : 0]?.focus();
    }
  }

  protected onKey(event: KeyboardEvent): void {
    this.settle(null);
    if (event.key === 'Tab' && this.helpOpen()) {
      this.trapFocus(event);
      return;
    }
    const shortcut = shortcutFor(event);
    // A key that is held down walks the cards, but must not save or toggle over and over.
    if (!shortcut || (event.repeat && shortcut.kind !== 'move')) {
      return;
    }
    if (shortcut.kind === 'help') {
      this.toggleHelp();
      return;
    }
    if (shortcut.kind === 'close') {
      this.toggleHelp(false);
      return;
    }
    // The help key always works, so the shortcuts can be switched back on from the dialog.
    if (!this.shortcutsOn() || this.helpOpen()) {
      return;
    }
    if (shortcut.kind === 'assistant') {
      // Otherwise the "/" would also be typed into the question box.
      event.preventDefault();
      this.expandPanel('assistant');
      this.assistant()?.focus();
      return;
    }
    if (shortcut.kind === 'undo') {
      this.undo();
      return;
    }
    const cards = [...this.host.querySelectorAll<HTMLElement>('app-challenge-card article')];
    const focused = cards.indexOf(document.activeElement as HTMLElement);
    if (shortcut.kind === 'move') {
      const next =
        focused === -1 ? (shortcut.step > 0 ? 0 : cards.length - 1) : focused + shortcut.step;
      cards[Math.min(Math.max(next, 0), cards.length - 1)]?.focus();
      return;
    }

    // Everything below acts on the focused card.
    const challenge = this.challenges()?.find(
      (c) => String(c.id) === cards[focused]?.dataset['id'],
    );
    if (!challenge) {
      return;
    }
    if (shortcut.kind === 'status') {
      this.save(challenge, { status: shortcut.status }, true);
    } else if (shortcut.kind === 'timer') {
      // A solved card has no timer button either.
      if (challenge.status !== 'SOLVED') {
        if (this.timers()[challenge.id]) {
          this.stopTimer(challenge);
        } else {
          this.startTimer(challenge);
        }
      }
    } else if (shortcut.kind === 'assignMe') {
      if (this.me()) {
        this.save(challenge, { assignee: this.me() }, true);
      } else {
        this.error.set('Pick who you are at the top of the page first, then press m again.');
      }
    } else if (shortcut.kind === 'firstBlood' && challenge.status === 'SOLVED') {
      this.save(challenge, { firstBlood: !challenge.firstBlood }, true);
    } else if (shortcut.kind === 'expand') {
      // Only a compact card has this button.
      cards[focused].querySelector<HTMLElement>('.name-toggle')?.click();
    }
  }

  /** A collapsed panel cannot take the focus, so open it first. */
  private expandPanel(key: string): void {
    this.panels()
      .find((panel) => panel.key() === key)
      ?.expand();
  }

  private card(id: number): HTMLElement | null {
    return this.host.querySelector<HTMLElement>(`app-challenge-card article[data-id="${id}"]`);
  }

  /** Works out what was gained since the last game state and shows it for a few seconds. */
  private showGains(before: Game, after: Game): void {
    const changes = gameChanges(before, after);
    const toasts = [
      ...changes.milestones.map((percent) => ({
        text: `Team milestone: ${percent}% of the points!`,
        big: true,
      })),
      ...changes.levelUps.map((levelUp) => ({
        text: `${levelUp.name} reached level ${levelUp.level}!`,
        big: false,
      })),
      ...changes.badges.map((badge) => ({
        text: `${badge.name} earned the ${badge.title} badge!`,
        big: false,
      })),
    ];
    if (toasts.length === 0 && changes.movedUp.length === 0) {
      return;
    }
    this.gameChanges.set(changes);
    this.toasts.set(toasts);
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.gameChanges.set(NO_CHANGES);
      this.toasts.set([]);
    }, 5000);
  }

  /** @returns true when there was something to celebrate, which was then also announced */
  private celebrate(before: Challenge, after: Challenge): boolean {
    const solvedNow = after.status === 'SOLVED' && before.status !== 'SOLVED';
    const firstBloodNow = after.firstBlood && !before.firstBlood;
    if (!solvedNow && !firstBloodNow) {
      return false;
    }
    this.celebration.set({ id: after.id, kind: firstBloodNow ? 'first-blood' : 'solved' });
    this.announcement.set(
      firstBloodNow
        ? `First blood on ${after.name}!`
        : `${after.name} solved, plus ${after.points} points.`,
    );
    clearTimeout(this.celebrationTimer);
    this.celebrationTimer = setTimeout(() => this.celebration.set(null), 2000);
    return true;
  }

  private selectEvent(eventId: number): void {
    this.selectedEventId.set(eventId);
    const view = readView(eventId);
    this.chosenFilter.set(view.filter);
    this.sort.set(view.sort);
    this.clearEvent();
    this.latest('board', eventId, this.hub.getChallenges(eventId)).subscribe({
      next: (challenges) => {
        // Ignore the answer when the user already switched to another event.
        if (this.selectedEventId() === eventId) {
          this.welcomeBack(challenges);
          this.challenges.set(challenges);
          this.lastLoaded.set(new Date());
        }
      },
      error: (response: HttpErrorResponse) => this.boardFailed(response, eventId),
    });
    this.loadNumbers(eventId);
  }

  /** Takes away everything that belongs to the event that is being left. */
  private clearEvent(): void {
    this.removalAsked?.unsubscribe();
    this.challenges.set(null);
    this.capacity.set(null);
    this.progress.set(null);
    this.game.set(null);
    this.activities.set(null);
    this.attention.set(null);
    this.plan.set(null);
    this.pin.set(undefined);
    this.timers.set({});
    this.failed.set(new Set());
    this.notes.set({});
    this.noteDetails.set(null);
    this.drafts.set({});
    this.flagDrafts.set({});
    this.unsavedNotes.set(new Map());
    // The form would go on changing a challenge of the event that is being left.
    this.editing.set(null);
    this.celebration.set(null);
    // The same players are on every leaderboard, so their gains would show there too.
    this.gameChanges.set(NO_CHANGES);
    this.toasts.set([]);
    this.error.set('');
    this.notice.set('');
    this.hideUndoBar();
    // The banner is about the board that is being left.
    this.offline.set(false);
  }

  /** Capacity, progress, the game, the activity and the attention list follow from the board, so they load together. */
  private loadNumbers(eventId: number, celebrateGains = true): void {
    this.loadPanel('capacity', eventId);
    this.loadPanel('progress', eventId);
    this.latest('notes', eventId, this.hub.getNotes(eventId)).subscribe({
      next: (notes) => {
        if (this.selectedEventId() === eventId) {
          this.notes.set(notes);
        }
      },
      error: (response: HttpErrorResponse) => this.notesFailed(response, eventId),
    });
    if (this.noteDetailsWanted) {
      this.loadNoteDetails(eventId);
    }
    this.loadPanel('activity', eventId);
    this.loadPanel('attention', eventId);
    this.loadPanel('plan', eventId);
    this.loadPanel('leaderboard', eventId, celebrateGains);
    this.loadPin(eventId);
    this.loadTimers(eventId);
    this.loadStateStatus();
  }

  private loadStateStatus(): void {
    this.hub.getStateStatus().subscribe({
      next: (status) => this.saveError.set(status.lastError),
      // Silent: a backend that is away is reported by the board.
      error: () => {},
    });
  }

  private loadPin(eventId: number): void {
    this.latest('pin', eventId, this.hub.getPin(eventId)).subscribe({
      next: (pin) => {
        if (this.selectedEventId() !== eventId) {
          return;
        }
        const before = this.pin();
        this.pin.set(pin);
        if (before !== undefined && before?.text !== pin?.text) {
          this.warnOfPin();
        } else if (this.announcement() === PIN_CHANGED) {
          // Emptied, so the next change is new text and gets read out again.
          this.announcement.set('');
        }
      },
      // Silent: the message stays as it was, and the board reports a backend that is away.
      error: (response: HttpErrorResponse) => this.eventGone(response, eventId),
    });
  }

  /** The message itself is on the page, so it never replaces a warning that says more. */
  private warnOfPin(): void {
    const open = this.notice();
    // After yet another message, what the notice says about the text in the field is untrue.
    if (!open || open === PIN_CHANGED || open === this.pinNotice) {
      this.warn(PIN_CHANGED);
    } else if (this.announcement() !== open) {
      this.announcement.set(PIN_CHANGED);
    }
  }

  /** The notice about a refused pin, so the save that settles it can take it away. */
  private pinNotice = '';

  /** A blank text removes the pinned message. */
  protected savePin(text: string): void {
    const eventId = this.selectedEventId();
    if (eventId === null) {
      return;
    }
    this.error.set('');
    const seen = this.pin();
    const expected = seen === undefined ? undefined : (seen?.updatedAt ?? null);
    this.hub.setPin(eventId, text, this.me() || undefined, expected).subscribe({
      next: (pin) => {
        if (this.selectedEventId() === eventId) {
          this.markChanged('pin', eventId);
          this.pin.set(pin);
          this.announcement.set(pin ? 'Message pinned.' : 'Pin removed.');
          if (this.notice() === this.pinNotice) {
            this.notice.set('');
          }
        }
      },
      error: (response: HttpErrorResponse) => {
        const current: Pin | undefined = response.status === 409 ? response.error?.pin : undefined;
        if (current && this.selectedEventId() === eventId) {
          this.pinRefused(current, text);
        } else {
          this.saveFailed(response, 'Could not save the pinned message', 'the server refused it');
        }
      },
    });
  }

  /** Somebody pinned another message than the one on this page: show it, and let the user decide. */
  private pinRefused(current: Pin, text: string): void {
    const eventId = this.selectedEventId();
    if (text) {
      this.adminPanel()?.keepPinDraft(current, text);
    }
    this.markChanged('pin', eventId);
    this.pin.set(current);
    const who = current.author ?? 'Somebody';
    this.pinNotice = text
      ? `${who} pinned something else while you were typing. ` +
        'Your text is still in the field: save again to replace it.'
      : `${who} pinned something else, so nothing was removed. Remove again to take that away.`;
    this.warn(this.pinNotice);
  }

  /** Asks for the numbers of one panel; also what its "Try again" does. */
  protected loadPanel(key: PanelKey, eventId: number, celebrateGains = true): void {
    const load = <T>(request: Observable<T>, show: (data: T) => void) =>
      this.latest(key, eventId, request).subscribe({
        next: (data) => {
          if (this.selectedEventId() === eventId) {
            this.panelLoaded(key);
            show(data);
          }
        },
        error: (response: HttpErrorResponse) => this.panelFailed(key, eventId, response),
      });
    switch (key) {
      case 'capacity':
        load(this.hub.getCapacity(eventId), (capacity) => this.capacity.set(capacity));
        break;
      case 'progress':
        load(this.hub.getProgress(eventId), (progress) => this.progress.set(progress));
        break;
      case 'activity':
        load(this.hub.getActivity(eventId), (activities) => this.activities.set(activities));
        break;
      case 'attention':
        load(this.hub.getAttention(eventId), (attention) => this.attention.set(attention));
        break;
      case 'plan':
        load(this.hub.getPlan(eventId), (plan) => this.plan.set(plan));
        break;
      case 'leaderboard':
        load(this.hub.getGame(eventId), (game) => {
          const before = this.game();
          this.game.set(game);
          // Only a change on the board is a gain; the first load of an event is not, and
          // neither is getting back what an undo restores.
          if (before && celebrateGains) {
            this.showGains(before, game);
          }
        });
        break;
    }
  }

  private panelLoaded(key: PanelKey): void {
    if (!this.failed().has(key)) {
      return;
    }
    // The "Try again" button is about to go; the keyboard focus must not go with it.
    const section = this.host.querySelector<HTMLElement>(`#panel-${key}`);
    if (section?.querySelector('app-panel-failure')?.contains(document.activeElement)) {
      section.focus();
    }
    this.failed.update((failed) => new Set([...failed].filter((other) => other !== key)));
  }

  private panelFailed(key: PanelKey, eventId: number, response: HttpErrorResponse): void {
    // A backend that is away is the whole page's problem, not this panel's.
    if (isConnectionFailure(response)) {
      this.loadFailed(response);
      return;
    }
    if (
      this.eventGone(response, eventId) ||
      this.selectedEventId() !== eventId ||
      this.failed().has(key)
    ) {
      return;
    }
    this.failed.update((failed) => new Set(failed).add(key));
    this.announcement.set(`Could not load ${PANEL_NOUNS[key]}.`);
  }
}
