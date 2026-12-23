import { describe, expect, it, vi } from 'vitest';
import { baseDePrueba } from '../../test/base-de-prueba.js';
import { EdicionesService } from './ediciones.service.js';
import { leerEtiquetas } from './etiqueta.js';

describe('leerEtiquetas', () => {
  const una = (t: string) => leerEtiquetas(t)[0];

  it('la escrita como en los informes, con lo anotado detrás', () => {
    expect(una('Llega en marzo\n#cursoonline 18/01 A1# TER\nOtra cosa')).toEqual({
      texto: '#cursoonline 18/01 A1#',
      edicion: 'A1 18/01',
      correcta: true,
      dudosa: false,
      nota: 'TER',
    });
  });

  it.each(['#cursoonline A1 18/01#', '#curso online 18/01 A1', '#cursonline 18-1 a1#', 'cursoonline 18/01 A1', '# cursoonline 18.01 A1', 'curso online 18/01 A1'])(
    'mal escrita, pero se entiende: %s',
    (t) => expect(una(t)).toMatchObject({ edicion: 'A1 18/01', correcta: false }),
  );

  it.each(['#cursoonline', '#cursoonline 14/09#', '#cursoonline A1#', '#cursoonline 45/13 A1#'])('sin edición: %s', (t) =>
    expect(una(t)).toMatchObject({ edicion: null, correcta: false }),
  );

  it('con interrogantes es dudosa', () => expect(una('#cursoonline 22/02 A2??#')).toMatchObject({ edicion: 'A2 22/02', dudosa: true }));

  it('hablar de un curso online no es una etiqueta', () => {
    expect(leerEtiquetas('Le interesa un curso online de español. Los cursos online son caros.')).toEqual([]);
    expect(leerEtiquetas(null)).toEqual([]);
  });

  it('varias en la misma ficha', () =>
    expect(leerEtiquetas('#cursoonline 14/09 A1# #cursoonline 22/02 A2#').map((e) => e.edicion)).toEqual(['A1 14/09', 'A2 22/02']));
});

describe('EdicionesService', () => {
  it('junta etiqueta y campo, sugiere el curso y separa lo que hay que revisar', async () => {
    const prisma = await baseDePrueba();
    await prisma.curso.create({ data: { moodleId: 7, nombre: 'A1 Español - 18.01.27', nombreCorto: 'A1', categoriaId: 1, visible: true } });
    await prisma.matricula.create({ data: { zohoModulo: 'Contacts', zohoId: '10001', cursoMoodleId: 7, estado: 'matriculado' } });
    const p = (id: string, First_Name: string, Observaciones: string | null, Curso_Online: string[] = []) => ({ id, First_Name, Email: `${id}@ejemplo.es`, Observaciones, Curso_Online });
    const ana = p('10001', 'Ana', '#cursoonline 18/01 A1#', ['A1 18/01']);
    const porPalabra = [ana, p('10002', 'Berta', '#curso online 18/01 A1'), p('10003', 'Carla', '#cursoonline'), p('10004', 'Dora', '#cursoonline 22/02 A1#'), p('10006', 'Fina', 'pregunta por el curso online')];
    const zoho = {
      campos: vi.fn().mockResolvedValue(new Map([['Curso_Online', new Set(['A1 18/01', 'A2 22/02'])]])),
      buscar: vi.fn(async (_m: string, por: { word?: string; criteria?: string }) => (por.word ? porPalabra : por.criteria?.includes('A1 18/01') ? [ana, p('10005', 'Eva', null, ['A1 18/01'])] : [])),
    };
    const { ediciones, avisos } = await new EdicionesService(prisma as any, zoho as any).listar();

    expect(ediciones.map((e) => [e.edicion, e.cursosSugeridos, e.personas.length])).toEqual([
      ['A1 18/01', [7], 3],
      ['A2 22/02', [], 0],
    ]);
    expect(ediciones[0].personas).toMatchObject([
      { nombre: 'Ana', etiqueta: true, campo: true, revisar: null, matriculadoEn: [7] },
      { nombre: 'Berta', etiqueta: true, campo: false, revisar: 'mal_escrita', matriculadoEn: [] },
      { nombre: 'Eva', etiqueta: false, campo: true, revisar: null },
    ]);
    expect(avisos.map((a) => [a.nombre, a.motivo])).toEqual([
      ['Berta', 'mal_escrita'],
      ['Carla', 'sin_edicion'],
      ['Dora', 'edicion_desconocida'],
    ]);
  });
});
