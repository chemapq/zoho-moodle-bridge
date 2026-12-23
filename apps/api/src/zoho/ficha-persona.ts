import { Injectable, Logger } from '@nestjs/common';
import type { Matricula } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ZohoClient } from './zoho.client.js';

/** Campos de Moodle en la ficha de Personas (docs/ZOHO.md). Zoho quita la tilde inicial y las ó de los nombres de API. */
const CAMPO = {
  cursos: 'Curso_Online',
  estado: 'Estado_formativo_Moodle',
  unidad: 'ltima_unidad_completada_Moodle',
  nota: 'Nota_final_Moodle',
  fin: 'Fecha_de_finalizaci_n_Moodle',
} as const;

/** Estados que pone la app y que, por tanto, puede quitar al dar de baja («Inscrito» no lo usa). */
const ESTADOS_ACTIVOS = ['Matriculado', 'En curso'];

type CursoFicha = { nombre: string; inicio: Date | null };
type MatriculaFicha = Pick<Matricula, 'cursoMoodleId' | 'estado' | 'progreso' | 'completado' | 'ultimoAcceso' | 'finalizado' | 'nota' | 'unidad' | 'creada'>;

/** Fecha (AAAA-MM-DD) en España: el servidor puede ir en UTC. */
const fechaLocal = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(d);

/** ¿Existe el campo y no es una lista? */
const esTexto = (campos: Map<string, Set<string> | null>, campo: string) => campos.get(campo) === null;

/** Nivel del curso según su nombre: «A1 - Español» → A1. */
export function nivel(nombre: string): string | null {
  return /(?<![\p{L}\d])([ABC][12])(?![\p{L}\d])/iu.exec(nombre)?.[1].toUpperCase() ?? null;
}

/** Valor de «Curso Online» de un curso de Moodle, «A1 14/09»: el nivel y la fecha del nombre o, si no la lleva, la de inicio. */
export function edicion(c: CursoFicha): string | null {
  const n = nivel(c.nombre);
  if (!n) return null;
  const f = /(?<!\d)(\d{1,2})[./-](\d{1,2})(?!\d)/.exec(c.nombre);
  if (f) return `${n} ${f[1].padStart(2, '0')}/${f[2].padStart(2, '0')}`;
  if (!c.inicio) return null;
  const [, mes, dia] = fechaLocal(c.inicio).split('-');
  return `${n} ${dia}/${mes}`;
}

/**
 * Qué cambia en la ficha a partir de todas las matrículas de la persona:
 * - Estado: el del curso activo más reciente; sin ninguno activo, «Finalizado» si terminó alguno o vacío si solo hay bajas.
 * - Nota y fecha: las del último curso terminado. Nunca se borran.
 * - Última unidad: según el tipo del campo en Zoho. Lista (A1, A2): el nivel del último curso terminado.
 *   Texto: la última unidad completada del curso más reciente que tenga alguna, «A1 · Unidad 3». Nunca se borra.
 * - Curso Online: se añaden los cursos activos, sin quitar lo que haya.
 * Solo toca campos que existen y, en las listas, valores que ya son una opción en Zoho.
 */
export function cambiosFicha(
  ms: MatriculaFicha[],
  cursos: Map<number, CursoFicha>,
  campos: Map<string, Set<string> | null>,
  actual: Record<string, unknown>,
): Record<string, unknown> {
  const activas = ms.filter((m) => m.estado === 'matriculado').sort((a, b) => b.creada.getTime() - a.creada.getTime());
  const terminadas = ms.filter((m) => m.finalizado).sort((a, b) => b.finalizado!.getTime() - a.finalizado!.getTime());
  const cambios: Record<string, unknown> = {};
  const poner = (campo: string, valor: string | number | null | undefined) => {
    if (valor === null || valor === undefined || !campos.has(campo) || actual[campo] === valor) return;
    const opciones = campos.get(campo);
    if (opciones && !opciones.has(String(valor))) return;
    cambios[campo] = valor;
  };

  const ultima = activas[0];
  if (ultima) poner(CAMPO.estado, ultima.completado ? 'Finalizado' : ultima.ultimoAcceso || (ultima.progreso ?? 0) > 0 ? 'En curso' : 'Matriculado');
  else if (terminadas.length) poner(CAMPO.estado, 'Finalizado');
  else if (ESTADOS_ACTIVOS.includes(actual[CAMPO.estado] as string)) cambios[CAMPO.estado] = null;

  const fin = terminadas[0];
  if (fin) {
    poner(CAMPO.nota, fin.nota === null ? null : Math.round(fin.nota * 100) / 100);
    poner(CAMPO.fin, fechaLocal(fin.finalizado!));
  }
  const nivelDe = (m: MatriculaFicha) => nivel(cursos.get(m.cursoMoodleId)?.nombre ?? '');
  if (esTexto(campos, CAMPO.unidad)) {
    const m = [...ms].sort((a, b) => b.creada.getTime() - a.creada.getTime()).find((x) => x.unidad || (x.finalizado && nivelDe(x)));
    if (m) poner(CAMPO.unidad, [nivelDe(m), m.unidad].filter(Boolean).join(' · ').slice(0, 255));
  } else poner(CAMPO.unidad, terminadas.map(nivelDe).find(Boolean));

  const opciones = campos.get(CAMPO.cursos);
  const tiene = Array.isArray(actual[CAMPO.cursos]) ? (actual[CAMPO.cursos] as string[]) : [];
  const nuevos = activas
    .map((m) => cursos.get(m.cursoMoodleId))
    .map((c) => c && edicion(c))
    .filter((v): v is string => !!v && !!opciones?.has(v) && !tiene.includes(v));
  if (nuevos.length) cambios[CAMPO.cursos] = [...new Set([...tiene, ...nuevos])];
  return cambios;
}

/**
 * Resumen de Moodle en la ficha de la Persona. `Matricula.ficha` vacío = pendiente de llevar a Zoho:
 * si falla, la sincronización lo reintenta. Los Leads no tienen estos campos.
 */
@Injectable()
export class FichaPersona {
  private readonly logger = new Logger(FichaPersona.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly zoho: ZohoClient,
  ) {}

  /** ¿«Última unidad completada» es ya un campo de texto en Zoho? Si es la lista A1/A2, no hay que leer unidades en Moodle. */
  async conUnidades(): Promise<boolean> {
    return this.zoho.escribir && esTexto(await this.zoho.campos('Contacts'), CAMPO.unidad);
  }

  /** Actualiza la ficha. No lanza: si Zoho falla, queda pendiente. Devuelve si escribió algo. */
  async actualizar(zohoModulo: string, zohoId: string): Promise<boolean> {
    if (zohoModulo !== 'Contacts' || !this.zoho.escribir) return false;
    try {
      const leido = new Date();
      const ms = await this.prisma.matricula.findMany({ where: { zohoModulo, zohoId, rol: 'estudiante', moodleUserId: { not: null } } });
      if (ms.length === 0) return false; // solo es profesor: la ficha resume lo que estudia, no lo que imparte
      const campos = await this.zoho.campos(zohoModulo);
      const existentes = Object.values(CAMPO).filter((c) => campos.has(c));
      let cambios: Record<string, unknown> = {};
      if (existentes.length) {
        const [registro] = await this.zoho.registros(zohoModulo, [zohoId], existentes);
        const cursos = await this.prisma.curso.findMany({ where: { moodleId: { in: ms.map((m) => m.cursoMoodleId) } } });
        if (registro) cambios = cambiosFicha(ms, new Map(cursos.map((c) => [c.moodleId, c])), campos, registro);
        if (Object.keys(cambios).length) await this.zoho.actualizar(zohoModulo, zohoId, cambios);
      }
      // Lo que haya cambiado mientras tanto sigue pendiente.
      await this.prisma.matricula.updateMany({ where: { id: { in: ms.map((m) => m.id) }, actualizada: { lte: leido } }, data: { ficha: new Date() } });
      return Object.keys(cambios).length > 0;
    } catch (e) {
      this.logger.warn('No se pudo actualizar la ficha en Zoho (se reintentará)', { zohoId, error: (e as Error).message });
      return false;
    }
  }

  /** Fichas pendientes: cambios de la sincronización, fallos anteriores y matrículas de antes de existir estos campos. */
  async pendientes(): Promise<number> {
    if (!this.zoho.escribir) return 0;
    const personas = await this.prisma.matricula.findMany({
      where: { zohoModulo: 'Contacts', rol: 'estudiante', ficha: null, estado: { in: ['matriculado', 'baja'] }, moodleUserId: { not: null } },
      distinct: ['zohoId'],
      select: { zohoId: true },
    });
    let escritas = 0;
    for (const { zohoId } of personas) if (await this.actualizar('Contacts', zohoId)) escritas++;
    return escritas;
  }
}
