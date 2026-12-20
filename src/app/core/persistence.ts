/**
 * Guarda la historia en el propio navegador (IndexedDB): los archivos originales y el
 * estado del editor. Así, al recargar la página, todo vuelve tal cual estaba.
 */
const DB_NAME = 'tesela';
const FILES = 'files';
const STATE = 'state';

export interface StoredFile {
  id: string;
  file: File;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains(FILES)) d.createObjectStore(FILES, { keyPath: 'id' });
        if (!d.objectStoreNames.contains(STATE)) d.createObjectStore(STATE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function done(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

function req<T>(r: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function putFile(id: string, file: File) {
  const d = await db();
  const tx = d.transaction(FILES, 'readwrite');
  tx.objectStore(FILES).put({ id, file } satisfies StoredFile);
  await done(tx);
}

export async function saveState(json: string, keepIds: string[]) {
  const d = await db();
  const tx = d.transaction([FILES, STATE], 'readwrite');
  tx.objectStore(STATE).put(json, 'current');
  // Borra los archivos que ya no se usan.
  const files = tx.objectStore(FILES);
  const keys = (await req(files.getAllKeys())) as string[];
  for (const k of keys) if (!keepIds.includes(k)) files.delete(k);
  await done(tx);
}

export async function loadSession(): Promise<{ json: string; files: StoredFile[] } | null> {
  const d = await db();
  const tx = d.transaction([FILES, STATE], 'readonly');
  const json = (await req(tx.objectStore(STATE).get('current'))) as string | undefined;
  if (!json) return null;
  const files = (await req(tx.objectStore(FILES).getAll())) as StoredFile[];
  return { json, files };
}

export async function clearSession() {
  const d = await db();
  const tx = d.transaction([FILES, STATE], 'readwrite');
  tx.objectStore(FILES).clear();
  tx.objectStore(STATE).clear();
  await done(tx);
}

/** Pide al navegador que no borre estos datos si le falta espacio. */
export function askPersistentStorage() {
  navigator.storage?.persist?.().catch(() => undefined);
}
