import { Challenge, nextUpdate } from './hub.service';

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
