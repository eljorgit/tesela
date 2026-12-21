/**
 * Estadísticas anónimas con GoatCounter: cuántas visitas y cuántas veces se usa cada cosa.
 * Sin cookies ni identificadores: solo se suma 1 al contador de cada acción. Nunca se envía
 * nada de las fotos, vídeos ni textos de la persona.
 *
 * - Botones: cualquier elemento con `data-track="nombre"` cuenta al pulsarlo.
 * - Resultados (exportar, recibir archivos…): `track('nombre')` desde el código.
 */
type GC = { count?: (o: { path: string; title?: string; event?: boolean }) => void };

const last = new Map<string, number>();

export function track(name: string) {
  // Un doble clic o una repetición rápida cuenta una vez.
  const now = Date.now();
  if (now - (last.get(name) ?? 0) < 1500) return;
  last.set(name, now);
  try {
    (window as unknown as { goatcounter?: GC }).goatcounter?.count?.({ path: name, title: name, event: true });
  } catch {
    /* sin estadísticas (bloqueadas o sin conexión): no pasa nada */
  }
}

let started = false;
export function startTracking() {
  if (started || typeof document === 'undefined') return;
  started = true;
  document.addEventListener(
    'click',
    (e) => {
      const el = (e.target as Element | null)?.closest?.('[data-track]');
      const name = el?.getAttribute('data-track');
      if (name) track(name);
    },
    true,
  );
}
