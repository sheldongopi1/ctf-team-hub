import { Component, input, output } from '@angular/core';

/** Stands in a panel section when its numbers did not arrive, or above numbers that are old. */
@Component({
  selector: 'app-panel-failure',
  styleUrl: './panel-failure.css',
  templateUrl: './panel-failure.html',
})
export class PanelFailure {
  /** What did not load, as it reads in the sentence: "the capacity". */
  readonly what = input.required<string>();
  /** True while older numbers are still shown below this line. */
  readonly stale = input.required<boolean>();
  readonly retry = output();
}
