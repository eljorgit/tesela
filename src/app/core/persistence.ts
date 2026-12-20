/**
 * Guardado en el propio navegador (IndexedDB). Hay varios proyectos (el historial de
 * «Recientes»); cada uno tiene sus historias o posts y una miniatura. Los archivos originales
 * se guardan una sola vez y se borran cuando ya no los usa ningún proyecto.
 */
const DB_NAME = 'tesela';
const FILES = 'files';
const STATE = 'state';
const PROJECTS = 'projects';

export interface StoredFile {
  id: string;
  file: File;
}

export interface ProjectRecord {
  id: string;
  /** Nombre que le pone la persona (vacío: se muestra la fecha). */
  name: string;
  createdAt: number;
  updatedAt: number;
  /** Proyecto completo (todas las historias), como lo genera el editor. */
  json: string;
  /** Archivos que usa. */
  ids: string[];
  /** Miniatura JPEG (data URL) de la historia que estaba abierta. */
  thumb: string;
  kind: 'story' | 'post';
  /** Número de historias o posts. */
  units: number;
  /** Número de fotos y vídeos. */
  files: number;
  /** Tamaño aproximado de sus archivos, en bytes. */
  bytes: number;
}

export type ProjectSummary = Omit<ProjectRecord, 'json'>;

let dbPromise: Promise<IDBDatabase> | null = null;

function idsOf(json: string): string[] {
  try {
    const p = JSON.parse(json);
    const stories: string[] = p.v === 2 ? p.stories : [json];
    return stories.flatMap((s) => (JSON.parse(s).media as { id: string }[]).map((m) => m.id));
  } catch {
    return [];
  }
}

function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 2);
      req.onupgradeneeded = (ev) => {
        const d = req.result;
        if (!d.objectStoreNames.contains(FILES)) d.createObjectStore(FILES, { keyPath: 'id' });
        if (!d.objectStoreNames.contains(STATE)) d.createObjectStore(STATE);
        if (!d.objectStoreNames.contains(PROJECTS)) d.createObjectStore(PROJECTS, { keyPath: 'id' });
        // De la versión 1 (una sola historia guardada) a la 2: pasa a ser el primer proyecto.
        if (ev.oldVersion === 1) {
          const tx = req.transaction!;
          const g = tx.objectStore(STATE).get('current');
          g.onsuccess = () => {
            const json = g.result as string | undefined;
            if (!json || typeof json !== 'string' || !json.startsWith('{')) return;
            const now = Date.now();
            const ids = idsOf(json);
            const id = `p${now.toString(36)}`;
            tx.objectStore(PROJECTS).put({
              id,
              name: '',
              createdAt: now,
              updatedAt: now,
              json,
              ids,
              thumb: '',
              kind: 'story',
              units: 1,
              files: ids.length,
              bytes: 0,
            } satisfies ProjectRecord);
            tx.objectStore(STATE).put(id, 'current');
          };
        }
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

/** Guarda (o actualiza) un proyecto y lo marca como el abierto. */
export async function saveProject(p: ProjectRecord) {
  const d = await db();
  const tx = d.transaction([PROJECTS, STATE], 'readwrite');
  const store = tx.objectStore(PROJECTS);
  const prev = (await req(store.get(p.id))) as ProjectRecord | undefined;
  // El nombre lo cambia la portada: no se pisa al guardar desde el editor.
  store.put({ ...p, name: prev?.name ?? p.name, createdAt: prev?.createdAt ?? p.createdAt });
  tx.objectStore(STATE).put(p.id, 'current');
  await done(tx);
}

/** Proyecto abierto la última vez (para recuperarlo al recargar). */
export async function currentProjectId(): Promise<string | null> {
  const d = await db();
  const tx = d.transaction(STATE, 'readonly');
  const v = (await req(tx.objectStore(STATE).get('current'))) as string | undefined;
  return v && !v.startsWith('{') ? v : null;
}

export async function setCurrentProject(id: string | null) {
  const d = await db();
  const tx = d.transaction(STATE, 'readwrite');
  if (id) tx.objectStore(STATE).put(id, 'current');
  else tx.objectStore(STATE).delete('current');
  await done(tx);
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const d = await db();
  const tx = d.transaction(PROJECTS, 'readonly');
  const all = (await req(tx.objectStore(PROJECTS).getAll())) as ProjectRecord[];
  return all
    .map(({ json: _j, ...rest }) => rest)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadProject(id: string): Promise<{ project: ProjectRecord; files: StoredFile[] } | null> {
  const d = await db();
  const tx = d.transaction([PROJECTS, FILES], 'readonly');
  const project = (await req(tx.objectStore(PROJECTS).get(id))) as ProjectRecord | undefined;
  if (!project) return null;
  const files: StoredFile[] = [];
  for (const fid of project.ids) {
    const f = (await req(tx.objectStore(FILES).get(fid))) as StoredFile | undefined;
    if (f) files.push(f);
  }
  return { project, files };
}

export async function renameProject(id: string, name: string) {
  const d = await db();
  const tx = d.transaction(PROJECTS, 'readwrite');
  const store = tx.objectStore(PROJECTS);
  const p = (await req(store.get(id))) as ProjectRecord | undefined;
  if (p) store.put({ ...p, name: name.trim().slice(0, 60) });
  await done(tx);
}

export async function deleteProject(id: string) {
  const d = await db();
  const tx = d.transaction([PROJECTS, STATE], 'readwrite');
  tx.objectStore(PROJECTS).delete(id);
  const cur = (await req(tx.objectStore(STATE).get('current'))) as string | undefined;
  if (cur === id) tx.objectStore(STATE).delete('current');
  await done(tx);
  await collectFiles();
}

/** Borra los archivos que no usa ningún proyecto (salvo los de `keep`, aún sin guardar). */
export async function collectFiles(keep: string[] = []) {
  const d = await db();
  const tx = d.transaction([PROJECTS, FILES], 'readwrite');
  const all = (await req(tx.objectStore(PROJECTS).getAll())) as ProjectRecord[];
  const used = new Set<string>(keep);
  for (const p of all) p.ids.forEach((i) => used.add(i));
  const files = tx.objectStore(FILES);
  const keys = (await req(files.getAllKeys())) as string[];
  for (const k of keys) if (!used.has(k)) files.delete(k);
  await done(tx);
}

/** Espacio que ocupa la web en el navegador (si el navegador lo dice). */
export async function storageUse(): Promise<{ used: number; quota: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    return e && e.usage !== undefined && e.quota ? { used: e.usage, quota: e.quota } : null;
  } catch {
    return null;
  }
}

/** Pide al navegador que no borre estos datos si le falta espacio. */
export function askPersistentStorage() {
  navigator.storage?.persist?.().catch(() => undefined);
}
