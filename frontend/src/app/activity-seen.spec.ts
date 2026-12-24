import { readSeen, SEEN_KEY, writeSeen } from './activity-seen';

describe('the remembered activity time', () => {
  beforeEach(() => localStorage.removeItem(SEEN_KEY));
  afterEach(() => vi.restoreAllMocks());

  it('comes back per event and only moves forward', () => {
    expect(readSeen(1)).toBeNull();

    expect(writeSeen(1, 200)).toBe(true);
    writeSeen(2, 50);
    writeSeen(1, 100);

    expect(readSeen(1)).toBe(200);
    expect(readSeen(2)).toBe(50);
  });

  it('keeps at most 20 events and drops the oldest, never the one just written', () => {
    for (let id = 1; id <= 20; id++) {
      writeSeen(id, id * 10);
    }

    writeSeen(21, 1);

    expect(Object.keys(JSON.parse(localStorage.getItem(SEEN_KEY)!))).toHaveLength(20);
    expect(readSeen(1)).toBeNull();
    expect(readSeen(2)).toBe(20);
    expect(readSeen(21)).toBe(1);
  });

  it('ignores bad JSON and values that are not a time', () => {
    for (const bad of ['{nonsense', 'null', '7', '{"1":null}', '{"1":"x"}']) {
      localStorage.setItem(SEEN_KEY, bad);
      expect(readSeen(1)).toBeNull();
    }
  });

  it('does not break when the storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });

    expect(writeSeen(1, 100)).toBe(false);
    expect(readSeen(1)).toBeNull();
  });
});
