import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  inject,
  input,
  linkedSignal,
} from '@angular/core';

/** One storage key for all panels: an object with `true` per collapsed panel key. */
const PANELS_KEY = 'ctfhub.panels';

export function readCollapsed(): Record<string, true> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(PANELS_KEY) ?? '{}');
    return Object.fromEntries(
      Object.entries(stored ?? {}).filter(([, collapsed]) => collapsed === true),
    );
  } catch {
    // Blocked or garbled storage: show everything.
    return {};
  }
}

export function writeCollapsed(key: string, collapsed: boolean): void {
  const stored = readCollapsed();
  if (collapsed) {
    stored[key] = true;
  } else {
    delete stored[key];
  }
  try {
    localStorage.setItem(PANELS_KEY, JSON.stringify(stored));
  } catch {
    // Not remembered, but the panel still folds.
  }
}

/** Makes the panel inside it collapsible. The content is hidden, never destroyed. */
@Component({
  selector: 'app-panel-section',
  styleUrl: './panel-section.css',
  templateUrl: './panel-section.html',
  host: {
    role: 'group',
    // The jump bar moves the focus here.
    tabindex: '-1',
    '[id]': "'panel-' + key()",
    '[attr.aria-label]': 'title()',
    // Otherwise the title input also shows as a tooltip over the whole panel.
    '[attr.title]': 'null',
  },
})
export class PanelSection {
  readonly key = input.required<string>();
  readonly title = input.required<string>();

  private readonly element: HTMLElement = inject(ElementRef).nativeElement;
  private readonly changeDetector = inject(ChangeDetectorRef);
  protected readonly collapsed = linkedSignal(() => readCollapsed()[this.key()] === true);

  setCollapsed(collapsed: boolean): void {
    this.collapsed.set(collapsed);
    writeCollapsed(this.key(), collapsed);
  }

  protected toggle(): void {
    this.setCollapsed(!this.collapsed());
  }

  /** Expands right away, so the caller can focus something inside the panel. */
  expand(): void {
    this.setCollapsed(false);
    this.changeDetector.detectChanges();
  }

  /** Expands the panel, brings it into view and moves the focus to it. */
  reveal(): void {
    this.expand();
    // Focus first without scrolling, or it would cut the smooth scroll short.
    this.element.focus({ preventScroll: true });
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.element.scrollIntoView?.({ behavior: still ? 'auto' : 'smooth', block: 'start' });
  }
}
