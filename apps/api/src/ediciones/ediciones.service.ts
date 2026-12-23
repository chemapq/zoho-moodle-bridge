import { Injectable } from '@nestjs/common';
import { conLimite } from '../matriculas/limite.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { edicion as edicionDeCurso } from '../zoho/ficha-persona.js';
import { ZohoClient, type RegistroZoho } from '../zoho/zoho.client.js';
import { leerEtiquetas, PALABRAS, type Etiqueta } from './etiqueta.js';

const CAMPO = 'Curso_Online';
const CAMPOS = ['First_Name', 'Last_Name', 'Email', 'Observaciones', CAMPO, 'Profesor'];
const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * Por qué hay que revisar una etiqueta:
 * - sin_edicion: falta el nivel o la fecha; no se sabe a qué curso va.
 * - edicion_desconocida: se entiende, pero esa edición no está en la lista «Curso Online» de Zoho.
 * - mal_escrita: se entiende, pero no está escrita como la buscan los informes.
 * - dudosa: lleva interrogantes.
 */
export type Motivo = 'sin_edicion' | 'edicion_desconocida' | 'mal_escrita' | 'dudosa';

type Quien = { zohoId: string; nombre: string | null; email: string | null };
export type PersonaEdicion = Quien & {
  profesor: boolean;
  /** Tiene la etiqueta en Observaciones / la edición en el campo «Curso Online». */
  etiqueta: boolean;
  campo: boolean;
  /** Su etiqueta de esta edición hay que revisarla. */
  revisar: Motivo | null;
  nota: string | null;
  /** Cursos de Moodle en los que ya está matriculada desde Zoho. */
  matriculadoEn: number[];
};
export type Edicion = { edicion: string; cursosSugeridos: number[]; personas: PersonaEdicion[] };
export type Aviso = Quien & { texto: string; motivo: Motivo; edicion: string | null };

/** Alumnos de cada edición de los cursos online, según la etiqueta de «Observaciones» y el campo «Curso Online». */
@Injectable()
export class EdicionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly zoho: ZohoClient,
  ) {}

  async listar(): Promise<{ ediciones: Edicion[]; avisos: Aviso[] }> {
    const opciones = [...((await this.zoho.campos('Contacts')).get(CAMPO) ?? [])].filter((o) => o !== '-None-');
    const registros = await this.leerZoho(opciones);
    const matriculas = await this.prisma.matricula.findMany({
      where: { zohoModulo: 'Contacts', zohoId: { in: [...registros.keys()] }, estado: { in: ['matriculado', 'pendiente', 'en_curso'] } },
      select: { zohoId: true, cursoMoodleId: true },
    });
    const cursos = await this.prisma.curso.findMany({ where: { visible: true } });

    const ediciones = new Map<string, PersonaEdicion[]>(opciones.map((o) => [o, []]));
    const avisos: Aviso[] = [];
    for (const [zohoId, r] of registros) {
      const quien: Quien = {
        zohoId,
        nombre: [texto(r.First_Name), texto(r.Last_Name)].filter(Boolean).join(' ') || null,
        email: texto(r.Email).toLowerCase() || null,
      };
      const etiquetas = new Map<string, { nota: string | null; revisar: Motivo | null }>();
      for (const e of leerEtiquetas(r.Observaciones)) {
        const motivo = this.motivo(e, ediciones);
        if (motivo) avisos.push({ ...quien, texto: e.texto, motivo, edicion: e.edicion });
        // Repetida: si una de las dos está bien escrita, vale esa.
        if (e.edicion && (!etiquetas.has(e.edicion) || !motivo)) etiquetas.set(e.edicion, { nota: e.nota, revisar: motivo });
      }
      const enCampo = Array.isArray(r[CAMPO]) ? (r[CAMPO] as string[]) : [];
      for (const [edicion, personas] of ediciones) {
        const etiqueta = etiquetas.get(edicion);
        const campo = enCampo.includes(edicion);
        if (!etiqueta && !campo) continue;
        personas.push({
          ...quien,
          profesor: r.Profesor === true,
          etiqueta: !!etiqueta,
          campo,
          revisar: etiqueta?.revisar ?? null,
          nota: etiqueta?.nota ?? null,
          matriculadoEn: matriculas.filter((m) => m.zohoId === zohoId).map((m) => m.cursoMoodleId),
        });
      }
    }
    const porNombre = (a: Quien, b: Quien) => (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es');
    return {
      ediciones: [...ediciones].map(([edicion, personas]) => ({
        edicion,
        cursosSugeridos: cursos.filter((c) => edicionDeCurso(c) === edicion).map((c) => c.moodleId),
        personas: personas.sort(porNombre),
      })),
      avisos: avisos.sort(porNombre),
    };
  }

  private motivo(e: Etiqueta, ediciones: Map<string, unknown>): Motivo | null {
    if (!e.edicion) return 'sin_edicion';
    if (!ediciones.has(e.edicion)) return 'edicion_desconocida';
    if (e.dudosa) return 'dudosa';
    return e.correcta ? null : 'mal_escrita';
  }

  /** Zoho no filtra por el contenido de un texto largo como Observaciones: se busca por palabra y se comprueba aquí. */
  private async leerZoho(opciones: string[]): Promise<Map<string, RegistroZoho>> {
    const busquedas = [...PALABRAS.map((word) => ({ word })), ...opciones.map((o) => ({ criteria: `(${CAMPO}:equals:${o})` }))];
    const registros = new Map<string, RegistroZoho>();
    await conLimite(busquedas, 4, async (b) => {
      for (const r of await this.zoho.buscar('Contacts', b, CAMPOS)) registros.set(String(r.id), r);
    });
    return registros;
  }
}
