import { Component, input, output } from '@angular/core';
import { Category, Challenge, ChallengeDetails, Player } from './hub.service';

export const CATEGORIES: Category[] = ['WEB', 'CRYPTO', 'PWN', 'REVERSING', 'FORENSICS', 'MISC'];

/**
 * The admin's tools: add or edit a challenge, and set how many hours a player has.
 * Like the cards, it only reports what the admin wants; the parent saves it.
 */
@Component({
  selector: 'app-admin-panel',
  styleUrl: './admin-panel.css',
  templateUrl: './admin-panel.html',
})
export class AdminPanel {
  readonly players = input.required<Player[]>();
  /** The challenge that is being edited; null means the form adds a new one. */
  readonly editing = input<Challenge | null>(null);
  readonly saved = output<ChallengeDetails>();
  readonly cancelled = output<void>();
  readonly hoursChanged = output<Player>();

  protected readonly categories = CATEGORIES;

  protected onSubmit(event: Event): void {
    event.preventDefault();
    const form = event.target as HTMLFormElement;
    const data = new FormData(form);
    const details: ChallengeDetails = {
      name: String(data.get('name') ?? '').trim(),
      category: data.get('category') as Category,
      points: Number(data.get('points')),
      estimateHours: Number(data.get('estimateHours')),
    };
    // The browser checks the fields too; this guards a submit that skipped that check.
    if (!details.name || !(details.points >= 1) || !(details.estimateHours > 0)) {
      return;
    }
    this.saved.emit(details);
    if (!this.editing()) {
      // Ready for the next challenge; category, points and estimate often stay the same.
      form.querySelector<HTMLInputElement>('[name=name]')!.value = '';
    }
  }

  protected onHours(player: Player, event: Event): void {
    const input = event.target as HTMLInputElement;
    const availableHours = input.valueAsNumber;
    // Show the saved value again until the server accepted the new one.
    input.value = String(player.availableHours);
    if (Number.isFinite(availableHours) && availableHours >= 0 && availableHours <= 48) {
      this.hoursChanged.emit({ name: player.name, availableHours });
    }
  }
}
