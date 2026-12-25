import { NO_FILTER } from './board-filter';
import { BoardView, FILTER_KEY, readView, writeView } from './board-filter-store';

const EMPTY: BoardView = { filter: NO_FILTER, sort: 'BOARD' };

describe('the stored board view', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('comes back as it was written, per event', () => {
    const first: BoardView = {
      filter: {
        category: 'WEB',
        onlyMine: true,
        search: 'rsa',
        assignee: 'Maya',
        hideSolved: true,
      },
      sort: 'VALUE',
    };
    const second: BoardView = { filter: { ...NO_FILTER, assignee: null }, sort: 'POINTS' };

    writeView(1, first);
    writeView(2, second);

    expect(readView(1)).toEqual(first);
    expect(readView(2)).toEqual(second);
    expect(readView(3)).toEqual(EMPTY);
  });

  it('ignores bad JSON and values that are no longer valid', () => {
    for (const bad of ['{nonsense', 'null', '7', '{"1":null}', '{"1":"x"}']) {
      sessionStorage.setItem(FILTER_KEY, bad);
      expect(readView(1)).toEqual(EMPTY);
    }

    sessionStorage.setItem(
      FILTER_KEY,
      '{"1":{"category":"OSINT","onlyMine":"yes","search":5,"assignee":7,"sort":"NAME"}}',
    );
    expect(readView(1)).toEqual(EMPTY);
  });

  it('keeps the parts that are still valid', () => {
    sessionStorage.setItem(FILTER_KEY, '{"1":{"category":"OSINT","search":"heap"}}');

    expect(readView(1).filter).toEqual({ ...NO_FILTER, search: 'heap' });
  });

  it('does not break when the storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });

    expect(() => writeView(1, EMPTY)).not.toThrow();
    expect(readView(1)).toEqual(EMPTY);
  });
  it('tells a choice about compact cards apart from none', () => {
    // Stored before the field existed.
    sessionStorage.setItem(FILTER_KEY, '{"1":{"category":"WEB","sort":"POINTS"}}');
    expect(readView(1).filter.compact).toBeUndefined();

    for (const compact of [true, false]) {
      writeView(1, { filter: { ...NO_FILTER, compact }, sort: 'BOARD' });
      expect(readView(1).filter.compact).toBe(compact);
    }

    sessionStorage.setItem(FILTER_KEY, '{"1":{"compact":"yes"}}');
    expect(readView(1).filter.compact).toBeUndefined();
  });
});
