import { Pipe, PipeTransform } from '@angular/core';
import { pct } from '../core/format';

/** Porcentaje en el formato de cada idioma («50 %» / "50%"). Impuro: cambia con el idioma. */
@Pipe({ name: 'pct', pure: false })
export class PctPipe implements PipeTransform {
  transform(n: number | null | undefined): string {
    return pct(n ?? 0);
  }
}
