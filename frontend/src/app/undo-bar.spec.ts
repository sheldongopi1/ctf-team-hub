import { Challenge } from './hub.service';
import { changeSentence, undoPatch, withoutChange } from './undo-bar';

const card: Challenge = {
  id: 2,
  eventId: 1,
  name: 'Baby RSA',
  category: 'CRYPTO',
  points: 200,
  status: 'OPEN',
  assignee: null,
  estimateHours: 1,
  hoursSpent: 0,
  solvedAt: null,
  firstBlood: false,
};

describe('changeSentence', () => {
  it.each<[Partial<Challenge>, Partial<Challenge>, string]>([
    [{}, { status: 'SOLVED' }, 'Baby RSA set to Solved.'],
    [{}, { assignee: 'Maya' }, 'Baby RSA assigned to Maya.'],
    [{ assignee: 'Maya' }, { assignee: null }, 'Baby RSA no longer assigned.'],
    [{}, { hoursSpent: 2.5 }, 'Baby RSA hours set to 2.5.'],
    [{}, { firstBlood: true }, 'Baby RSA marked as first blood.'],
    [{ firstBlood: true }, { firstBlood: false }, 'Baby RSA first blood removed.'],
    [
      {},
      { status: 'IN_PROGRESS', assignee: 'Maya' },
      'Baby RSA set to In progress, assigned to Maya.',
    ],
  ])('describes the change from %o to %o', (from, to, sentence) => {
    expect(changeSentence({ ...card, ...from }, { ...card, ...from, ...to })).toBe(sentence);
  });

  it('has nothing to say when none of the four values moved', () => {
    expect(changeSentence(card, { ...card, points: 300 })).toBeNull();
  });
});

describe('the step that an undo takes back', () => {
  /** What the undo of this change sends, when the page had `before` and the server says `after`. */
  const undoOf = (
    change: Parameters<typeof withoutChange>[1],
    from: Partial<Challenge>,
    to: Partial<Challenge>,
  ) => {
    const after = { ...card, ...to };
    return undoPatch(withoutChange({ ...card, ...from }, change, after), after);
  };

  it('has only what the change did, not what a teammate did meanwhile', () => {
    expect(
      undoOf(
        { status: 'STUCK' },
        { status: 'IN_PROGRESS', assignee: 'Maya', hoursSpent: 1 },
        { status: 'STUCK', assignee: 'Jax', hoursSpent: 3 },
      ),
    ).toEqual({ status: 'IN_PROGRESS' });
  });

  it('has the fields that moved along with a status', () => {
    expect(
      undoOf({ status: 'OPEN' }, { status: 'SOLVED', assignee: 'Maya', firstBlood: true }, {}),
    ).toEqual({ status: 'SOLVED', assignee: 'Maya', firstBlood: true });
  });

  it('goes back to the old total after added hours', () => {
    expect(undoOf({ addHours: 0.5 }, { hoursSpent: 2 }, { hoursSpent: 2.5 })).toEqual({
      hoursSpent: 2,
    });
  });
});
