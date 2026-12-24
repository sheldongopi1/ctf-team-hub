import { HttpInterceptorFn, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { App } from './app';
import { Challenge } from './hub.service';

const card = (id: number, name: string, extra: Partial<Challenge> = {}): Challenge => ({
  id,
  eventId: 1,
  name,
  category: 'MISC',
  points: 100,
  status: 'OPEN',
  assignee: null,
  estimateHours: 1,
  hoursSpent: 0,
  solvedAt: null,
  firstBlood: false,
  ...extra,
});

/** Only the board matters here, so the panels stay on their way. */
const quiet: HttpInterceptorFn = (request, next) =>
  /\/(capacity|progress|game|notes|activity|attention|plan|pin)$/.test(request.url)
    ? of()
    : next(request);

describe('accessibility of the page', () => {
  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let el: HTMLElement;

  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    el.querySelector<T>(selector)!;
  const name = (selector: string) => find(selector).getAttribute('aria-label');
  const press = (key: string, shiftKey = false) =>
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }),
    );
  /** Lets Angular render and the focus timeouts run. */
  const settle = async () => {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
  };
  const save = async (answer: Challenge) => {
    http.expectOne(`/api/challenges/${answer.id}`).flush(answer);
    await settle();
  };

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([quiet])), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(App);
    http = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement as HTMLElement;
    // Focus only works on elements that are in the page.
    document.body.appendChild(el);
    http
      .expectOne('/api/events')
      .flush([
        { id: 1, name: 'Nights', start: '2027-01-16T09:00:00Z', end: '2027-01-17T09:00:00Z' },
      ]);
    http.expectOne('/api/players').flush([{ name: 'Maya', availableHours: 8 }]);
    http.expectOne('/api/events/1/challenges').flush([card(1, 'Baby RSA'), card(2, 'Stack Smash')]);
    await settle();
  });

  afterEach(() => el.remove());

  it('names the controls of a card after the card', () => {
    const own = 'article[data-id="2"]';

    expect(name(`${own} .status`)).toBe('Status of Stack Smash');
    expect(name(`${own} .assignee`)).toBe('Assignee of Stack Smash');
    expect(name(`${own} .hours`)).toBe('Hours spent on Stack Smash');
    expect(name(`${own} summary`)).toBe('Notes for Stack Smash');
    expect(find(`${own} textarea`).getAttribute('aria-describedby')).toBe('notes-hint-2');
  });

  it('keeps the focus on the status field when a card moves to another column', async () => {
    const select = () => find<HTMLSelectElement>('article[data-id="1"] .status');
    select().focus();
    select().value = 'STUCK';
    select().dispatchEvent(new Event('change'));

    await save(card(1, 'Baby RSA', { status: 'STUCK' }));

    expect(document.activeElement).toBe(select());
  });

  it('keeps the focus on the card when the undo bar is dismissed', async () => {
    find<HTMLSelectElement>('article[data-id="1"] .status').value = 'STUCK';
    find('article[data-id="1"] .status').dispatchEvent(new Event('change'));
    await save(card(1, 'Baby RSA', { status: 'STUCK' }));
    const dismiss = find<HTMLButtonElement>('app-undo-bar .close');
    expect(dismiss.getAttribute('aria-label')).toBe('Dismiss undo');

    dismiss.focus();
    dismiss.click();
    await settle();

    expect(document.activeElement).toBe(find('article[data-id="1"]'));
  });

  it('parks the focus at the notices when an error is dismissed', async () => {
    find('article[data-id="1"] .status').dispatchEvent(new Event('change'));
    http.expectOne('/api/challenges/1').flush({}, { status: 400, statusText: 'Bad Request' });
    await settle();
    const dismiss = find<HTMLButtonElement>('[role=alert] .dismiss');
    expect(dismiss.getAttribute('aria-label')).toBe('Dismiss error');

    dismiss.focus();
    dismiss.click();
    await settle();

    expect(document.activeElement).toBe(find('.notices'));
  });

  it('moves the focus to the next card when the focused one is deleted', async () => {
    find<HTMLInputElement>('.admin-toggle input').click();
    await settle();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const remove = find<HTMLButtonElement>('article[data-id="1"] .delete');
    remove.focus();
    remove.click();
    http.expectOne('/api/challenges/1').flush(null);

    expect(document.activeElement).toBe(find('article[data-id="2"]'));
    http.expectOne('/api/events/1/challenges').flush([card(2, 'Stack Smash')]);
    confirm.mockRestore();
  });

  it('keeps Tab inside the shortcuts dialog', async () => {
    press('?');
    await settle();
    expect(document.activeElement).toBe(find('.help .close'));

    press('Tab');
    expect(document.activeElement).toBe(find('.help .shortcuts-toggle'));
    press('Tab', true);
    expect(document.activeElement).toBe(find('.help .close'));
  });

  it('does not undo with z while the shortcuts are off', async () => {
    find('article[data-id="1"] .status').dispatchEvent(new Event('change'));
    await save(card(1, 'Baby RSA', { status: 'STUCK' }));
    press('?');
    await settle();
    find<HTMLInputElement>('.shortcuts-toggle').click();
    press('Escape');
    await settle();

    press('z');

    http.expectNone('/api/challenges/1');
  });

  it('keeps the loading message inside a status region that was already there', () => {
    const region = [...el.querySelectorAll('[role=status]')].find((r) =>
      r.textContent?.includes('Loading the numbers'),
    );

    expect(region?.querySelector('.loading')).not.toBeNull();
  });
});
