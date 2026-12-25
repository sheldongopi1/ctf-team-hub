import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';

export type Category = 'WEB' | 'CRYPTO' | 'PWN' | 'REVERSING' | 'FORENSICS' | 'MISC';
export type Status = 'OPEN' | 'IN_PROGRESS' | 'STUCK' | 'SOLVED';

/** One CTF competition with a fixed start and end. Dates arrive as ISO strings. */
export interface CtfEvent {
  id: number;
  name: string;
  start: string;
  end: string;
}

export interface Player {
  name: string;
  availableHours: number;
}

/** One CTF challenge, as the Spring Boot API returns it. */
export interface Challenge {
  id: number;
  eventId: number;
  name: string;
  category: Category;
  points: number;
  status: Status;
  assignee: string | null;
  estimateHours: number;
  hoursSpent: number;
  solvedAt: string | null;
  firstBlood: boolean;
  /** Where the challenge lives on the organisers' site; null or absent when not known. */
  link?: string | null;
  /** The flag the team found; null or absent when none is kept. */
  flag?: string | null;
}

/** What an admin fills in for a new event. The dates are ISO strings. */
export interface EventDetails {
  name: string;
  start: string;
  end: string;
}

/** What an admin sets on a challenge. The board fields (status, assignee, hours) are not in it. */
export interface ChallengeDetails {
  name: string;
  category: Category;
  points: number;
  estimateHours: number;
  /** Left out when there is none. */
  link?: string | null;
}

/** Hours of one player, or of the whole team. Calculated by the backend. */
export interface CapacityLine {
  name: string;
  availableHours: number;
  spentHours: number;
  plannedHours: number;
  remainingHours: number;
  overloaded: boolean;
}

export interface Capacity {
  players: CapacityLine[];
  team: CapacityLine;
}

/** Cumulative points solved at one moment. */
export interface ProgressPoint {
  time: string;
  solvedPoints: number;
  solvedByCategory: Partial<Record<Category, number>>;
}

/** Burn-up data of one event. Calculated by the backend. */
export interface Progress {
  start: string;
  end: string;
  totalPoints: number;
  totalByCategory: Partial<Record<Category, number>>;
  points: ProgressPoint[];
}

export interface Badge {
  code: string;
  title: string;
  description: string;
}

/** One player on the leaderboard. Calculated by the backend from the solved challenges. */
export interface PlayerScore {
  rank: number;
  name: string;
  xp: number;
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  solves: number;
  firstBloods: number;
  badges: Badge[];
}

/** A share of the event's points that the whole team works towards. */
export interface Milestone {
  percent: number;
  points: number;
  reached: boolean;
  reachedAt: string | null;
}

export interface Game {
  leaderboard: PlayerScore[];
  milestones: Milestone[];
}

/** One change on the board, as the activity log keeps it. */
export interface Activity {
  id: number;
  eventId: number;
  time: string;
  kind:
    | 'ADDED'
    | 'EDITED'
    | 'DELETED'
    | 'ASSIGNED'
    | 'STARTED'
    | 'STUCK'
    | 'UNSTUCK'
    | 'SOLVED'
    | 'FIRST_BLOOD'
    | 'REOPENED'
    | 'UNASSIGNED'
    | 'NOTE_CHANGED'
    | 'NOTE_CLEARED'
    | 'FLAG_SAVED'
    | 'FLAG_REMOVED';
  challengeId: number;
  challengeName: string;
  player: string | null;
  text: string;
  /** Who made the change; null or absent when not known. */
  actor?: string | null;
}

/** Who made the change, unless it is its player or the text of a note or flag names them already. */
export function otherActor({ actor, player, kind, text }: Activity): string | null {
  const note = kind === 'NOTE_CHANGED' || kind === 'NOTE_CLEARED';
  const flag = kind === 'FLAG_SAVED' || kind === 'FLAG_REMOVED';
  const named = (note && text.endsWith(` by ${actor}`)) || (flag && text.startsWith(`${actor} `));
  return !actor || actor === player || named ? null : actor;
}

/** A note with who wrote it last and when; the last two are null when unknown. */
export interface NoteDetails {
  text: string;
  author: string | null;
  updatedAt: string | null;
}

/** A running work timer; the player is null when nobody was picked. */
export interface Timer {
  player: string | null;
  startedAt: string;
}

/** The answer to a stop that counts: the challenge as it is stored now, and what went on top. */
export interface StoppedTimer {
  challenge: Challenge;
  /** 0 when no timer ran any more. */
  added: number;
}

/** Whether the hub keeps its data; lastError says why it is not on disk now. */
export interface StateStatus {
  file: boolean;
  lastSaved: string | null;
  lastError: string | null;
}

/** The message pinned on an event; the author and time are null when unknown. */
export interface Pin {
  text: string;
  author: string | null;
  updatedAt: string | null;
}

/** One thing the team should look at now. The backend decides what is on the list. */
export interface AttentionItem {
  kind: 'STUCK_LONG' | 'OVERLOADED' | 'LONG_TIMER' | 'UNASSIGNED_VALUE' | 'ENDING_SOON';
  subject: string;
  text: string;
}

/** Who could take which open challenge. A suggestion from the backend; nothing is assigned. */
export interface Plan {
  suggestions: {
    challengeId: number;
    challenge: string;
    player: string;
    points: number;
    estimateHours: number;
    reason: string;
  }[];
  leftOver: { challengeId: number; challenge: string; reason: string }[];
}

/** What the assistant answers, whichever adapter is behind it. */
export interface Answer {
  text: string;
  /** The read-only functions the answer is based on, for example "getCapacity". */
  sources: string[];
  adapter: string;
  /** True when the text ends with "…and N more": a list in it was cut. */
  cut?: boolean;
}

/** The fields a team member can change on the board. */
export interface ChallengeUpdate {
  status: Status;
  assignee: string | null;
  hoursSpent: number;
  firstBlood: boolean;
  /** Only there when the change is about the flag; null clears it. */
  flag?: string | null;
}

/**
 * What is sent for a change on a card: only the fields it is about, so an old copy of the card on
 * this page cannot undo what a teammate changed in the others. `addHours` goes on top of the hours
 * the server has, and is never sent together with `hoursSpent`.
 */
export type ChallengePatch = Partial<ChallengeUpdate> & {
  addHours?: number;
  /**
   * Goes with `flag`: the flag the user saw before typing, null for none. When another one is
   * there now, the server changes nothing and answers 409 with that one as `flag`.
   */
  expectedFlag?: string | null;
};

/**
 * What one change does to a card as this page knows it, with the fields that move along. The
 * server decides what is saved; the page uses this to tell its own step from a teammate's.
 * Kept as a plain function so the board rules can be tested without a component.
 */
export function nextUpdate(
  challenge: Challenge,
  change: Partial<ChallengeUpdate>,
): ChallengeUpdate {
  const update: ChallengeUpdate = {
    status: challenge.status,
    assignee: challenge.assignee,
    hoursSpent: challenge.hoursSpent,
    firstBlood: challenge.firstBlood,
    ...change,
  };
  // Picking someone for an open challenge means they start on it.
  if (change.assignee && challenge.status === 'OPEN' && change.status === undefined) {
    update.status = 'IN_PROGRESS';
  }
  if (update.status === 'OPEN') {
    update.assignee = null;
  }
  if (update.status !== 'SOLVED') {
    update.firstBlood = false;
  }
  return update;
}

/**
 * What an edit form changed, compared with the challenge it was filled with: only that is sent, so
 * an old form cannot undo what a teammate changed in the other fields.
 */
export function changedDetails(
  before: Challenge,
  form: ChallengeDetails,
): Partial<ChallengeDetails> {
  const link = form.link ?? null;
  return {
    // The form trims the name, and that alone is not a change.
    ...(form.name !== before.name.trim() && { name: form.name }),
    ...(form.category !== before.category && { category: form.category }),
    ...(form.points !== before.points && { points: form.points }),
    ...(form.estimateHours !== before.estimateHours && { estimateHours: form.estimateHours }),
    ...(link !== (before.link ?? null) && { link }),
  };
}

/** The same for the form of an event; the same moment can be written in more than one way. */
export function changedEvent(before: CtfEvent, form: EventDetails): Partial<EventDetails> {
  return {
    ...(form.name !== before.name.trim() && { name: form.name }),
    ...(Date.parse(form.start) !== Date.parse(before.start) && { start: form.start }),
    ...(Date.parse(form.end) !== Date.parse(before.end) && { end: form.end }),
  };
}

/** Talks to the backend. During `ng serve` the dev proxy forwards /api to Spring Boot. */
@Injectable({ providedIn: 'root' })
export class HubService {
  private readonly http = inject(HttpClient);
  /** A card fetches its own history, so this is how the page hears that the challenge is gone. */
  readonly challengeMissing = new Subject<number>();

  getEvents(): Observable<CtfEvent[]> {
    return this.http.get<CtfEvent[]>('/api/events');
  }

  getPlayers(): Observable<Player[]> {
    return this.http.get<Player[]>('/api/players');
  }

  getChallenges(eventId: number): Observable<Challenge[]> {
    return this.http.get<Challenge[]>(`/api/events/${eventId}/challenges`);
  }

  getCapacity(eventId: number): Observable<Capacity> {
    return this.http.get<Capacity>(`/api/events/${eventId}/capacity`);
  }

  getProgress(eventId: number): Observable<Progress> {
    return this.http.get<Progress>(`/api/events/${eventId}/progress`);
  }

  getGame(eventId: number): Observable<Game> {
    return this.http.get<Game>(`/api/events/${eventId}/game`);
  }

  /** Notes per challenge id; a challenge without a note is not in it. */
  getNotes(eventId: number): Observable<Record<number, string>> {
    return this.http.get<Record<number, string>>(`/api/events/${eventId}/notes`);
  }

  getNoteDetails(eventId: number): Observable<Record<number, NoteDetails>> {
    return this.http.get<Record<number, NoteDetails>>(`/api/events/${eventId}/notes/details`);
  }

  /** The author is left out when nobody is picked. */
  setNote(
    challengeId: number,
    text: string,
    author?: string,
  ): Observable<{ challengeId: number; text: string }> {
    return this.http.put<{ challengeId: number; text: string }>(
      `/api/challenges/${challengeId}/notes`,
      { text, author },
    );
  }

  /** null when nothing is pinned (the server answers 204). */
  getPin(eventId: number): Observable<Pin | null> {
    return this.http.get<Pin | null>(`/api/events/${eventId}/pin`);
  }

  /**
   * A blank text removes the message. `expected` is the time of the message this page last showed,
   * null for none: when another one is there now, the server changes nothing and answers 409 with
   * that one as `pin`. Left out, the text overwrites whatever is there.
   */
  setPin(
    eventId: number,
    text: string,
    author?: string,
    expected?: string | null,
  ): Observable<Pin | null> {
    return this.http.put<Pin | null>(`/api/events/${eventId}/pin`, { text, author, expected });
  }

  /** Running timers per challenge id; a challenge without one is not in it. */
  getTimers(eventId: number): Observable<Record<number, Timer>> {
    return this.http.get<Record<number, Timer>>(`/api/events/${eventId}/timers`);
  }

  /**
   * Answers with the running timer, which is an earlier one when there was one. A start time is
   * only given for a timer that an older version kept in the browser.
   */
  startTimer(challengeId: number, player?: string, startedAt?: string): Observable<Timer> {
    return this.http.put<Timer>(`/api/challenges/${challengeId}/timer`, { player, startedAt });
  }

  /**
   * Stops the timer and adds its time to the hours in one step on the server, so sending it again
   * is harmless. A timer that ran longer than `maxHours` is refused with a 409 that says how long
   * (`elapsedHours`). A backend from before this step only stops the timer and returns that.
   */
  countTimer(
    challengeId: number,
    solve: boolean,
    maxHours?: number,
  ): Observable<StoppedTimer | Timer | null> {
    const params = {
      count: true,
      ...(maxHours !== undefined && { maxHours }),
      ...(solve && { solve }),
    };
    return this.http.delete<StoppedTimer | Timer | null>(`/api/challenges/${challengeId}/timer`, {
      params,
    });
  }

  /** Stops the timer without counting it. null when no timer ran (the server answers 204). */
  stopTimer(challengeId: number): Observable<Timer | null> {
    return this.http.delete<Timer | null>(`/api/challenges/${challengeId}/timer`);
  }

  getActivity(eventId: number): Observable<Activity[]> {
    return this.http.get<Activity[]>(`/api/events/${eventId}/activity`);
  }

  /** Everything the log still has about one challenge, not cut to the newest of the event. */
  getChallengeActivity(challengeId: number): Observable<Activity[]> {
    return this.http.get<Activity[]>(`/api/challenges/${challengeId}/activity`).pipe(
      tap({
        error: (response: HttpErrorResponse) => {
          if (response.status === 404) {
            this.challengeMissing.next(challengeId);
          }
        },
      }),
    );
  }

  getAttention(eventId: number): Observable<AttentionItem[]> {
    return this.http.get<AttentionItem[]>(`/api/events/${eventId}/attention`);
  }

  getPlan(eventId: number): Observable<Plan> {
    return this.http.get<Plan>(`/api/events/${eventId}/plan`);
  }

  /** The time zone is for the times in the answer; without one they are in UTC. */
  askAssistant(
    eventId: number,
    question: string,
    asker = '',
    timeZone?: string,
  ): Observable<Answer> {
    const body = { question, asker: asker || undefined, timeZone };
    return this.http.post<Answer>(`/api/events/${eventId}/assistant`, body);
  }

  /** Changes only the fields that are sent, on the board or in the details. */
  patchChallenge(
    id: number,
    change: ChallengePatch | Partial<ChallengeDetails>,
  ): Observable<Challenge> {
    return this.http.patch<Challenge>(`/api/challenges/${id}`, change);
  }

  createEvent(details: EventDetails): Observable<CtfEvent> {
    return this.http.post<CtfEvent>('/api/events', details);
  }

  /** The whole state of the hub, as the backend wants it back in loadState. */
  getState(): Observable<unknown> {
    return this.http.get<unknown>('/api/state');
  }

  getStateStatus(): Observable<StateStatus> {
    return this.http.get<StateStatus>('/api/state/status');
  }

  /** Replaces the whole state of the hub. */
  loadState(state: unknown): Observable<void> {
    return this.http.put<void>('/api/state', state);
  }

  /** Changes only the fields that are sent. */
  patchEvent(eventId: number, change: Partial<EventDetails>): Observable<CtfEvent> {
    return this.http.patch<CtfEvent>(`/api/events/${eventId}`, change);
  }

  deleteEvent(eventId: number): Observable<void> {
    return this.http.delete<void>(`/api/events/${eventId}`);
  }

  createChallenge(eventId: number, details: ChallengeDetails): Observable<Challenge> {
    return this.http.post<Challenge>(`/api/events/${eventId}/challenges`, details);
  }

  /** All of them or none; a refusal names the line in its detail. */
  createChallenges(eventId: number, details: ChallengeDetails[]): Observable<Challenge[]> {
    return this.http.post<Challenge[]>(`/api/events/${eventId}/challenges/bulk`, details);
  }

  deleteChallenge(id: number): Observable<void> {
    return this.http.delete<void>(`/api/challenges/${id}`);
  }

  addPlayer(player: Player): Observable<Player> {
    return this.http.post<Player>('/api/players', player);
  }

  /** The new name goes everywhere the old one was used. */
  renamePlayer(name: string, newName: string): Observable<Player> {
    return this.http.post<Player>(`/api/players/${encodeURIComponent(name)}/rename`, {
      name: newName,
    });
  }

  /** Answers with what changed on the board, over all events. */
  removePlayer(name: string): Observable<{ unassigned: number; timersStopped: number }> {
    return this.http.delete<{ unassigned: number; timersStopped: number }>(
      `/api/players/${encodeURIComponent(name)}`,
    );
  }

  setAvailableHours(player: Player): Observable<Player> {
    return this.http.put<Player>(`/api/players/${encodeURIComponent(player.name)}`, {
      availableHours: player.availableHours,
    });
  }
}
