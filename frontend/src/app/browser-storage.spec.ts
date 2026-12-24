import { isObject, readJson, readStored, removeStored, writeStored } from './browser-storage';

describe('browser storage', () => {
  const refuse = () => {
    throw new Error('refused');
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reads, writes and removes a value', () => {
    expect(writeStored('local', 'k', 'v')).toBe(true);
    expect(readStored('local', 'k')).toBe('v');
    expect(readStored('session', 'k')).toBeNull();

    expect(removeStored('local', 'k')).toBe(true);
    expect(readStored('local', 'k')).toBeNull();
  });

  it('does not throw when every call is refused', () => {
    vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse, removeItem: refuse });

    expect(readStored('local', 'k')).toBeNull();
    expect(writeStored('local', 'k', 'v')).toBe(false);
    expect(removeStored('local', 'k')).toBe(false);
    expect(readJson('local', 'k', isObject)).toBeNull();
  });

  it('does not throw when even naming the storage is refused', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(refuse);

    expect(readStored('session', 'k')).toBeNull();
    expect(writeStored('session', 'k', 'v')).toBe(false);
    expect(removeStored('session', 'k')).toBe(false);
  });

  it('gives null for missing, unparsable or invalid JSON, and keeps what is there', () => {
    expect(readJson('local', 'k', isObject)).toBeNull();
    for (const bad of ['not json', 'null', '5', '"text"']) {
      localStorage.setItem('k', bad);
      expect(readJson('local', 'k', isObject)).toBeNull();
      expect(localStorage.getItem('k')).toBe(bad);
    }
    localStorage.setItem('k', '{"a":1}');
    expect(readJson('local', 'k', isObject)).toEqual({ a: 1 });
  });
});
