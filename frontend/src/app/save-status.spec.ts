import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SaveStatus } from './save-status';

describe('SaveStatus', () => {
  let fixture: ComponentFixture<SaveStatus>;
  let el: HTMLElement;

  const text = () => el.querySelector('[role=status]')!.textContent!.trim();
  const show = async (error: string | null) => {
    fixture.componentRef.setInput('error', error);
    await fixture.whenStable();
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(SaveStatus);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  it('says nothing when nothing is wrong', () => {
    expect(text()).toBe('');
  });

  it("warns with the server's text, without a way to dismiss it", async () => {
    await show('Saving failed (IOException). See the server log.');

    expect(text()).toBe(
      'Changes are not being saved to disk. Saving failed (IOException). See the server log. ' +
        'Ask an admin to check the hub, and download the state from the Admin panel to be safe.',
    );
    expect(el.querySelector('.warning')).not.toBeNull();
    expect(el.querySelector('button')).toBeNull();
  });

  it('shows one short line and keeps the rest closed under "What to do"', async () => {
    await show('Disk full.');

    const details = el.querySelector('details')!;
    expect(el.querySelector('.warning > p')?.textContent).toBe(
      'Changes are not being saved to disk.',
    );
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')?.getAttribute('aria-label')).toBe('What to do');
    expect(details.querySelector('p')?.textContent).toContain('Disk full. Ask an admin');
    expect(el.querySelector('.warning')?.closest('[role=status]')).not.toBeNull();
  });

  it('leaves the text alone while the error stays the same, so it is not read again', async () => {
    await show('Disk full.');
    let changes = 0;
    const observer = new MutationObserver((records) => (changes += records.length));
    observer.observe(el, { subtree: true, childList: true, characterData: true });

    await show('Disk full.');
    changes += observer.takeRecords().length;
    observer.disconnect();

    expect(changes).toBe(0);
  });

  it('says once that saving works again, until the next error', async () => {
    await show('Disk full.');
    await show(null);

    expect(text()).toBe('Saving works again.');
    expect(el.querySelector('.warning')).toBeNull();
    const message = el.querySelector('.visually-hidden');

    await show(null);
    expect(el.querySelector('.visually-hidden')).toBe(message);

    await show('Disk full.');
    expect(text()).toContain('not being saved');
    expect(text()).not.toContain('works again');
  });
});
