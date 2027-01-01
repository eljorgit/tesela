/**
 * Pasar un proyecto entero (historias, ajustes y archivos) a otro dispositivo.
 * Viaja como archivos normales: cada foto o vídeo con su identificador delante del nombre,
 * y al final un archivo con el proyecto. El que recibe lo guarda en sus «Recientes» y lo abre.
 */
import { ProjectRecord, loadProject, putFile, saveProject } from './persistence';

const MANIFEST = '__tesela-project.json';
const SEP = '~~';

export async function packProject(id: string): Promise<{ files: File[]; name: string } | null> {
  const saved = await loadProject(id);
  if (!saved) return null;
  const files = saved.files.map((f) => new File([f.file], `${f.id}${SEP}${f.file.name || 'archivo'}`, { type: f.file.type }));
  const manifest = new File([JSON.stringify({ v: 1, project: saved.project })], MANIFEST, { type: 'application/json' });
  return { files: [...files, manifest], name: saved.project.name };
}

/** Un archivo de un proyecto que viaja (sus fotos llevan «id~~» delante; el índice, su nombre fijo). */
export function isProjectFileName(name: string) {
  return name === MANIFEST || name.includes(SEP);
}

export function isProjectBatch(files: File[]) {
  return files.some((f) => f.name === MANIFEST);
}

/** Guarda el proyecto recibido y devuelve su id (para abrirlo). */
export async function importProject(files: File[]): Promise<{ id: string; name: string }> {
  const mf = files.find((f) => f.name === MANIFEST);
  if (!mf) throw new Error('Falta el proyecto.');
  const { project } = JSON.parse(await mf.text()) as { project: ProjectRecord };
  for (const f of files) {
    if (f === mf) continue;
    const i = f.name.indexOf(SEP);
    if (i < 0) continue;
    const id = f.name.slice(0, i);
    const name = f.name.slice(i + SEP.length);
    await putFile(id, new File([f], name, { type: f.type }));
  }
  await saveProject({ ...project, updatedAt: Date.now() });
  return { id: project.id, name: project.name };
}
