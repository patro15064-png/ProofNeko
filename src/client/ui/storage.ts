import { MAX_STORED_CASES, MAX_STORED_RAW_BYTES, parseStoredCases, type CaseRecord } from '../../shared/schema';
import { toast } from './escape';

const STORAGE_KEY = 'pn2';

let memoryCases: CaseRecord[] = [];
let storageBlocked = false;

export function isStorageBlocked(): boolean {
  return storageBlocked;
}

export function loadCases(): CaseRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      // If storage is readable and key was removed externally (e.g. localStorage.clear()), clear stale memory cache
      if (!storageBlocked) {
        memoryCases = [];
        return [];
      }
      return [...memoryCases];
    }
    if (raw.length > MAX_STORED_RAW_BYTES) {
      window.localStorage.removeItem(STORAGE_KEY);
      memoryCases = [];
      toast('Stored case data exceeded the size limit and was cleared.');
      return [];
    }
    const parsedJson: unknown = JSON.parse(raw);
    const valid = parseStoredCases(parsedJson);
    // If localStorage held corrupt/invalid records, discard safely
    if (Array.isArray(parsedJson) && valid.length !== parsedJson.length) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(valid));
    }
    memoryCases = valid;
    storageBlocked = false;
    return valid;
  } catch (err) {
    if (err instanceof DOMException || (err instanceof Error && /storage|security|quota/i.test(err.name))) {
      storageBlocked = true;
    }
    return [...memoryCases];
  }
}

export function saveCases(cases: CaseRecord[]): boolean {
  if (cases.length > MAX_STORED_CASES) {
    toast(`Storage full — delete a case (limit: ${MAX_STORED_CASES} cases).`);
    return false;
  }
  const serialized = JSON.stringify(cases);
  if (serialized.length > MAX_STORED_RAW_BYTES) {
    toast('Storage full — delete a case or snapshot before saving more.');
    return false;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, serialized);
    memoryCases = cases;
    storageBlocked = false;
    return true;
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22);
    if (isQuota) {
      toast('Storage full — delete a case or snapshot before saving more.');
      return false;
    }
    memoryCases = cases;
    storageBlocked = true;
    toast('Storage is blocked. Cases last until you close this tab.');
    return false;
  }
}

export function upsertCase(record: CaseRecord): boolean {
  const all = loadCases();
  const idx = all.findIndex((x) => x.id === record.id);
  if (idx < 0) all.unshift(record);
  else all[idx] = record;
  return saveCases(all);
}

export function removeCase(id: string): CaseRecord[] {
  const prev = loadCases();
  saveCases(prev.filter((c) => c.id !== id));
  return prev;
}

export function wipeAllCases(): void {
  memoryCases = [];
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    storageBlocked = false;
  } catch {
    storageBlocked = true;
    toast('Storage is blocked. Cleared in-memory cases for this tab.');
  }
}
