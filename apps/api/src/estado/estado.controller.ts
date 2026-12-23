import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Env } from '../config/env.js';
import { CursosService } from '../cursos/cursos.service.js';
import { MoodleClient } from '../moodle/moodle.client.js';
import { FichaPersona } from '../zoho/ficha-persona.js';
import { ZohoClient } from '../zoho/zoho.client.js';

type Parte = { ok: boolean; error?: string; [k: string]: unknown };

/**
 * Diagnóstico tras un despliegue: comprueba de verdad la conexión con Moodle y con Zoho.
 * Requiere la clave (no es público) y no devuelve ningún secreto. Siempre responde 200:
 * el resultado de cada parte va en `ok`.
 */
@ApiTags('estado')
@Controller('api')
export class EstadoController {
  constructor(
    private readonly moodle: MoodleClient,
    private readonly zoho: ZohoClient,
    private readonly ficha: FichaPersona,
    private readonly cursos: CursosService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Get('estado')
  @ApiOperation({ summary: 'Comprueba la conexión con Moodle y con Zoho' })
  async estado() {
    const [moodle, zoho, cursos] = await Promise.all([this.estadoMoodle(), this.estadoZoho(), this.estadoCursos()]);
    return { ok: moodle.ok && zoho.ok && cursos.ok, moodle, zoho, cursos };
  }

  private async estadoMoodle(): Promise<Parte> {
    try {
      const info = await this.moodle.infoSitio();
      const tiene = new Set(info.functions.map((f) => f.name));
      const faltan = MoodleClient.FUNCIONES.filter((f) => !tiene.has(f));
      return {
        ok: faltan.length === 0,
        url: this.config.get('MOODLE_URL', { infer: true }),
        sitio: info.sitename,
        version: info.release,
        usuario: info.username,
        faltan,
        notas: tiene.has(MoodleClient.FUNCION_NOTAS),
        unidades: MoodleClient.FUNCIONES_UNIDADES.every((f) => tiene.has(f)),
        ...(faltan.length ? { error: `Al servicio externo de Moodle le faltan funciones: ${faltan.join(', ')}` } : {}),
      };
    } catch (e) {
      return { ok: false, url: this.config.get('MOODLE_URL', { infer: true }), error: (e as Error).message };
    }
  }

  private async estadoZoho(): Promise<Parte> {
    const modulo = this.config.get('ZOHO_MODULO_MATRICULAS', { infer: true });
    const base = { api: this.config.get('ZOHO_API_URL', { infer: true }), escribe: this.zoho.escribir, modulo: modulo ?? null };
    try {
      const org = await this.zoho.organizacion();
      const existe = modulo ? await this.zoho.existeModulo(modulo) : true;
      return {
        ok: existe,
        ...base,
        organizacion: org.nombre,
        tipo: org.tipo,
        dominio: org.dominio,
        unidades: await this.ficha.conUnidades().catch(() => false),
        ...(existe ? {} : { error: `En este Zoho no existe el módulo ${modulo} (ZOHO_MODULO_MATRICULAS)` }),
      };
    } catch (e) {
      return { ok: false, ...base, error: (e as Error).message };
    }
  }

  private async estadoCursos(): Promise<Parte> {
    try {
      const total = (await this.cursos.listar({ ocultos: true })).length;
      const categorias = this.config.get('MOODLE_CATEGORIAS', { infer: true });
      return {
        ok: total > 0,
        ofrecidos: total,
        categorias: categorias?.length ? categorias : 'todas',
        ...(total ? {} : { error: 'No hay ningún curso que ofrecer: revisa MOODLE_CATEGORIAS o que Moodle responda' }),
      };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  }
}
