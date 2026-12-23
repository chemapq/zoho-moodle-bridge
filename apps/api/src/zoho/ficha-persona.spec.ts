import { vi } from 'vitest';
import { baseDePrueba } from '../../test/base-de-prueba.js';
import { MoodleError } from '../moodle/moodle.client.js';
import { SyncService } from '../sync/sync.service.js';
import { cambiosFicha, edicion, FichaPersona, nivel } from './ficha-persona.js';

const E = 'Estado_formativo_Moodle';
const U = 'ltima_unidad_completada_Moodle';
const N = 'Nota_final_Moodle';
const F = 'Fecha_de_finalizaci_n_Moodle';
const C = 'Curso_Online';
const CAMPOS = new Map<string, Set<string> | null>([
  [C, new Set(['A1 14/09', 'A1 19/10', 'A1 18/01', 'A2 23/11'])],
  [E, new Set(['Inscrito', 'Matriculado', 'En curso', 'Finalizado'])],
  [U, new Set(['A1', 'A2'])],
  [N, null],
  [F, null],
]);
const A1 = { nombre: 'A1 - Español -  14.09.26', inicio: null };
const A2 = { nombre: 'A2 Español', inicio: new Date('2026-11-22T23:00:00Z') }; // 23/11 a las 0:00 en España
const EXCEL = { nombre: 'Excel avanzado', inicio: null };
const CURSOS = new Map<number, { nombre: string; inicio: Date | null }>([[33, A1], [50, A2], [60, EXCEL]]);
const fila = (d: object = {}) => ({
  cursoMoodleId: 33,
  estado: 'matriculado' as const,
  progreso: null,
  completado: false,
  ultimoAcceso: null,
  finalizado: null,
  nota: null,
  unidad: null,
  creada: new Date('2026-09-01'),
  ...d,
});
const FIN = { completado: true, finalizado: new Date('2026-11-30T23:30:00Z'), nota: 87.456 };
const cambios = (ms: any[], actual = {}, campos = CAMPOS) => cambiosFicha(ms, CURSOS, campos, actual);

describe('Nombre del curso', () => {
  it('saca el nivel y la edición del nombre, o de la fecha de inicio', () => {
    expect(edicion(A1)).toBe('A1 14/09');
    expect(edicion({ nombre: 'A1 Español 18/01/27', inicio: new Date('2027-01-16T23:00:00Z') })).toBe('A1 18/01');
    expect(edicion(A2)).toBe('A2 23/11');
    expect(edicion({ nombre: 'Preparación PCE 15 dic', inicio: new Date() })).toBeNull();
    expect(nivel('Aula A12')).toBeNull();
  });
});

describe('cambiosFicha', () => {
  it('pasa de Matriculado a En curso y a Finalizado con unidad, nota y fecha', () => {
    expect(cambios([fila()])).toEqual({ [E]: 'Matriculado', [C]: ['A1 14/09'] });
    expect(cambios([fila({ ultimoAcceso: new Date() })])[E]).toBe('En curso');
    expect(cambios([fila(FIN)])).toEqual({ [E]: 'Finalizado', [U]: 'A1', [N]: 87.46, [F]: '2026-12-01', [C]: ['A1 14/09'] });
  });

  it('con un segundo curso, el estado es el del nuevo y se conserva el resultado del terminado', () => {
    const r = cambios([fila(FIN), fila({ cursoMoodleId: 50, creada: new Date('2026-12-02') })], { [C]: ['A1 14/09'] });
    expect(r).toEqual({ [E]: 'Matriculado', [U]: 'A1', [N]: 87.46, [F]: '2026-12-01', [C]: ['A1 14/09', 'A2 23/11'] });
  });

  it('no escribe lo que ya está igual, ni quita cursos ni resultados que hubiera', () => {
    const actual = { [E]: 'Matriculado', [C]: ['A1 19/10', 'A1 14/09'], [N]: 5, [U]: 'A2', [F]: '2026-01-01' };
    expect(cambios([fila()], actual)).toEqual({});
  });

  it('al dar de baja vacía el estado que puso la app, pero no «Inscrito» ni un curso terminado', () => {
    const baja = { estado: 'baja' as const };
    expect(cambios([fila(baja)], { [E]: 'En curso', [C]: ['A1 14/09'] })).toEqual({ [E]: null });
    expect(cambios([fila(baja)], { [E]: 'Inscrito' })).toEqual({});
    expect(cambios([fila({ ...FIN, ...baja, completado: false })], { [E]: 'En curso' })[E]).toBe('Finalizado');
  });

  it('con el campo de texto pone la última unidad del curso más reciente que tenga alguna', () => {
    const texto = new Map(CAMPOS).set(U, null);
    const u = (ms: any[], actual = {}) => cambios(ms, actual, texto)[U];
    const a2 = { cursoMoodleId: 50, creada: new Date('2026-12-02') };
    expect(u([fila({ unidad: 'Unidad 3' })])).toBe('A1 · Unidad 3');
    expect(u([fila({ unidad: 'Unidad 9', ...FIN }), fila(a2)])).toBe('A1 · Unidad 9');
    expect(u([fila({ unidad: 'Unidad 9', ...FIN }), fila({ ...a2, unidad: 'Unidad 1' })])).toBe('A2 · Unidad 1');
    expect(u([fila(FIN)])).toBe('A1');
    expect(u([fila()])).toBeUndefined();
    expect(u([fila({ unidad: 'Unidad 3' })], { [U]: 'A1 · Unidad 3' })).toBeUndefined();
  });

  it('con la lista A1/A2 no escribe la unidad aunque la conozca', () => {
    expect(cambios([fila({ unidad: 'Unidad 3' })])).not.toHaveProperty(U);
  });

  it('no inventa opciones de lista ni escribe en campos que no existen', () => {
    expect(cambios([fila({ cursoMoodleId: 60, ...FIN })])).toEqual({ [E]: 'Finalizado', [N]: 87.46, [F]: '2026-12-01' });
    expect(cambios([fila(FIN)], {}, new Map())).toEqual({});
  });
});

describe('FichaPersona', () => {
  async function montar(datos: object = {}) {
    const prisma = await baseDePrueba();
    await prisma.curso.create({ data: { moodleId: 33, nombre: A1.nombre, nombreCorto: 'x', categoriaId: 21, visible: true } });
    await prisma.matricula.create({
      data: { zohoModulo: 'Contacts', zohoId: '1', cursoMoodleId: 33, estado: 'matriculado', moodleUserId: 7, sincronizado: new Date(), zohoRegistroId: '9', ...datos },
    });
    const zoho = {
      escribir: true,
      campos: vi.fn().mockResolvedValue(CAMPOS),
      registros: vi.fn().mockResolvedValue([{ id: '1' }]),
      actualizar: vi.fn().mockResolvedValue(undefined),
    };
    const moodle = {
      cursosDeUsuario: vi.fn().mockResolvedValue([{ id: 33, progress: 100, completed: true, lastaccess: 1_765_000_000 }]),
      notaFinal: vi.fn().mockResolvedValue(91),
      secciones: vi.fn().mockResolvedValue([{ section: 1, name: 'Unidad 1', modules: [{ id: 10 }] }]),
      actividades: vi.fn().mockResolvedValue([{ cmid: 10, state: 1 }]),
    };
    const registro = { alta: vi.fn(), actualizar: vi.fn() };
    const ficha = new FichaPersona(prisma as any, zoho as any);
    const sync = new SyncService(prisma as any, moodle as any, zoho as any, registro as any, ficha);
    return { prisma, zoho, moodle, ficha, sync };
  }

  it('si Zoho falla queda pendiente y el siguiente intento la lleva', async () => {
    const { prisma, zoho, ficha } = await montar();
    zoho.actualizar.mockRejectedValueOnce(new Error('Zoho 500'));
    expect(await ficha.actualizar('Contacts', '1')).toBe(false);
    expect((await prisma.matricula.findFirstOrThrow()).ficha).toBeNull();
    expect(await ficha.pendientes()).toBe(1);
    expect(await ficha.pendientes()).toBe(0);
    expect(zoho.actualizar).toHaveBeenLastCalledWith('Contacts', '1', { [E]: 'Matriculado', [C]: ['A1 14/09'] });
  });

  it('no toca los Leads ni escribe con ZOHO_ESCRIBIR=false', async () => {
    const { zoho, ficha } = await montar();
    await ficha.actualizar('Leads', '1');
    zoho.escribir = false;
    await ficha.actualizar('Contacts', '1');
    expect(await ficha.pendientes()).toBe(0);
    expect(zoho.registros).not.toHaveBeenCalled();
  });

  it('solo lee las unidades en Moodle cuando el campo de Zoho es de texto', async () => {
    const { zoho, moodle, sync } = await montar();
    moodle.cursosDeUsuario.mockResolvedValue([{ id: 33, progress: 20, completed: false, lastaccess: 1_765_000_000 }]);
    await sync.sincronizar();
    expect(moodle.secciones).not.toHaveBeenCalled();
    // Carlos V cambia el campo: la siguiente sincronización lo rellena sin que cambie nada más en Moodle.
    zoho.campos.mockResolvedValue(new Map(CAMPOS).set(U, null));
    expect(await sync.sincronizar()).toMatchObject({ cambios: 0, fichas: 1 });
    expect(zoho.actualizar).toHaveBeenLastCalledWith('Contacts', '1', expect.objectContaining({ [U]: 'A1 · Unidad 1' }));
    // Si luego Moodle deja de darlas, se conserva la última y el resto sigue.
    moodle.secciones.mockRejectedValue(new MoodleError('sin permiso', 'accessexception'));
    expect(await sync.sincronizar()).toMatchObject({ matriculas: 1, fichas: 0 });
  });

  it('la sincronización lleva la finalización y la nota, y solo repite si la nota cambia', async () => {
    const { zoho, moodle, sync } = await montar();
    expect(await sync.sincronizar()).toMatchObject({ cambios: 1, fichas: 1 });
    expect(moodle.notaFinal).toHaveBeenCalledWith(7, 33);
    expect(zoho.actualizar).toHaveBeenCalledWith('Contacts', '1', expect.objectContaining({ [E]: 'Finalizado', [U]: 'A1', [N]: 91 }));
    expect(await sync.sincronizar()).toMatchObject({ cambios: 0, fichas: 0 });
    moodle.notaFinal.mockResolvedValue(95);
    expect(await sync.sincronizar()).toMatchObject({ cambios: 0, fichas: 1 });
  });

  it('sin permiso para leer notas, lleva todo lo demás', async () => {
    const { zoho, moodle, sync } = await montar();
    moodle.notaFinal.mockRejectedValue(new MoodleError('sin acceso', 'accessexception'));
    await sync.sincronizar();
    const escrito = zoho.actualizar.mock.calls[0][2];
    expect(escrito).toMatchObject({ [E]: 'Finalizado', [U]: 'A1' });
    expect(escrito).not.toHaveProperty(N);
  });
});
