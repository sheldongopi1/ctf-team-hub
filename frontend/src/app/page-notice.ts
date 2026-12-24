import { Component, input, output } from '@angular/core';

/**
 * A warning that must be seen but is not an error. It has no live role: the page's own
 * announcement region speaks its text, so it is read out once.
 */
@Component({
  selector: 'app-page-notice',
  templateUrl: './page-notice.html',
  styleUrl: './page-notice.css',
})
export class PageNotice {
  readonly text = input.required<string>();
  readonly dismiss = output<void>();
}
