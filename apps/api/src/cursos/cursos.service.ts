import { Injectable, Logger, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import type { Env } from '../config/env.js';
import { MoodleClient, MoodleError, type CursoMoodle } from '../moodle/moodle.client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type CursoDto = {
  id: number;
  nombre: string;
  nombreCorto: string;
  categoriaId: number;
  categoria: string | null;
  visible: boolean;
  inicio: string | null;
  fin: string | null;
};

const fecha = (t: number) => (t > 0 ? new Date(t * 1000) : null);

/** Copia local de los cursos de Moodle que se pueden ofrecer en Zoho. */
@Injectable()
export class CursosService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CursosService.name);
  private readonly categoriasPermitidas: number[];

  constructor(
    private readonly prisma: PrismaService,
    private readonly moodle: MoodleClient,
    config: ConfigService<Env, true>,
  ) {
    this.categoriasPermitidas = config.get('MOODLE_CATEGORIAS', { infer: true });
  }

  onApplicationBootstrap() {
    this.refrescar().catch((e: Error) => this.logger.error('No se pudo leer los cursos de Moodle al arrancar', { error: e.message }));
  }

  @Cron(CronExpression.EVERY_10_MINUTES)
  async refrescarProgramado() {
    await this.refrescar().catch((e: Error) => this.logger.error('Refresco de cursos fallido', { error: e.message }));
  }

  /** Categorías permitidas con todas sus subcategorías (si Moodle deja leer el árbol). */
  private async categoriasValidas(): Promise<Set<number> | null> {
    if (this.categoriasPermitidas.length === 0) return null;
    const validas = new Set(this.categoriasPermitidas);
    try {
      for (const c of await this.moodle.categorias()) {
        const ruta = c.path.split('/').filter(Boolean).map(Number);
        if (ruta.some((id) => validas.has(id))) validas.add(c.id);
      }
    } catch (e) {
      if (!(e instanceof MoodleError)) throw e;
      this.logger.warn('Sin core_course_get_categories: solo se filtran las categorías exactas', { error: e.message });
    }
    return validas;
  }

  /** Lee los cursos de Moodle y actualiza la copia: alta, cambio y baja de los que ya no están. */
  async refrescar(): Promise<number> {
    const [cursos, validas] = await Promise.all([this.moodle.cursos(), this.categoriasValidas()]);
    const ofrecidos = cursos.filter((c) => !validas || validas.has(c.categoryid));
    const datos = (c: CursoMoodle) => ({
      nombre: c.fullname,
      nombreCorto: c.shortname,
      categoriaId: c.categoryid,
      categoriaNombre: c.categoryname ?? null,
      visible: c.visible === 1,
      inicio: fecha(c.startdate),
      fin: fecha(c.enddate),
    });
    await this.prisma.$transaction([
      this.prisma.curso.deleteMany({ where: { moodleId: { notIn: ofrecidos.map((c) => c.id) } } }),
      ...ofrecidos.map((c) =>
        this.prisma.curso.upsert({ where: { moodleId: c.id }, create: { moodleId: c.id, ...datos(c) }, update: datos(c) }),
      ),
    ]);
    this.logger.log('Cursos de Moodle actualizados', { total: ofrecidos.length });
    return ofrecidos.length;
  }

  async listar(f: { q?: string; categoria?: number; ocultos?: boolean }): Promise<CursoDto[]> {
    const filas = await this.prisma.curso.findMany({
      where: {
        ...(f.ocultos ? {} : { visible: true }),
        ...(f.categoria ? { categoriaId: f.categoria } : {}),
        ...(f.q
          ? { OR: [{ nombre: { contains: f.q, mode: 'insensitive' } }, { nombreCorto: { contains: f.q, mode: 'insensitive' } }] }
          : {}),
      },
      orderBy: [{ categoriaNombre: 'asc' }, { nombre: 'asc' }],
      take: 500,
    });
    return filas.map((c) => ({
      id: c.moodleId,
      nombre: c.nombre,
      nombreCorto: c.nombreCorto,
      categoriaId: c.categoriaId,
      categoria: c.categoriaNombre,
      visible: c.visible,
      inicio: c.inicio?.toISOString().slice(0, 10) ?? null,
      fin: c.fin?.toISOString().slice(0, 10) ?? null,
    }));
  }

  async categorias() {
    const filas = await this.prisma.curso.groupBy({
      by: ['categoriaId', 'categoriaNombre'],
      where: { visible: true },
      _count: { _all: true },
      orderBy: { categoriaNombre: 'asc' },
    });
    return filas.map((c) => ({ id: c.categoriaId, nombre: c.categoriaNombre, cursos: c._count._all }));
  }

  /** Curso ofrecido; si no está en la copia, se pregunta a Moodle por si es nuevo. */
  async obtener(id: number) {
    let c = await this.prisma.curso.findUnique({ where: { moodleId: id } });
    if (!c) {
      const enMoodle = await this.moodle.curso(id);
      if (enMoodle) await this.refrescar();
      c = await this.prisma.curso.findUnique({ where: { moodleId: id } });
    }
    if (!c) throw new NotFoundException(`El curso ${id} no existe en Moodle o no se ofrece desde Zoho`);
    return c;
  }
}
