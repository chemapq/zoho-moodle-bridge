/**
 * Etiquetas de curso online que Carlos V escribe a mano en «Observaciones»: «#cursoonline 18/01 A1#».
 * Los informes de Zoho buscan ese texto exacto; una errata deja al alumno fuera sin que nadie lo note.
 */
export type Etiqueta = {
  /** Lo escrito, tal cual, para enseñarlo. */
  texto: string;
  /** «A1 18/01», como en el campo «Curso Online»; null si falta el nivel o la fecha. */
  edicion: string | null;
  /** Escrita como la buscan los informes. */
  correcta: boolean;
  /** Alguien la dejó en duda: «A2??». */
  dudosa: boolean;
  /** Lo anotado detrás de la etiqueta en la misma línea («TER»). */
  nota: string | null;
};

/** Palabras con las que se busca en Zoho: la buena y las erratas más probables (Zoho encuentra también lo que empieza igual). */
export const PALABRAS = ['cursoonlin', 'cursonlin', 'cursosonlin', 'curso online', 'curso on line'];

const MARCA = /(#\s*)?curs(?:o{1,2}|os)?([\s_-]*)on[\s_-]*l[ií]n(?:e|es)?(?![\p{L}])/giu;
const CORRECTA = /^#cursoonline \d{2}\/\d{2} [ABC][12](?![\p{L}\d])/iu;
const NIVEL = /(?<![\p{L}\d])([ABC])\s?([12])(?![\p{L}\d])/iu;
const FECHA = /(?<!\d)(\d{1,2})\s?[/.-]\s?(\d{1,2})(?!\d)/;

function leerFecha(t: string): string | null {
  const f = FECHA.exec(t);
  if (!f || +f[1] < 1 || +f[1] > 31 || +f[2] < 1 || +f[2] > 12) return null;
  return `${f[1].padStart(2, '0')}/${f[2].padStart(2, '0')}`;
}

/** Etiquetas de un texto. «Le interesa un curso online» no es una etiqueta: ni almohadilla, ni todo junto, ni edición. */
export function leerEtiquetas(observaciones: unknown): Etiqueta[] {
  if (typeof observaciones !== 'string') return [];
  const marcas = [...observaciones.matchAll(MARCA)];
  const salida: Etiqueta[] = [];
  marcas.forEach((m, i) => {
    const hasta = Math.min(marcas[i + 1]?.index ?? Infinity, m.index + m[0].length + 60);
    const linea = observaciones.slice(m.index, hasta).split(/[\r\n]/)[0];
    const resto = linea.slice(m[0].length);
    const cierre = resto.indexOf('#');
    const dentro = (cierre >= 0 ? resto.slice(0, cierre) : resto).slice(0, 25);
    const n = NIVEL.exec(dentro);
    const f = leerFecha(dentro);
    const edicion = n && f ? `${n[1].toUpperCase()}${n[2]} ${f}` : null;
    if (!m[1] && m[2] !== '' && !edicion) return;
    salida.push({
      texto: (m[0] + (cierre >= 0 ? resto.slice(0, cierre + 1) : dentro)).trim(),
      edicion,
      correcta: edicion !== null && CORRECTA.test(linea),
      dudosa: dentro.includes('?'),
      nota: cierre >= 0 ? resto.slice(cierre + 1).trim() || null : null,
    });
  });
  return salida;
}
