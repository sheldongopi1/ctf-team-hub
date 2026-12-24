import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Pin } from './hub.service';
import { PinnedMessage } from './pinned-message';

describe('PinnedMessage', () => {
  let fixture: ComponentFixture<PinnedMessage>;
  let el: HTMLElement;

  const show = async (pin: Pin | null) => {
    fixture.componentRef.setInput('pin', pin);
    await fixture.whenStable();
  };
  const text = (selector: string) => el.querySelector(selector)?.textContent;

  beforeEach(() => {
    fixture = TestBed.createComponent(PinnedMessage);
    el = fixture.nativeElement as HTMLElement;
  });

  it('shows the label, the message with its line breaks, the author and the time', async () => {
    const updatedAt = new Date();
    updatedAt.setHours(14, 5);

    await show({
      text: 'Flag format: NEB{...}\nGood luck',
      author: 'Maya',
      updatedAt: updatedAt.toISOString(),
    });

    expect(text('.label')).toBe('Pinned');
    expect(text('.text')).toBe('Flag format: NEB{...}\nGood luck');
    expect(text('.byline')?.trim()).toBe('by Maya at 14:05');
    // Not an alert and not a live region: the page does the announcing.
    expect(el.querySelector('[role], [aria-live]')).toBeNull();
  });

  it('leaves out what is not known', async () => {
    await show({ text: 'Hi', author: null, updatedAt: null });

    expect(el.querySelector('.byline')).toBeNull();
  });

  it('shows nothing when nothing is pinned', async () => {
    await show(null);

    expect(el.textContent?.trim()).toBe('');
  });

  it('lets a long name without spaces wrap', async () => {
    await show({ text: 'Hi', author: 'a'.repeat(40), updatedAt: null });

    expect(getComputedStyle(el.querySelector('.pin')!).overflowWrap).toBe('anywhere');
  });
});
