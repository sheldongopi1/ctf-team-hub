import { CATEGORIES } from './admin-panel';
import { BoardFilter, BoardSort, NO_FILTER } from './board-filter';

/** The board choices of this tab, per event id. */
export const FILTER_KEY = 'ctfhub.filter';

const SORTS: BoardSort[] = ['BOARD', 'POINTS', 'VALUE'];

export interface BoardView {
  filter: BoardFilter;
  sort: BoardSort;
}

/** Everything stored; anything unreadable, or blocked storage, counts as nothing. */
function readAll(): Record<string, unknown> {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(FILTER_KEY) ?? '{}');
    return { ...(stored as object) };
  } catch {
    return {};
  }
}

/**
 * Each part is checked on its own, so one outdated value does not lose the others. Whether a
 * player still exists is checked later (usableFilter), when the players are known.
 */
export function readView(eventId: number): BoardView {
  const stored = { ...(readAll()[eventId] as object) } as Record<string, unknown>;
  const { category, onlyMine, search, assignee, hideSolved, compact, sort } = stored;
  const filter: BoardFilter = {
    category: CATEGORIES.find((c) => c === category) ?? NO_FILTER.category,
    onlyMine: onlyMine === true,
    search: typeof search === 'string' ? search : '',
  };
  if (typeof assignee === 'string' || assignee === null) {
    filter.assignee = assignee;
  }
  if (hideSolved === true) {
    filter.hideSolved = true;
  }
  // Missing means "never chosen", which is not the same as off.
  if (typeof compact === 'boolean') {
    filter.compact = compact;
  }
  return { filter, sort: SORTS.find((s) => s === sort) ?? 'BOARD' };
}

export function writeView(eventId: number, { filter, sort }: BoardView): void {
  const all = { ...readAll(), [eventId]: { ...filter, sort } };
  try {
    sessionStorage.setItem(FILTER_KEY, JSON.stringify(all));
  } catch {
    // Storage full or blocked: the filter still works, it just does not survive a reload.
  }
}
