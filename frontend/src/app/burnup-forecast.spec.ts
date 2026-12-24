import { forecast } from './burnup-forecast';
import { Progress } from './hub.service';

/** A ten hour event with a series that stops `hours` after the start. */
function progress(hours: number, solvedPoints: number, totalPoints = 2800): Progress {
  const at = (h: number) => new Date(Date.UTC(2027, 0, 16, 9) + h * 3_600_000).toISOString();
  return {
    start: at(0),
    end: at(10),
    totalPoints,
    totalByCategory: { WEB: totalPoints },
    points: [{ time: at(hours), solvedPoints, solvedByCategory: { WEB: solvedPoints } }],
  };
}

describe('forecast', () => {
  it('extends the pace so far to the end of the event', () => {
    expect(forecast(progress(5, 600))).toEqual({
      pace: 120,
      points: 1200,
      endHour: 10,
      fullHour: null,
    });
  });

  it('stops at the total and says when everything is solved', () => {
    expect(forecast(progress(4, 1600))).toEqual({
      pace: 400,
      points: 2800,
      endHour: 10,
      fullHour: 7,
    });
  });

  it('takes the elapsed hours from the caller when given', () => {
    expect(forecast(progress(5, 600), 6)?.pace).toBe(100);
  });

  it('says nothing before the start', () => {
    expect(forecast(progress(0, 0))).toBeNull();
  });

  it('says nothing once the event has ended', () => {
    expect(forecast(progress(10, 600))).toBeNull();
  });

  it('says nothing in the first hour', () => {
    expect(forecast(progress(0.5, 100))).toBeNull();
  });

  it('says nothing while nothing is solved', () => {
    expect(forecast(progress(5, 0))).toBeNull();
  });

  it('says nothing when everything is solved already', () => {
    expect(forecast(progress(5, 2800))).toBeNull();
  });
});
