import { DatePipe } from '@angular/common';
import { Component, computed, input, signal } from '@angular/core';
import { Activity } from './hub.service';

/** How many entries show before the visitor asks for all of them. */
const SHORT_LIST = 6;

type Filter = 'All' | 'Solves' | 'Board changes' | 'Notes';

/** Every kind that is not a solve or a note changed the board. */
function groupOf(kind: Activity['kind']): Filter {
  if (kind === 'SOLVED' || kind === 'FIRST_BLOOD') {
    return 'Solves';
  }
  return kind === 'NOTE_CHANGED' || kind === 'NOTE_CLEARED' ? 'Notes' : 'Board changes';
}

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

  protected readonly filters: Filter[] = ['All', 'Solves', 'Board changes', 'Notes'];
  protected readonly filter = signal<Filter>('All');
  protected readonly showAll = signal(false);
  private readonly matching = computed(() => {
    const filter = this.filter();
    return filter === 'All'
      ? this.activities()
      : this.activities().filter((activity) => groupOf(activity.kind) === filter);
  });
  protected readonly visible = computed(() =>
    this.showAll() ? this.matching() : this.matching().slice(0, SHORT_LIST),
  );
  protected readonly hiddenCount = computed(() => this.matching().length - SHORT_LIST);

  /** Another filter starts short again, like the first view. */
  protected select(filter: Filter): void {
    this.filter.set(filter);
    this.showAll.set(false);
  }
}
