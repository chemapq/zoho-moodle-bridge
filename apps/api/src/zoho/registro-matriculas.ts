import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { ZohoClient } from './zoho.client.js';

/** Lo que se cuenta a Zoho de una matrícula. */
export type DatosRegistro = {
  zohoModulo: string;
  zohoId: string;
  cursoMoodleId: number;
  cursoNombre: string;
  moodleUserId: number;
  email: string;
  rol: 'estudiante' | 'profesor';
  usuarioCreado: boolean;
  estado: 'matriculado' | 'baja';
  progreso: number | null;
  completado: boolean;
  ultimoAcceso: Date | null;
  fecha: Date;
};

/**
 * Dónde y cómo queda la matrícula en Zoho. Es el único sitio que conoce los nombres de campo:
 * si se decide usar otro módulo (p. ej. el Matr_culas existente), se cambia aquí.
 *
 * Con ZOHO_MODULO_MATRICULAS: un registro por matrícula en ese módulo (campos en docs/ZOHO.md).
 * Sin él: una nota en la ficha de la persona al matricular (sin progreso).
 */
@Injectable()
export class RegistroMatriculas {
  readonly modulo: string | null;

  constructor(
    private readonly zoho: ZohoClient,
    config: ConfigService<Env, true>,
  ) {
    this.modulo = config.get('ZOHO_MODULO_MATRICULAS', { infer: true })?.trim() || null;
  }

  private campos(d: DatosRegistro): Record<string, unknown> {
    return {
      Name: d.cursoNombre.slice(0, 120),
      [d.zohoModulo === 'Leads' ? 'Lead' : 'Persona']: { id: d.zohoId },
      Curso_Moodle_ID: d.cursoMoodleId,
      Usuario_Moodle_ID: d.moodleUserId,
      Email_Moodle: d.email,
      Estado_Moodle: d.estado === 'baja' ? 'Baja' : d.completado ? 'Completado' : 'Matriculado',
      Progreso: d.progreso === null ? null : Math.round(d.progreso),
      Ultimo_acceso: d.ultimoAcceso ? d.ultimoAcceso.toISOString().replace(/\.\d{3}Z$/, '+00:00') : null,
      Fecha_matricula: d.fecha.toISOString().slice(0, 10),
    };
  }

  /** El rol, si el módulo tiene la lista «Rol Moodle» (docs/ZOHO.md). Si no se puede saber, se registra sin él. */
  private async campoRol(modulo: string, d: DatosRegistro): Promise<Record<string, unknown>> {
    const valor = d.rol === 'profesor' ? 'Profesor' : 'Estudiante';
    const campos = await this.zoho.campos(modulo).catch(() => null);
    return campos?.get('Rol_Moodle')?.has(valor) ? { Rol_Moodle: valor } : {};
  }

  /** Primera vez: crea el registro (o la nota). Devuelve el id del registro creado, si lo hay. */
  async alta(d: DatosRegistro): Promise<string | null> {
    if (this.modulo) return this.zoho.crear(this.modulo, { ...this.campos(d), ...(await this.campoRol(this.modulo, d)) });
    const accion = d.usuarioCreado ? 'Usuario creado en Moodle y matriculado' : 'Usuario de Moodle existente, matriculado';
    const como = d.rol === 'profesor' ? ' como profesor' : '';
    await this.zoho.nota(d.zohoModulo, d.zohoId, 'Matrícula en Moodle', `${accion}${como} en «${d.cursoNombre}». Usuario: ${d.email} (id ${d.moodleUserId}).`);
    return null;
  }

  /** Progreso y estado de vuelta desde Moodle. Solo con módulo de matrículas. */
  async actualizar(zohoRegistroId: string, d: DatosRegistro): Promise<void> {
    if (!this.modulo) return;
    const { Name: _n, Persona: _p, Lead: _l, Fecha_matricula: _f, ...cambios } = this.campos(d);
    await this.zoho.actualizar(this.modulo, zohoRegistroId, cambios);
  }

  /** Baja pedida desde Zoho: con módulo, el registro pasa a «Baja»; sin él, una nota en la ficha. */
  async baja(zohoRegistroId: string | null, d: DatosRegistro): Promise<void> {
    if (!this.modulo) {
      await this.zoho.nota(d.zohoModulo, d.zohoId, 'Baja en Moodle', `Matrícula suspendida en «${d.cursoNombre}». Usuario: ${d.email} (id ${d.moodleUserId}).`);
      return;
    }
    if (zohoRegistroId) await this.actualizar(zohoRegistroId, d);
  }

  get conProgreso() {
    return this.modulo !== null;
  }
}
