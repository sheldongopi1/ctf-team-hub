import { DatePipe } from '@angular/common';
import { Component, computed, input, signal } from '@angular/core';
import { Activity } from './hub.service';

/** How many entries show before the visitor asks for all of them. */
const SHORT_LIST = 6;

/** The newest changes on the board: who did what, and when. */
@Component({
  selector: 'app-activity-panel',
  imports: [DatePipe],
  styleUrl: './activity-panel.css',
  templateUrl: './activity-panel.html',
})
export class ActivityPanel {
  /** Newest first, as the backend sends them. */
  readonly activities = input.required<Activity[]>();

  protected readonly showAll = signal(false);
  protected readonly visible = computed(() =>
    this.showAll() ? this.activities() : this.activities().slice(0, SHORT_LIST),
  );
  protected readonly hiddenCount = computed(() => this.activities().length - SHORT_LIST);
}
