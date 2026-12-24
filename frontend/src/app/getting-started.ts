import { Component, computed, input, output } from '@angular/core';
import { Challenge } from './hub.service';

export const WELCOME_KEY = 'ctfhub.welcome';
/** Raise it to show the card again, also to people who dismissed an older one. */
const WELCOME_VERSION = 1;

export function welcomeDismissed(): boolean {
  try {
    return Number(localStorage.getItem(WELCOME_KEY)) >= WELCOME_VERSION;
  } catch {
    return false;
  }
}

export function rememberWelcome(dismissed: boolean): void {
  try {
    if (dismissed) {
      localStorage.setItem(WELCOME_KEY, String(WELCOME_VERSION));
    } else {
      localStorage.removeItem(WELCOME_KEY);
    }
  } catch {
    // Storage is refused: the card then shows again on the next visit.
  }
}

/** The steps that can be checked off, for the player picked as "I am". */
export function doneSteps(me: string, challenges: Pick<Challenge, 'assignee' | 'status'>[]) {
  return {
    name: me !== '',
    pickedUp:
      me !== '' &&
      challenges.some(
        (c) => c.assignee === me && (c.status === 'IN_PROGRESS' || c.status === 'STUCK'),
      ),
  };
}

/** Tells a first-time visitor where to start. It has no live role: it must not interrupt. */
@Component({
  selector: 'app-getting-started',
  templateUrl: './getting-started.html',
  styleUrl: './getting-started.css',
})
export class GettingStarted {
  readonly me = input.required<string>();
  readonly challenges = input.required<Challenge[]>();
  readonly chooseName = output<void>();
  readonly showShortcuts = output<void>();
  readonly dismiss = output<void>();

  protected readonly done = computed(() => doneSteps(this.me(), this.challenges()));
  protected readonly allDone = computed(() => this.done().name && this.done().pickedUp);
}
