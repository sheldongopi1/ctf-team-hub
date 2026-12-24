/**
 * Browser storage that never throws: private mode, a policy or a full quota can refuse any call.
 * The storage is named, not passed in, because with a policy even naming `localStorage` throws.
 */
export type StorageKind = 'local' | 'session';

const area = (kind: StorageKind): Storage => (kind === 'local' ? localStorage : sessionStorage);

/** null when nothing is stored, or when the storage cannot be read. */
export function readStored(kind: StorageKind, key: string): string | null {
  try {
    return area(kind).getItem(key);
  } catch {
    return null;
  }
}

/** false when the value could not be saved; it is then only valid for this page view. */
export function writeStored(kind: StorageKind, key: string, value: string): boolean {
  try {
    area(kind).setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeStored(kind: StorageKind, key: string): boolean {
  try {
    area(kind).removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** null for a missing, unparsable or invalid value. The value is left where it is. */
export function readJson<T>(
  kind: StorageKind,
  key: string,
  isValid: (value: unknown) => value is T,
): T | null {
  try {
    const value: unknown = JSON.parse(readStored(kind, key) ?? 'null');
    return isValid(value) ? value : null;
  } catch {
    return null;
  }
}

/** Good enough for the stored objects: every entry is still checked by whoever reads it. */
export const isObject = (value: unknown): value is object =>
  typeof value === 'object' && value !== null;
