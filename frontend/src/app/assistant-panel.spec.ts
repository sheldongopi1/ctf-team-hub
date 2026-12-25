import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AssistantPanel, readLogs, writeLogs } from './assistant-panel';

describe('AssistantPanel', () => {
  let fixture: ComponentFixture<AssistantPanel>;
  let http: HttpTestingController;
  let el: HTMLElement;
  // Not known in most tests, so what they expect in the request does not depend on this computer.
  let timeZone: string | undefined;

  const typeAndSubmit = (text: string) => {
    el.querySelector<HTMLInputElement>('input')!.value = text;
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
  };

  const answer = (text: string, sources: string[] = []) => ({ text, sources, adapter: 'x' });
  const ask = async (question: string, text = 'ok', sources: string[] = []) => {
    typeAndSubmit(question);
    http.expectOne((r) => r.url.endsWith('/assistant')).flush(answer(text, sources));
    await fixture.whenStable();
  };
  const questions = () => [...el.querySelectorAll('.question')].map((q) => q.textContent);
  const reload = async () => {
    fixture.destroy();
    fixture = TestBed.createComponent(AssistantPanel);
    fixture.componentRef.setInput('eventId', 1);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  };
  const switchTo = async (eventId: number) => {
    fixture.componentRef.setInput('eventId', eventId);
    await fixture.whenStable();
  };

  beforeEach(async () => {
    sessionStorage.clear();
    timeZone = undefined;
    const real = Intl.DateTimeFormat.prototype.resolvedOptions;
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (
      this: Intl.DateTimeFormat,
    ) {
      return { ...real.call(this), timeZone: timeZone as string };
    });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(AssistantPanel);
    fixture.componentRef.setInput('eventId', 1);
    http = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    http.verify();
  });

  it('lets a long name without spaces wrap', async () => {
    expect(getComputedStyle(el.querySelector('aside')!).overflowWrap).toBe('anywhere');
  });

  it('sends the question and shows the answer with its sources and adapter', async () => {
    typeAndSubmit('  Who still has capacity?  ');
    await fixture.whenStable();

    expect(el.querySelector('.pending')?.textContent).toContain('Thinking');
    expect(el.querySelector<HTMLInputElement>('input')!.value).toBe('');
    const request = http.expectOne('/api/events/1/assistant');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ question: 'Who still has capacity?' });

    request.flush({
      text: '3 players still have capacity:\n- Sheldon: 6 h free',
      sources: ['getCapacity'],
      adapter: 'rule-based',
    });
    await fixture.whenStable();

    expect(el.querySelector('.question')?.textContent).toBe('Who still has capacity?');
    expect(el.querySelector('.answer')?.textContent).toContain('Sheldon: 6 h free');
    expect(el.querySelector('.meta')?.textContent).toContain('Based on:');
    expect(el.querySelector('.meta code')?.textContent).toBe('getCapacity');
    expect(el.querySelector('.meta')?.textContent).toContain('Answered by: rule-based');
  });

  it('asks an example question with one click', async () => {
    el.querySelector<HTMLButtonElement>('.examples button')!.click();

    const request = http.expectOne('/api/events/1/assistant');
    expect(request.request.body).toEqual({ question: 'Who still has capacity?' });
    request.flush({ text: 'Help text', sources: [], adapter: 'rule-based' });
    await fixture.whenStable();

    expect(el.querySelector('.meta')?.textContent).toContain('no hub data');
  });

  it('does not send an empty question or a second one while waiting', async () => {
    typeAndSubmit('   ');
    http.expectNone('/api/events/1/assistant');

    typeAndSubmit('first');
    typeAndSubmit('second');
    await fixture.whenStable();

    http.expectOne('/api/events/1/assistant').flush({ text: 'ok', sources: [], adapter: 'x' });
    expect(el.querySelectorAll('.question')).toHaveLength(1);
  });

  it('says so when the assistant cannot be reached', async () => {
    typeAndSubmit('Who still has capacity?');
    http.expectOne('/api/events/1/assistant').error(new ProgressEvent('error'));
    await fixture.whenStable();

    expect(el.querySelector('.failed')?.textContent).toContain('could not be reached');
    expect(el.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(false);
  });

  it('offers six example questions', () => {
    const examples = [...el.querySelectorAll('.examples button')].map((b) => b.textContent?.trim());
    expect(examples).toHaveLength(6);
    expect(examples.slice(3)).toEqual([
      'Which challenges have notes?',
      'How did the event go?',
      'Who is leading?',
    ]);
  });

  it('says who is asking, or how to set it', async () => {
    const line = () => el.querySelector('.asking')?.textContent?.trim();
    expect(line()).toBe('Set "I am" to ask about your own work.');

    fixture.componentRef.setInput('asker', 'Maya');
    await fixture.whenStable();
    expect(line()).toBe('Asking as Maya.');
  });

  it('sends the "I am" name only when it is set', async () => {
    typeAndSubmit('q');
    const without = http.expectOne('/api/events/1/assistant');
    expect(JSON.stringify(without.request.body)).toBe('{"question":"q"}');
    without.flush(answer('ok'));

    fixture.componentRef.setInput('asker', 'Maya');
    typeAndSubmit('q');
    const withName = http.expectOne('/api/events/1/assistant');
    expect(withName.request.body).toEqual({ question: 'q', asker: 'Maya' });
    withName.flush(answer('ok'));
  });

  it('sends the time zone of the browser, for the times in the answer', () => {
    timeZone = 'Europe/Amsterdam';
    typeAndSubmit('What happened today?');

    const request = http.expectOne('/api/events/1/assistant');
    expect(request.request.body).toEqual({
      question: 'What happened today?',
      timeZone: 'Europe/Amsterdam',
    });
    request.flush(answer('ok'));
  });

  it('offers a first-person example once "I am" is set', async () => {
    fixture.componentRef.setInput('asker', 'Maya');
    await fixture.whenStable();

    const buttons = el.querySelectorAll<HTMLButtonElement>('.examples button');
    expect(buttons).toHaveLength(7);
    expect(buttons[6].textContent?.trim()).toBe('What should I do next?');
    buttons[6].click();
    const request = http.expectOne('/api/events/1/assistant');
    expect(request.request.body).toEqual({ question: 'What should I do next?', asker: 'Maya' });
    request.flush(answer('ok'));
  });

  it('lists the sources as separate items', async () => {
    await ask('q', 'ok', ['getChallenges', 'getNotes']);

    const items = [...el.querySelectorAll('.sources li')].map((li) => li.textContent?.trim());
    expect(items).toEqual(['getChallenges', 'getNotes']);
  });

  it('keeps the log per event over a reload, with the time of each answer', async () => {
    await ask('for one');
    await switchTo(2);
    expect(questions()).toEqual([]);
    await ask('for two');

    await reload();

    expect(questions()).toEqual(['for one']);
    expect(el.querySelector('time')?.textContent).toMatch(/^\d\d:\d\d$/);
    await switchTo(2);
    expect(questions()).toEqual(['for two']);
  });

  it('shows another event in a new live region, so its old answers are not read out', async () => {
    await ask('for one');
    const log = el.querySelector('.log');

    await switchTo(2);

    expect(el.querySelector('.log')).not.toBe(log);
  });

  it('puts a late answer in the log of the event it was asked in', async () => {
    typeAndSubmit('slow');
    await switchTo(2);
    http.expectOne('/api/events/1/assistant').flush(answer('late'));
    await fixture.whenStable();
    expect(questions()).toEqual([]);

    await switchTo(1);
    expect(el.querySelector('.answer')?.textContent).toContain('late');
  });

  it('does not store an exchange that is still waiting', async () => {
    typeAndSubmit('slow');
    await reload();

    expect(questions()).toEqual([]);
    http.expectOne('/api/events/1/assistant');
  });

  it('clears the log and moves focus to the question field', async () => {
    document.body.appendChild(el);
    expect(el.querySelector('.clear')).toBeNull();
    await ask('q');

    el.querySelector<HTMLButtonElement>('.clear')!.click();
    await fixture.whenStable();

    expect(questions()).toEqual([]);
    expect(el.querySelector('.clear')).toBeNull();
    expect(document.activeElement).toBe(el.querySelector('input'));
    expect(readLogs()['1']).toEqual([]);
    el.remove();
  });

  it('moves focus to the field when the question is blank', () => {
    document.body.appendChild(el);
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.focus();

    typeAndSubmit('   ');

    expect(document.activeElement).toBe(el.querySelector('input'));
    el.remove();
  });

  it('collapses an answer of more than 12 lines until asked to show all', async () => {
    await ask('short', Array(12).fill('line').join('\n'));
    expect(el.querySelector('.more')).toBeNull();

    await ask('long', Array(13).fill('line').join('\n'));
    const button = el.querySelector<HTMLButtonElement>('.more')!;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelectorAll('.collapsed')).toHaveLength(1);

    button.click();
    await fixture.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('.collapsed')).toBeNull();
  });

  const showAll = () => el.querySelector<HTMLButtonElement>('.show-all');
  const askCut = async (question: string) => {
    typeAndSubmit(question);
    http.expectOne('/api/events/1/assistant').flush({ ...answer('…and 8 more.'), cut: true });
    await fixture.whenStable();
  };

  it('offers "Show all" only under a cut answer', async () => {
    await ask('no field');
    typeAndSubmit('not cut');
    http.expectOne('/api/events/1/assistant').flush({ ...answer('ok'), cut: false });
    await fixture.whenStable();
    expect(showAll()).toBeNull();

    await askCut('What is open?');

    expect(el.querySelectorAll('.show-all')).toHaveLength(1);
    expect(showAll()!.textContent?.trim()).toBe('List them all');
    expect(showAll()!.getAttribute('aria-label')).toBe('List them all for: What is open?');
  });

  it('asks the same question with "show all" added, from the same asker and zone', async () => {
    timeZone = 'Europe/Amsterdam';
    fixture.componentRef.setInput('asker', 'Maya');
    await askCut('What is open?');
    document.body.appendChild(el);
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;

    showAll()!.focus();
    showAll()!.click();
    await fixture.whenStable();

    expect(showAll()!.getAttribute('aria-disabled')).toBe('true');
    showAll()!.click();
    const request = http.expectOne('/api/events/1/assistant');
    expect(request.request.body).toEqual({
      question: 'What is open? show all',
      asker: 'Maya',
      timeZone: 'Europe/Amsterdam',
    });
    request.flush(answer('everything'));
    await fixture.whenStable();

    expect(questions()).toEqual(['What is open?', 'What is open? show all']);
    expect(showAll()!.getAttribute('aria-disabled')).toBe('false');
    expect(document.activeElement).toBe(showAll());
    expect(scroll.mock.contexts).toEqual([el.querySelector('.log > li:last-child')]);
    delete (Element.prototype as Partial<Element>).scrollIntoView;
    el.remove();
  });

  it('shows the whole list unfolded when it was asked for', async () => {
    await askCut('What is open?');

    showAll()!.click();
    await fixture.whenStable();
    const lines = Array.from({ length: 20 }, (_, i) => `- line ${i}`).join('\n');
    http.expectOne('/api/events/1/assistant').flush(answer(lines));
    await fixture.whenStable();

    expect(el.querySelector('.log > li:last-child .collapsed')).toBeNull();
    expect(el.querySelector('.log > li:last-child')!.textContent).toContain('line 19');
  });

  it('shows the normal error when "Show all" fails', async () => {
    await askCut('What is open?');

    showAll()!.click();
    http.expectOne('/api/events/1/assistant').error(new ProgressEvent('error'));
    await fixture.whenStable();

    expect(el.querySelector('.failed')?.textContent).toContain('could not be reached');
    expect(showAll()!.getAttribute('aria-disabled')).toBe('false');
  });
});

describe('assistant log storage', () => {
  const exchange = (question: string) => ({
    question,
    answer: { text: 'ok', sources: [], adapter: 'x' },
    failed: false,
    time: '2026-01-01T10:00:00.000Z',
  });

  beforeEach(() => sessionStorage.clear());

  it('keeps the last 20 answered exchanges of an event', () => {
    const list = Array.from({ length: 25 }, (_, i) => exchange(`q${i}`));

    writeLogs({ 1: [...list, { question: 'waiting', answer: null, failed: false }] });

    expect(readLogs()['1']).toEqual(list.slice(5));
  });

  it('counts unreadable storage as empty', () => {
    for (const broken of ['not json', 'null', '5']) {
      sessionStorage.setItem('ctfhub.assistant', broken);
      expect(readLogs()).toEqual({});
    }
    sessionStorage.setItem('ctfhub.assistant', '{"1":[null,{"question":"q"}],"2":"x"}');
    expect(readLogs()).toEqual({ 1: [], 2: [] });
  });
});
