import type { ContractDocument } from '../data/samples';

export type ThemePreference = 'system' | 'light' | 'dark';
export type AppMode = 'inspect' | 'diff' | 'validate';

const STORAGE_KEYS = {
  theme: 'contractyaml:theme',
  mode: 'contractyaml:mode',
  inspectorWidth: 'contractyaml:inspectorWidth',
  legacyDocuments: 'contractyaml:documents:v2',
  activeDocId: 'contractyaml:activeDocId:v2',
  activeVersionId: 'contractyaml:activeVersionId:v2',
} as const;

export const DEFAULT_INSPECTOR_WIDTH = 300;
export const MIN_INSPECTOR_WIDTH = 260;
export const MAX_INSPECTOR_WIDTH = 620;

export function loadInspectorWidth(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.inspectorWidth);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) {
        return Math.min(MAX_INSPECTOR_WIDTH, Math.max(MIN_INSPECTOR_WIDTH, Math.round(parsed)));
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_INSPECTOR_WIDTH;
}

export function saveInspectorWidth(width: number): void {
  try {
    localStorage.setItem(STORAGE_KEYS.inspectorWidth, String(Math.round(width)));
  } catch {
    // ignore storage errors
  }
}

const IDB_NAME = 'contractyaml-studio';
const IDB_STORE = 'contracts';
const IDB_DOCS_KEY = 'documents-v2';

export function loadTheme(): ThemePreference {
  try {
    const val = localStorage.getItem(STORAGE_KEYS.theme);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
  } catch {
    // ignore storage errors
  }
  return 'system';
}

export function saveTheme(theme: ThemePreference): void {
  try {
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  } catch {
    // ignore storage errors
  }
}

export function loadMode(): AppMode {
  try {
    const val = localStorage.getItem(STORAGE_KEYS.mode);
    if (val === 'inspect' || val === 'diff' || val === 'validate') return val;
  } catch {
    // ignore storage errors
  }
  return 'inspect';
}

export function saveMode(mode: AppMode): void {
  try {
    localStorage.setItem(STORAGE_KEYS.mode, mode);
  } catch {
    // ignore storage errors
  }
}

export function loadActiveSelection(): { docId: string | null; versionId: string | null } {
  try {
    return {
      docId: localStorage.getItem(STORAGE_KEYS.activeDocId),
      versionId: localStorage.getItem(STORAGE_KEYS.activeVersionId),
    };
  } catch {
    return { docId: null, versionId: null };
  }
}

export function saveActiveSelection(docId: string, versionId: string): void {
  try {
    localStorage.setItem(STORAGE_KEYS.activeDocId, docId);
    localStorage.setItem(STORAGE_KEYS.activeVersionId, versionId);
  } catch {
    // ignore storage errors
  }
}

function isValidDocumentList(parsed: unknown): parsed is ContractDocument[] {
  return (
    Array.isArray(parsed) &&
    parsed.length > 0 &&
    parsed.every(
      (d) =>
        d &&
        typeof d === 'object' &&
        typeof (d as ContractDocument).id === 'string' &&
        typeof (d as ContractDocument).name === 'string' &&
        Array.isArray((d as ContractDocument).versions) &&
        (d as ContractDocument).versions.length > 0,
    )
  );
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function loadLegacyDocumentsSync(): ContractDocument[] | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.legacyDocuments);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isValidDocumentList(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function loadDocumentsAsync(): Promise<ContractDocument[] | null> {
  if (typeof indexedDB === 'undefined') {
    return loadLegacyDocumentsSync();
  }
  try {
    const db = await openDatabase();
    const stored = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_DOCS_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (isValidDocumentList(stored)) {
      return stored;
    }
  } catch {
    // fall back to legacy localStorage if IndexedDB is blocked
  }
  return loadLegacyDocumentsSync();
}

export async function saveDocumentsAsync(docs: ContractDocument[]): Promise<boolean> {
  if (typeof indexedDB !== 'undefined') {
    try {
      const db = await openDatabase();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(docs, IDB_DOCS_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      // Remove legacy localStorage payload once persisted to IndexedDB
      try {
        localStorage.removeItem(STORAGE_KEYS.legacyDocuments);
      } catch {
        // ignore
      }
      return true;
    } catch {
      // fall through to localStorage fallback
    }
  }

  try {
    const serialized = JSON.stringify(docs);
    if (new Blob([serialized]).size > 1_500_000) return false;
    localStorage.setItem(STORAGE_KEYS.legacyDocuments, serialized);
    return true;
  } catch {
    return false;
  }
}
