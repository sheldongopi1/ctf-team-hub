import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BurnupChart, niceStep } from './burnup-chart';
import { Progress } from './hub.service';

// A four hour event, two hours in. 100 WEB points at hour one, 200 CRYPTO points at hour two.
const progress: Progress = {
  start: '2027-01-16T09:00:00Z',
  end: '2027-01-16T13:00:00Z',
  totalPoints: 800,
  totalByCategory: { WEB: 300, CRYPTO: 500 },
  points: [
    { time: '2027-01-16T09:00:00Z', solvedPoints: 0, solvedByCategory: { WEB: 0, CRYPTO: 0 } },
    { time: '2027-01-16T10:00:00Z', solvedPoints: 100, solvedByCategory: { WEB: 100, CRYPTO: 0 } },
    {
      time: '2027-01-16T11:00:00Z',
      solvedPoints: 300,
      solvedByCategory: { WEB: 100, CRYPTO: 200 },
    },
  ],
};

describe('niceStep', () => {
  it('picks a round gridline step', () => {
    expect(niceStep(2800)).toBe(1000);
    expect(niceStep(800)).toBe(200);
    expect(niceStep(350)).toBe(100);
    expect(niceStep(50)).toBe(20);
    expect(niceStep(0)).toBe(0.5);
  });
});

describe('BurnupChart', () => {
  let fixture: ComponentFixture<BurnupChart>;
  let el: HTMLElement;

  const tableValues = () =>
    [...el.querySelectorAll('tbody tr')].map((row) => row.lastElementChild?.textContent?.trim());
  /** The x and y of every corner of the line. */
  const corners = () =>
    (el.querySelector('.line')?.getAttribute('d') ?? '')
      .split(' ')
      .map((part) => part.slice(1).split(',').map(Number));

  beforeEach(async () => {
    fixture = TestBed.createComponent(BurnupChart);
    fixture.componentRef.setInput('progress', progress);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  it('shows the total with its target and every value in the table', () => {
    expect(el.querySelector('.hint')?.textContent).toContain('300 of 800 points');
    expect(el.querySelector('.target-label')?.textContent).toContain('Available: 800');
    expect(tableValues()).toEqual(['0', '100', '300']);
    expect(el.querySelector('tfoot')?.textContent).toContain('800');
  });

  it('draws a line that rises and stops halfway, because the event is half over', () => {
    const [first, second, third] = corners();

    expect(first[0]).toBe(48);
    // Two of four hours: halfway between the left edge (48) and the right edge (596).
    expect(third[0]).toBe(322);
    expect(second[1]).toBeLessThan(first[1]);
    expect(third[1]).toBeLessThan(second[1]);
  });

  it('says there is nothing to plot for an event without points', async () => {
    fixture.componentRef.setInput('progress', {
      ...progress,
      totalPoints: 0,
      totalByCategory: {},
      points: [{ time: progress.start, solvedPoints: 0, solvedByCategory: {} }],
    });
    fixture.componentRef.setInput('milestones', [
      { percent: 25, points: 0, reached: false, reachedAt: null },
    ]);
    await fixture.whenStable();

    expect(el.querySelector('.empty')?.textContent).toContain('No points to solve yet');
    expect(el.querySelector('svg')).toBeNull();
    expect(el.querySelector('.milestones')).toBeNull();
  });

  it('switches the line, the target and the table to one category', async () => {
    const picker = el.querySelector<HTMLSelectElement>('.category-picker')!;
    expect([...picker.options].map((o) => o.value)).toEqual(['ALL', 'WEB', 'CRYPTO']);

    picker.value = 'CRYPTO';
    picker.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(el.querySelector('.hint')?.textContent).toContain('200 of 500 points');
    expect(el.querySelector('.target-label')?.textContent).toContain('Available: 500');
    expect(tableValues()).toEqual(['0', '0', '200']);
  });

  it('goes back to all categories when the picked one is gone', async () => {
    const picker = el.querySelector<HTMLSelectElement>('.category-picker')!;
    picker.value = 'CRYPTO';
    picker.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.componentRef.setInput('progress', {
      ...progress,
      totalPoints: 300,
      totalByCategory: { WEB: 300 },
    });
    await fixture.whenStable();

    expect(picker.value).toBe('ALL');
    expect(el.querySelector('.target-label')?.textContent).toContain('Available: 300');
  });

  it('reads out a moment with the arrow keys', async () => {
    const svg = el.querySelector('svg')!;
    expect(el.querySelector('.tooltip')).toBeNull();

    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await fixture.whenStable();

    expect(el.querySelector('.tooltip')?.textContent).toContain('100 points');
    expect(el.querySelector('.tooltip')?.textContent).toContain('1 h in');
    expect(el.querySelector('.crosshair')).not.toBeNull();

    svg.dispatchEvent(new Event('blur'));
    await fixture.whenStable();

    expect(el.querySelector('.tooltip')).toBeNull();
  });
  it('draws the forecast, names it and puts it in words and in the table', () => {
    // 300 points in two of four hours, so 600 of 800 at the end.
    expect(el.querySelector('.forecast')?.getAttribute('d')).toMatch(/^M322\.0,\S+ L596\.0,/);
    expect(el.querySelector('.forecast-label')?.textContent?.trim()).toBe('forecast 600');
    expect(el.querySelector('.legend')?.textContent).toContain('Forecast at this pace');
    expect(el.querySelector('.forecast-text')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'At this pace (150 points per hour) the team ends on about 600 of 800 points.',
    );
    expect(el.querySelector('.forecast-row')?.textContent).toContain('Forecast at the end');
    expect(el.querySelector('.forecast-row')?.lastElementChild?.textContent?.trim()).toBe('600');
  });

  it('says when all is solved and moves the label under the target line', async () => {
    fixture.componentRef.setInput('progress', { ...progress, totalPoints: 450 });
    await fixture.whenStable();

    expect(el.querySelector('.forecast-text')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'At this pace the team solves everything about 1 h before the end.',
    );
    const labelY = (selector: string) => Number(el.querySelector(selector)?.getAttribute('y'));
    expect(labelY('.forecast-label')).toBeGreaterThan(labelY('.target-label') + 14);
  });

  it('shows no forecast once the event has ended', async () => {
    fixture.componentRef.setInput('progress', { ...progress, end: '2027-01-16T11:00:00Z' });
    await fixture.whenStable();

    for (const selector of ['.forecast', '.legend', '.forecast-text', '.forecast-row']) {
      expect(el.querySelector(selector)).toBeNull();
    }
  });

  it('says why there is no line before the event starts', async () => {
    fixture.componentRef.setInput('progress', {
      ...progress,
      points: [{ time: progress.start, solvedPoints: 0, solvedByCategory: {} }],
    });
    await fixture.whenStable();

    expect(el.querySelector('.hint')?.textContent).toContain('The event has not started yet.');
    expect(el.textContent).not.toContain('Hover the chart');
  });

  it('gives a pace below one point per hour a decimal', async () => {
    const pace = async (solvedPoints: number) => {
      fixture.componentRef.setInput('progress', {
        ...progress,
        points: [progress.points[0], { ...progress.points[2], solvedPoints }],
      });
      await fixture.whenStable();
      return el.querySelector('.forecast-text')?.textContent?.replace(/\s+/g, ' ');
    };

    // Two hours in.
    expect(await pace(0.6)).toContain('(0.3 points per hour)');
    expect(await pace(0.08)).toContain('(under 0.1 points per hour)');
  });
});
