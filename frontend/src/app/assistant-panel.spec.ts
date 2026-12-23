import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AssistantPanel } from './assistant-panel';

describe('AssistantPanel', () => {
  let fixture: ComponentFixture<AssistantPanel>;
  let http: HttpTestingController;
  let el: HTMLElement;

  const typeAndSubmit = (text: string) => {
    el.querySelector<HTMLInputElement>('input')!.value = text;
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(AssistantPanel);
    fixture.componentRef.setInput('eventId', 1);
    http = TestBed.inject(HttpTestingController);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  afterEach(() => http.verify());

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
});
