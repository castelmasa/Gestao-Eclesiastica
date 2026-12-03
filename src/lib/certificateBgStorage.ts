// Armazenamento persistente de alta capacidade (IndexedDB + fallback localStorage)
// para manter os panos de fundo de certificados sempre gravados mesmo acima de 5MB ou offline.

const DB_NAME = "church_cert_bg_bank_db";
const DB_VERSION = 1;
const STORE_NAME = "kv";

const KEY_MODELS = "saved_bg_models";
const KEY_BY_TYPE = "custom_bg_by_type";
const KEY_DELETED_IDS = "deleted_bg_ids";

const LS_MODELS = "church_certificate_bg_models";
const LS_BY_TYPE = "church_certificate_bg_by_type";
const LS_DELETED_IDS = "church_certificate_bg_deleted_ids";

function openBgDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openBgDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  const db = await openBgDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function safeLsRead<T>(lsKey: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(lsKey);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeLsWrite(lsKey: string, value: unknown): void {
  try {
    localStorage.setItem(lsKey, JSON.stringify(value));
  } catch {
    // localStorage pode atingir o limite de 5MB com muitas imagens; IndexedDB mantém o acervo completo
  }
}

export async function loadDeletedBgIds(): Promise<string[]> {
  const idbVal = await idbGet<string[]>(KEY_DELETED_IDS);
  const lsVal = safeLsRead<string[]>(LS_DELETED_IDS, []);
  return Array.from(new Set([...(Array.isArray(idbVal) ? idbVal : []), ...(Array.isArray(lsVal) ? lsVal : [])]));
}

export async function addDeletedBgId(id: string): Promise<string[]> {
  const current = await loadDeletedBgIds();
  const next = Array.from(new Set([...current, id])).slice(-200);
  await idbSet(KEY_DELETED_IDS, next);
  safeLsWrite(LS_DELETED_IDS, next);
  return next;
}

export async function loadPersistedBgModels<T extends { id: string; url?: string }>(): Promise<T[]> {
  const [idbModels, deletedIds] = await Promise.all([
    idbGet<T[]>(KEY_MODELS),
    loadDeletedBgIds(),
  ]);
  const lsModels = safeLsRead<T[]>(LS_MODELS, []);
  const deletedSet = new Set(deletedIds);

  const map = new Map<string, T>();
  if (Array.isArray(idbModels)) {
    for (const item of idbModels) {
      if (item?.id && !deletedSet.has(item.id)) {
        map.set(item.id, item);
      }
    }
  }
  if (Array.isArray(lsModels)) {
    for (const item of lsModels) {
      if (item?.id && !deletedSet.has(item.id) && !map.has(item.id)) {
        map.set(item.id, item);
      }
    }
  }

  const merged = Array.from(map.values());
  if (merged.length > 0 && (!idbModels || idbModels.length !== merged.length)) {
    void idbSet(KEY_MODELS, merged);
  }
  return merged;
}

export async function savePersistedBgModels<T>(models: T[]): Promise<void> {
  await idbSet(KEY_MODELS, models);
  safeLsWrite(LS_MODELS, models);
}

export async function loadPersistedBgByType<T extends Record<string, any>>(): Promise<T> {
  const idbVal = await idbGet<T>(KEY_BY_TYPE);
  const lsVal = safeLsRead<T>(LS_BY_TYPE, {} as T);
  const merged = { ...(lsVal || {}), ...(idbVal || {}) } as T;
  if (!idbVal && Object.keys(merged).length > 0) {
    void idbSet(KEY_BY_TYPE, merged);
  }
  return merged;
}

export async function savePersistedBgByType<T>(byType: T): Promise<void> {
  await idbSet(KEY_BY_TYPE, byType);
  safeLsWrite(LS_BY_TYPE, byType);
}
