import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AttentionPanel } from './attention-panel';
import { AttentionItem } from './hub.service';

describe('AttentionPanel', () => {
  let fixture: ComponentFixture<AttentionPanel>;
  let el: HTMLElement;

  const show = async (items: AttentionItem[]) => {
    fixture.componentRef.setInput('items', items);
    await fixture.whenStable();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(AttentionPanel);
    el = fixture.nativeElement as HTMLElement;
  });

  it('lists every entry in the order given, with its kind in words', async () => {
    await show([
      { kind: 'STUCK_LONG', subject: 'Heap', text: 'Heap has been stuck for 3 h (Jax).' },
      { kind: 'OVERLOADED', subject: 'Jax', text: 'Jax is 1.5 h over capacity.' },
      { kind: 'UNASSIGNED_VALUE', subject: 'Lattice', text: 'Lattice is open.' },
      { kind: 'ENDING_SOON', subject: 'CTF', text: 'CTF ends soon.' },
    ]);

    expect([...el.querySelectorAll('li .kind')].map((s) => s.textContent)).toEqual([
      'Stuck',
      'Overloaded',
      'Open',
      'Ending soon',
    ]);
    expect(el.querySelector('li .text')?.textContent).toBe('Heap has been stuck for 3 h (Jax).');
    expect(el.querySelector('.empty')).toBeNull();
  });

  it('says so when nothing needs attention', async () => {
    await show([]);

    expect(el.querySelector('.empty')?.textContent).toContain('Nothing needs attention right now.');
    expect(el.querySelector('ol')).toBeNull();
  });

  const empty = () => el.querySelector('.empty')?.textContent?.trim();

  it('says the event has not started, not that all is well', async () => {
    fixture.componentRef.setInput('notStarted', true);
    await show([]);

    expect(empty()).toBe('The event has not started yet.');
  });

  it('says the event has ended, not that all is well', async () => {
    fixture.componentRef.setInput('ended', true);
    await show([]);

    expect(empty()).toBe('The event has ended.');
  });

  it('lists entries even outside the window', async () => {
    fixture.componentRef.setInput('ended', true);
    fixture.componentRef.setInput('notStarted', true);
    await show([{ kind: 'STUCK_LONG', subject: 'Heap', text: 'Heap is stuck.' }]);

    expect(empty()).toBeUndefined();
    expect(el.querySelectorAll('li')).toHaveLength(1);
  });

  it('lets a long name without spaces wrap', async () => {
    await show([]);
    expect(getComputedStyle(el.querySelector('aside')!).overflowWrap).toBe('anywhere');
  });
});
