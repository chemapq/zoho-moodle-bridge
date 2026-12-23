import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { vi } from 'vitest';
import { baseDePrueba } from '../../test/base-de-prueba.js';
import { CursosService } from '../cursos/cursos.service.js';
import { MoodleError } from '../moodle/moodle.client.js';
import { SyncService } from '../sync/sync.service.js';
import { FichaPersona } from '../zoho/ficha-persona.js';
import { RegistroMatriculas } from '../zoho/registro-matriculas.js';
import { MatriculasService } from './matriculas.service.js';

const ENV: Record<string, unknown> = { MOODLE_ROL_ESTUDIANTE: 5, MOODLE_ROL_PROFESOR: 3, MOODLE_AUTH: 'manual', MOODLE_CATEGORIAS: [], ZOHO_MODULO_MATRICULAS: 'Matriculas_Moodle' };
const config = { get: (k: string) => ENV[k] } as unknown as ConfigService<any, true>;
const CURSO = { id: 42, fullname: 'Español B1', shortname: 'B1', categoryid: 3, categoryname: 'Idiomas', visible: 1, startdate: 0, enddate: 0 };
const ANA = { id: '1000001', First_Name: 'Ana', Last_Name: 'Pérez', Email: ' Ana@Ejemplo.es ' };

async function montar() {
  const prisma = await baseDePrueba();
  const moodle = {
    cursos: vi.fn().mockResolvedValue([CURSO]),
    curso: vi.fn().mockResolvedValue(CURSO),
    categorias: vi.fn().mockResolvedValue([]),
    buscarUsuario: vi.fn().mockResolvedValue(null),
    crearUsuario: vi.fn().mockResolvedValue(77),
    matricular: vi.fn().mockResolvedValue(undefined),
    suspender: vi.fn().mockResolvedValue(undefined),
    cursosDeUsuario: vi.fn().mockResolvedValue([]),
    notaFinal: vi.fn().mockResolvedValue(null),
  };
  const zoho = {
    escribir: true,
    registros: vi.fn().mockResolvedValue([ANA]),
    crear: vi.fn().mockResolvedValue('5550001'),
    actualizar: vi.fn().mockResolvedValue(undefined),
    nota: vi.fn().mockResolvedValue(undefined),
    campos: vi.fn().mockResolvedValue(new Map()), // sin campos de Moodle en la ficha: ver ficha-persona.spec.ts
  };
  const cursos = new CursosService(prisma as any, moodle as any, config);
  await cursos.refrescar();
  const registro = new RegistroMatriculas(zoho as any, config);
  const ficha = new FichaPersona(prisma as any, zoho as any);
  const servicio = new MatriculasService(prisma as any, cursos, moodle as any, zoho as any, registro, ficha, config);
  const sync = new SyncService(prisma as any, moodle as any, zoho as any, registro, ficha);
  const matricular = async (ids = [ANA.id], profesores: string[] = []) => {
    const r = await servicio.solicitar({ modulo: 'Contacts', ids, cursoId: 42, profesores, solicitante: 'yo' });
    await servicio.esperar();
    return { ...r, estado: await servicio.lote(r.lote) };
  };
  return { prisma, moodle, zoho, servicio, sync, matricular };
}

describe('MatriculasService', () => {
  it('crea el usuario en Moodle, lo matricula como estudiante y lo registra en Zoho', async () => {
    const { moodle, zoho, matricular } = await montar();
    const { estado } = await matricular();

    expect(moodle.buscarUsuario).toHaveBeenCalledWith('ana@ejemplo.es');
    expect(moodle.crearUsuario).toHaveBeenCalledWith({ email: 'ana@ejemplo.es', nombre: 'Ana', apellidos: 'Pérez', auth: 'manual' });
    expect(moodle.matricular).toHaveBeenCalledWith(77, 42, 5);
    expect(zoho.crear).toHaveBeenCalledWith(
      'Matriculas_Moodle',
      expect.objectContaining({ Name: 'Español B1', Persona: { id: ANA.id }, Curso_Moodle_ID: 42, Usuario_Moodle_ID: 77, Estado_Moodle: 'Matriculado' }),
    );
    expect(estado.terminado).not.toBeNull();
    expect(estado.resumen).toEqual({ pendientes: 0, matriculados: 1, errores: 0 });
    expect(estado.personas[0]).toMatchObject({ nombre: 'Ana Pérez', email: 'ana@ejemplo.es', usuarioCreado: true, moodleUserId: 77 });
  });

  it('si el usuario ya existe en Moodle, solo lo matricula', async () => {
    const { moodle, matricular } = await montar();
    moodle.buscarUsuario.mockResolvedValue({ id: 12, username: 'ana' });
    const { estado } = await matricular();
    expect(moodle.crearUsuario).not.toHaveBeenCalled();
    expect(moodle.matricular).toHaveBeenCalledWith(12, 42, 5);
    expect(estado.personas[0].usuarioCreado).toBe(false);
  });

  it('repetir la petición no vuelve a matricular a quien ya lo está', async () => {
    const { moodle, matricular } = await montar();
    await matricular();
    const segunda = await matricular();
    expect(segunda.yaMatriculados).toBe(1);
    expect(segunda.estado.terminado).not.toBeNull();
    expect(moodle.matricular).toHaveBeenCalledTimes(1);
  });

  it('una ficha sin email es un error definitivo y no llega a Moodle', async () => {
    const { moodle, zoho, matricular } = await montar();
    zoho.registros.mockResolvedValue([{ ...ANA, Email: null }]);
    const { estado } = await matricular();
    expect(estado.resumen.errores).toBe(1);
    expect(estado.personas[0]).toMatchObject({ nombre: 'Ana Pérez', error: expect.stringMatching(/no tiene email/) });
    expect(moodle.buscarUsuario).not.toHaveBeenCalled();
  });

  it('un registro que no existe en Zoho es un error', async () => {
    const { zoho, matricular } = await montar();
    zoho.registros.mockResolvedValue([]);
    const { estado } = await matricular(['2000002']);
    expect(estado.personas[0]).toMatchObject({ estado: 'error', error: expect.stringMatching(/No existe el registro/) });
  });

  it('si Moodle no responde, vuelve a la cola y al tercer intento queda en error', async () => {
    const { moodle, servicio, matricular } = await montar();
    moodle.buscarUsuario.mockRejectedValue(new MoodleError('caído', 'red', true));
    let { estado } = await matricular();
    expect(estado.personas[0].estado).toBe('pendiente');
    for (let i = 0; i < 2; i++) {
      servicio.despertar();
      await servicio.esperar();
    }
    estado = await servicio.lote(estado.lote);
    expect(estado.personas[0]).toMatchObject({ estado: 'error', error: 'caído' });
    expect(moodle.buscarUsuario).toHaveBeenCalledTimes(3);
  });

  it('si Zoho falla al registrar, la matrícula queda hecha y la sincronización lo reintenta', async () => {
    const { prisma, zoho, sync, matricular } = await montar();
    zoho.crear.mockRejectedValueOnce(new Error('Zoho 500'));
    const { estado } = await matricular();
    expect(estado.personas[0].estado).toBe('matriculado');
    expect((await prisma.matricula.findFirstOrThrow()).sincronizado).toBeNull();

    await sync.sincronizar();
    expect(zoho.crear).toHaveBeenCalledTimes(2);
    expect(await prisma.matricula.findFirstOrThrow()).toMatchObject({ zohoRegistroId: '5550001', estado: 'baja' });
  });

  it('un curso que no existe es un 404', async () => {
    const { moodle, servicio } = await montar();
    moodle.curso.mockResolvedValue(null);
    await expect(servicio.solicitar({ modulo: 'Contacts', ids: [ANA.id], cursoId: 999 })).rejects.toThrow(NotFoundException);
  });
});

describe('SyncService', () => {
  it('lleva progreso, finalización y último acceso a Zoho solo cuando cambian', async () => {
    const { moodle, zoho, sync, matricular } = await montar();
    await matricular();
    moodle.cursosDeUsuario.mockResolvedValue([{ id: 42, progress: 37.5, completed: false, lastaccess: 1_765_000_000 }]);

    expect(await sync.sincronizar()).toMatchObject({ cambios: 1, enZoho: 1 });
    expect(zoho.actualizar).toHaveBeenCalledWith(
      'Matriculas_Moodle',
      '5550001',
      expect.objectContaining({ Progreso: 38, Estado_Moodle: 'Matriculado', Ultimo_acceso: '2025-12-06T05:46:40+00:00' }),
    );
    expect(await sync.sincronizar()).toMatchObject({ cambios: 0, enZoho: 0 });
    expect(zoho.actualizar).toHaveBeenCalledTimes(1);
  });

  it('marca la baja cuando Moodle ya no lo tiene matriculado', async () => {
    const { prisma, zoho, sync, matricular } = await montar();
    await matricular();
    await sync.sincronizar();
    expect((await prisma.matricula.findFirstOrThrow()).estado).toBe('baja');
    expect(zoho.actualizar).toHaveBeenCalledWith('Matriculas_Moodle', '5550001', expect.objectContaining({ Estado_Moodle: 'Baja' }));
  });
});

describe('Bajas', () => {
  const baja = (servicio: MatriculasService, ids = [ANA.id]) => servicio.darDeBaja({ modulo: 'Contacts', ids, cursoId: 42, solicitante: 'yo' });

  it('suspende la matrícula en Moodle y marca «Baja» en el mismo registro de Zoho', async () => {
    const { moodle, zoho, servicio, matricular, prisma } = await montar();
    await matricular();
    const r = await baja(servicio);

    expect(moodle.suspender).toHaveBeenCalledWith([77], 42, 5);
    expect(zoho.actualizar).toHaveBeenCalledWith('Matriculas_Moodle', '5550001', expect.objectContaining({ Estado_Moodle: 'Baja' }));
    expect(r).toMatchObject({ total: 1, bajas: 1, personas: [{ zohoId: ANA.id, baja: true, motivo: null, nombre: 'Ana Pérez' }] });
    expect((await prisma.matricula.findFirstOrThrow()).estado).toBe('baja');
  });

  it('a quien no se matriculó desde Zoho no lo toca y dice por qué', async () => {
    const { moodle, zoho, servicio, matricular } = await montar();
    await matricular();
    await baja(servicio);
    const r = await baja(servicio, [ANA.id, '1000002']);

    expect(moodle.suspender).toHaveBeenCalledTimes(1); // solo la primera baja
    expect(zoho.actualizar).toHaveBeenCalledTimes(1);
    expect(r.bajas).toBe(0);
    expect(r.personas.map((p) => p.motivo)).toEqual(['Ya estaba de baja', 'No se matriculó en este curso desde Zoho']);
  });

  it('volver a matricular tras la baja reactiva en Moodle y reutiliza el registro de Zoho', async () => {
    const { moodle, zoho, servicio, matricular } = await montar();
    await matricular();
    await baja(servicio);
    const { estado } = await matricular();

    expect(moodle.matricular).toHaveBeenCalledTimes(2);
    expect(zoho.crear).toHaveBeenCalledTimes(1);
    expect(zoho.actualizar).toHaveBeenLastCalledWith('Matriculas_Moodle', '5550001', expect.objectContaining({ Estado_Moodle: 'Matriculado' }));
    expect(estado.resumen.matriculados).toBe(1);
  });

  it('si Zoho falla, la baja queda hecha y la sincronización actualiza el registro sin crear otro', async () => {
    const { zoho, servicio, sync, matricular, prisma } = await montar();
    await matricular();
    zoho.actualizar.mockRejectedValueOnce(new Error('Zoho caído'));
    const r = await baja(servicio);
    expect(r.bajas).toBe(1);
    expect((await prisma.matricula.findFirstOrThrow()).sincronizado).toBeNull();

    await sync.sincronizar();
    expect(zoho.crear).toHaveBeenCalledTimes(1);
    expect(zoho.actualizar).toHaveBeenLastCalledWith('Matriculas_Moodle', '5550001', expect.objectContaining({ Estado_Moodle: 'Baja' }));
  });

  it('si Moodle falla, no marca nada como baja', async () => {
    const { moodle, servicio, matricular, prisma } = await montar();
    await matricular();
    moodle.suspender.mockRejectedValueOnce(new MoodleError('enrol_manual_enrol_users: Moodle no responde', 'red', true));
    await expect(baja(servicio)).rejects.toThrow(MoodleError);
    expect((await prisma.matricula.findFirstOrThrow()).estado).toBe('matriculado');
  });
});

describe('Profesores', () => {
  const LUIS = { id: '1000002', First_Name: 'Luis', Last_Name: 'Gil', Email: 'luis@ejemplo.es', Profesor: true, Alumno: true };
  const baja = (servicio: MatriculasService, ids: string[]) => servicio.darDeBaja({ modulo: 'Contacts', ids, cursoId: 42 });

  it('lee en Zoho quién está marcado como profesor; en Leads no se pide', async () => {
    const { zoho, servicio } = await montar();
    zoho.registros.mockResolvedValue([LUIS, ANA]);
    expect(await servicio.personas({ modulo: 'Contacts', ids: [ANA.id, LUIS.id, '1000003'] })).toEqual([
      { zohoId: ANA.id, nombre: 'Ana Pérez', email: 'ana@ejemplo.es', profesor: false, alumno: false },
      { zohoId: LUIS.id, nombre: 'Luis Gil', email: 'luis@ejemplo.es', profesor: true, alumno: true },
      { zohoId: '1000003', nombre: null, email: null, profesor: false, alumno: false },
    ]);
    await servicio.personas({ modulo: 'Leads', ids: [ANA.id] });
    expect(zoho.registros).toHaveBeenLastCalledWith('Leads', [ANA.id], expect.not.arrayContaining(['Profesor']));
  });

  it('en un mismo lote, cada uno con su rol; al dar de baja también', async () => {
    const { moodle, zoho, servicio, matricular } = await montar();
    zoho.registros.mockResolvedValue([ANA, LUIS]);
    zoho.campos.mockResolvedValue(new Map([['Rol_Moodle', new Set(['Estudiante', 'Profesor'])]]));
    moodle.buscarUsuario.mockImplementation(async (email: string) => ({ id: email.startsWith('luis') ? 88 : 77 }));
    const { estado } = await matricular([ANA.id, LUIS.id], [LUIS.id]);

    expect(moodle.matricular).toHaveBeenCalledWith(77, 42, 5);
    expect(moodle.matricular).toHaveBeenCalledWith(88, 42, 3);
    expect(zoho.crear).toHaveBeenCalledWith('Matriculas_Moodle', expect.objectContaining({ Usuario_Moodle_ID: 88, Rol_Moodle: 'Profesor' }));
    expect(estado.personas.map((p) => p.rol).sort()).toEqual(['estudiante', 'profesor']);

    expect((await baja(servicio, [ANA.id, LUIS.id])).bajas).toBe(2);
    expect(moodle.suspender).toHaveBeenCalledWith([77], 42, 5);
    expect(moodle.suspender).toHaveBeenCalledWith([88], 42, 3);
  });

  it('no toca el resumen de estudios de la ficha de quien solo es profesor', async () => {
    const { moodle, zoho, sync, matricular } = await montar();
    zoho.campos.mockResolvedValue(new Map([['Estado_formativo_Moodle', new Set(['Matriculado', 'En curso', 'Finalizado'])]]));
    await matricular([ANA.id], [ANA.id]);
    moodle.cursosDeUsuario.mockResolvedValue([{ id: 42, progress: null, completed: false, lastaccess: 1_765_000_000 }]);
    await sync.sincronizar();
    expect(zoho.actualizar).toHaveBeenCalledWith('Matriculas_Moodle', '5550001', expect.anything());
    expect(zoho.actualizar).not.toHaveBeenCalledWith('Contacts', expect.anything(), expect.anything());
  });

  it('tras una baja no se vuelve con otro rol: Moodle sumaría los dos', async () => {
    const { moodle, servicio, matricular } = await montar();
    await matricular([ANA.id], [ANA.id]);
    await baja(servicio, [ANA.id]);
    const { estado } = await matricular();
    expect(estado.terminado).not.toBeNull();
    expect(estado.personas[0]).toMatchObject({ estado: 'error', rol: 'profesor', error: expect.stringMatching(/como profesor/) });
    expect(moodle.matricular).toHaveBeenCalledTimes(1);

    expect((await matricular([ANA.id], [ANA.id])).estado.resumen.matriculados).toBe(1);
    expect(moodle.matricular).toHaveBeenLastCalledWith(77, 42, 3);
  });
});
