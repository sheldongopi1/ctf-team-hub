import { DatePipe, DecimalPipe } from '@angular/common';
import { Component, computed, input, signal } from '@angular/core';
import { forecast } from './burnup-forecast';
import { Category, Milestone, Progress } from './hub.service';

/** The drawing area in SVG units. The SVG scales with its container. */
const WIDTH = 640;
const HEIGHT = 260;
const LEFT = 48;
// Room on the right for the milestone labels.
const RIGHT = 44;
const TOP = 28;
const BOTTOM = 32;
const HOUR = 3_600_000;

/** A round step (1, 2 or 5 times a power of ten) that gives about four gridlines. */
export function niceStep(max: number): number {
  const rough = Math.max(max, 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((m) => m * power >= rough) ?? 10;
  return step * power;
}

/** Whole points, but below one a decimal, so a slow team does not read as standing still. */
function formatPace(pace: number): string {
  if (pace >= 1) {
    return String(Math.round(pace));
  }
  return pace < 0.05 ? 'under 0.1' : pace.toFixed(1);
}

/**
 * Burn-up chart: points solved over time against the points available.
 * Hand-written SVG, because one line chart does not need a chart library.
 */
@Component({
  selector: 'app-burnup-chart',
  imports: [DatePipe, DecimalPipe],
  styleUrl: './burnup-chart.css',
  templateUrl: './burnup-chart.html',
})
export class BurnupChart {
  readonly progress = input.required<Progress>();
  /** Team milestones, shown as marks on the right when the whole event is selected. */
  readonly milestones = input<Milestone[]>([]);

  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
  protected readonly plot = { left: LEFT, right: WIDTH - RIGHT, top: TOP, bottom: HEIGHT - BOTTOM };

  private readonly picked = signal<Category | 'ALL'>('ALL');
  /**
   * The category to show, or 'ALL' for the whole event. Also when the picked one is gone, because
   * its last challenge was deleted: the dropdown has no option for it any more.
   */
  protected readonly selected = computed(() => {
    const picked = this.picked();
    return picked !== 'ALL' && this.categories().includes(picked) ? picked : 'ALL';
  });
  /** Index of the sample under the pointer or keyboard cursor; null when none. */
  protected readonly active = signal<number | null>(null);

  protected readonly categories = computed(
    () => Object.keys(this.progress().totalByCategory) as Category[],
  );

  /** Points available for the current selection: the target line. */
  protected readonly target = computed(() => {
    const selected = this.selected();
    return selected === 'ALL'
      ? this.progress().totalPoints
      : (this.progress().totalByCategory[selected] ?? 0);
  });

  /** One row per sample: what the table shows and what the line is drawn from. */
  protected readonly samples = computed(() => {
    const { start, end, points } = this.progress();
    const startMs = Date.parse(start);
    const duration = Math.max(Date.parse(end) - startMs, 1);
    const selected = this.selected();
    // A little headroom above the target keeps its label inside the plot.
    const top = Math.max(this.target(), 1) * 1.1;
    return points.map((point) => {
      const value =
        selected === 'ALL' ? point.solvedPoints : (point.solvedByCategory[selected] ?? 0);
      const elapsed = Date.parse(point.time) - startMs;
      return {
        time: point.time,
        hours: elapsed / HOUR,
        value,
        x: LEFT + (elapsed / duration) * (WIDTH - LEFT - RIGHT),
        y: this.y(value, top),
      };
    });
  });

  protected readonly linePath = computed(() =>
    this.samples()
      .map((s, i) => `${i === 0 ? 'M' : 'L'}${s.x.toFixed(1)},${s.y.toFixed(1)}`)
      .join(' '),
  );

  protected readonly targetY = computed(() =>
    this.y(this.target(), Math.max(this.target(), 1) * 1.1),
  );

  protected readonly yTicks = computed(() => {
    const target = Math.max(this.target(), 1);
    const step = niceStep(target);
    const ticks = [];
    // Stop below the target, so a gridline label never collides with the target label.
    for (let value = 0; value < target * 0.95; value += step) {
      ticks.push({ value, y: this.y(value, target * 1.1) });
    }
    return ticks;
  });

  protected readonly xTicks = computed(() => {
    const { start, end } = this.progress();
    const hours = (Date.parse(end) - Date.parse(start)) / HOUR;
    return [0, 0.25, 0.5, 0.75, 1].map((part) => ({
      label: `${Math.round(hours * part * 10) / 10} h`,
      x: LEFT + part * (WIDTH - LEFT - RIGHT),
    }));
  });

  /** Milestones are shares of all points, so they only make sense for 'ALL'. The 100% one is the target line. */
  protected readonly milestoneMarks = computed(() =>
    this.selected() !== 'ALL'
      ? []
      : this.milestones()
          .filter((milestone) => milestone.percent < 100)
          .map((milestone) => ({
            ...milestone,
            y: this.y(milestone.points, Math.max(this.target(), 1) * 1.1),
          })),
  );

  /** The forecast for what is shown, with everything the chart, sentence and table need. */
  protected readonly forecast = computed(() => {
    const progress = this.progress();
    const last = this.last();
    const target = this.target();
    // The same rules for one category: hand over its points and its total.
    const result =
      last &&
      forecast({
        ...progress,
        totalPoints: target,
        points: [{ time: last.time, solvedPoints: last.value, solvedByCategory: {} }],
      });
    if (!result) {
      return null;
    }
    const x = (hour: number) => LEFT + (hour / result.endHour) * (WIDTH - LEFT - RIGHT);
    const y = this.y(result.points, Math.max(target, 1) * 1.1);
    const { fullHour, endHour } = result;
    // Keep the slope equal to the pace: once all is solved, the line runs flat to the end.
    const corner = fullHour === null ? '' : ` L${x(fullHour).toFixed(1)},${y.toFixed(1)}`;
    return {
      pace: formatPace(result.pace),
      points: Math.round(result.points),
      full: fullHour !== null,
      hours: fullHour ?? endHour,
      hoursToSpare: fullHour === null ? 0 : Math.round(endHour - fullHour),
      path: `M${last.x.toFixed(1)},${last.y.toFixed(1)}${corner} L${x(endHour).toFixed(1)},${y.toFixed(1)}`,
      // Above the line end, unless the label of the target line is already there.
      labelY: y - this.targetY() < 16 ? y + 16 : y - 6,
    };
  });

  /** True for an event without any points, whatever category is picked. */
  protected readonly empty = computed(() => this.progress().totalPoints === 0);

  /** Before the start there is only the sample at the start, so there is no line to see yet. */
  protected readonly notStarted = computed(() => this.progress().points.length < 2);

  protected readonly last = computed(() => this.samples().at(-1));
  protected readonly activeSample = computed(() => {
    const index = this.active();
    return index === null ? undefined : this.samples()[index];
  });

  protected onPicked(event: Event): void {
    this.picked.set((event.target as HTMLSelectElement).value as Category | 'ALL');
  }

  /** The crosshair snaps to the sample closest to the pointer, so nobody has to hit the line. */
  protected onPointer(event: PointerEvent): void {
    const box = (event.currentTarget as SVGElement).getBoundingClientRect();
    if (box.width === 0) {
      return;
    }
    const x = ((event.clientX - box.left) / box.width) * WIDTH;
    let closest = 0;
    this.samples().forEach((s, i) => {
      if (Math.abs(s.x - x) < Math.abs(this.samples()[closest].x - x)) {
        closest = i;
      }
    });
    this.active.set(closest);
  }

  /** Left and right arrows walk through the samples when the chart has focus. */
  protected onKey(event: KeyboardEvent): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) {
      return;
    }
    event.preventDefault();
    const lastIndex = this.samples().length - 1;
    const current = this.active() ?? (step > 0 ? -1 : lastIndex + 1);
    this.active.set(Math.min(Math.max(current + step, 0), lastIndex));
  }

  private y(value: number, top: number): number {
    return HEIGHT - BOTTOM - (value / top) * (HEIGHT - TOP - BOTTOM);
  }
}
