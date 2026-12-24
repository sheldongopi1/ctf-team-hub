import { Component, input } from '@angular/core';
import { PanelSection } from './panel-section';

/** Jump links to the panels on the page, and folding them all at once. */
@Component({
  selector: 'app-panel-nav',
  styleUrl: './panel-nav.css',
  templateUrl: './panel-nav.html',
})
export class PanelNav {
  readonly panels = input.required<readonly PanelSection[]>();

  protected jump(event: Event, panel: PanelSection): void {
    // Handled here, so the address bar does not collect a #fragment.
    event.preventDefault();
    panel.reveal();
  }

  protected setAll(collapsed: boolean): void {
    this.panels().forEach((panel) => panel.setCollapsed(collapsed));
  }
}
