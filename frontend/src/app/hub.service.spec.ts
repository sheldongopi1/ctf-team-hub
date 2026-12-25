import { Activity, Challenge, nextUpdate, otherActor } from './hub.service';

const base: Challenge = {
  id: 1,
  eventId: 1,
  name: 'Baby RSA',
  category: 'CRYPTO',
  points: 200,
  status: 'IN_PROGRESS',
  assignee: 'Sheldon',
  estimateHours: 3,
  hoursSpent: 2,
  solvedAt: null,
  firstBlood: false,
};

describe('otherActor', () => {
  const entry = (kind: Activity['kind'], text: string, actor: string | null): Activity => ({
    id: 1,
    eventId: 1,
    time: '2027-01-16T10:00:00Z',
    kind,
    challengeId: 1,
    challengeName: 'Baby RSA',
    player: 'Sheldon',
    text,
    actor,
  });

  it('is nobody for a flag entry, whose text starts with who did it', () => {
    const saved = 'Maya saved the flag for Baby RSA';
    const removed = 'Maya removed the flag from Baby RSA';

    expect(otherActor(entry('FLAG_SAVED', saved, 'Maya'))).toBeNull();
    expect(otherActor(entry('FLAG_REMOVED', removed, 'Maya'))).toBeNull();
    expect(otherActor(entry('FLAG_SAVED', 'The flag for Baby RSA was saved', null))).toBeNull();
    expect(otherActor(entry('STUCK', 'Baby RSA is stuck', 'Maya'))).toBe('Maya');
  });
});

describe('nextUpdate', () => {
  it('keeps every field the user did not touch', () => {
    expect(nextUpdate(base, { hoursSpent: 2.5 })).toEqual({
      status: 'IN_PROGRESS',
      assignee: 'Sheldon',
      hoursSpent: 2.5,
      firstBlood: false,
    });
  });

  it('starts an open challenge when someone is assigned', () => {
    const open: Challenge = { ...base, status: 'OPEN', assignee: null };

    expect(nextUpdate(open, { assignee: 'Maya' })).toMatchObject({
      status: 'IN_PROGRESS',
      assignee: 'Maya',
    });
  });

  it('drops the assignee when a challenge goes back to open', () => {
    expect(nextUpdate(base, { status: 'OPEN' }).assignee).toBeNull();
  });

  it('drops first blood when a challenge is no longer solved', () => {
    const solved: Challenge = { ...base, status: 'SOLVED', firstBlood: true };

    expect(nextUpdate(solved, { status: 'STUCK' }).firstBlood).toBe(false);
    expect(nextUpdate(solved, { hoursSpent: 3 }).firstBlood).toBe(true);
  });
});
