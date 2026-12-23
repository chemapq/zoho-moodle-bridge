import { ConfigService } from '@nestjs/config';
import { vi } from 'vitest';
import { aplanar, MoodleClient, MoodleError, ultimaUnidad, usuarioMoodle } from './moodle.client.js';

const config = { get: (k: string) => ({ MOODLE_URL: 'https://moodle.test', MOODLE_TOKEN: 't0k' })[k] } as unknown as ConfigService<any, true>;
const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status });

describe('MoodleClient', () => {
  let moodle: MoodleClient;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    moodle = new MoodleClient(config);
    fetchMock = vi.fn();
    moodle.fetchImpl = fetchMock as unknown as typeof fetch;
  });

  it('aplana objetos y listas a la notación de Moodle', () => {
    const p = new URLSearchParams();
    aplanar('', { users: [{ email: 'a@b.es', createpassword: 1, x: null }], ok: true }, p);
    expect(p.toString()).toBe('users%5B0%5D%5Bemail%5D=a%40b.es&users%5B0%5D%5Bcreatepassword%5D=1&ok=1');
  });

  it('envía token, función y formato JSON', async () => {
    fetchMock.mockResolvedValue(json({ courses: [{ id: 1 }, { id: 7, fullname: 'A' }] }));
    const cursos = await moodle.cursos();
    expect(cursos.map((c) => c.id)).toEqual([7]); // sin la portada
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://moodle.test/webservice/rest/server.php');
    const body = init.body as URLSearchParams;
    expect(body.get('wstoken')).toBe('t0k');
    expect(body.get('wsfunction')).toBe('core_course_get_courses_by_field');
    expect(body.get('moodlewsrestformat')).toBe('json');
  });

  it('suspende varias matrículas en una sola llamada, y no llama si no hay nadie', async () => {
    fetchMock.mockResolvedValue(new Response('null'));
    await moodle.suspender([], 42, 5);
    expect(fetchMock).not.toHaveBeenCalled();
    await moodle.suspender([77, 78], 42, 5);
    const body = fetchMock.mock.calls[0][1].body as URLSearchParams;
    expect(body.get('wsfunction')).toBe('enrol_manual_enrol_users');
    expect(body.get('enrolments[1][userid]')).toBe('78');
    expect(body.get('enrolments[1][courseid]')).toBe('42');
    expect(body.get('enrolments[0][suspend]')).toBe('1');
  });

  it('convierte la excepción que Moodle devuelve con HTTP 200 en un error no reintentable', async () => {
    fetchMock.mockResolvedValue(json({ exception: 'x', errorcode: 'accessexception', message: 'Access control exception' }));
    const e = await moodle.infoSitio().catch((e: unknown) => e);
    expect(e).toBeInstanceOf(MoodleError);
    expect(e).toMatchObject({ codigo: 'accessexception', reintentable: false });
  });

  it('la última unidad es el tema más avanzado con todas sus actividades con seguimiento hechas', () => {
    const s = (section: number, ids: number[], extra = {}) => ({ section, name: `Unidad ${section}`, modules: ids.map((id) => ({ id })), ...extra });
    const temas = [s(0, [1]), s(1, [2, 3]), s(2, [4, 5]), s(3, [6]), s(4, [7], { visible: 0 }), s(5, [99])];
    const est = (o: Record<number, number>) => Object.entries(o).map(([cmid, state]) => ({ cmid: +cmid, state }));
    expect(ultimaUnidad(temas, est({ 1: 1, 2: 1, 3: 0, 4: 0 }))).toBeNull(); // la general no cuenta
    expect(ultimaUnidad(temas, est({ 1: 1, 2: 1, 3: 2, 4: 1, 5: 0, 6: 0, 7: 1 }))).toBe('Unidad 1'); // la 4 está oculta; la 5, sin seguimiento
    expect(ultimaUnidad(temas, est({ 2: 1, 4: 1, 6: 3 }))).toBe('Unidad 2'); // 3 y 5 no tienen seguimiento; suspendida no cuenta
  });

  it('un fallo de red o un 5xx es reintentable', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(new Response('', { status: 503 }));
    await expect(moodle.infoSitio()).rejects.toMatchObject({ codigo: 'red', reintentable: true });
    await expect(moodle.infoSitio()).rejects.toMatchObject({ codigo: 'http_503', reintentable: true });
  });

  it('deriva un nombre de usuario válido para Moodle (sin el + de los alias)', () => {
    expect(usuarioMoodle(' Ana.Pérez+curso1@Ejemplo.es ')).toBe('ana.p-rez-curso1@ejemplo.es');
  });

  it('busca por email y, si no aparece, por nombre de usuario', async () => {
    fetchMock.mockResolvedValueOnce(json([])).mockResolvedValueOnce(json([{ id: 9, username: 'a-1@b.es' }]));
    expect(await moodle.buscarUsuario('a+1@b.es')).toMatchObject({ id: 9 });
    const segunda = fetchMock.mock.calls[1][1].body as URLSearchParams;
    expect(segunda.get('field')).toBe('username');
    expect(segunda.get('values[0]')).toBe('a-1@b.es');
  });

  it('crea el usuario con nombre de usuario válido y el email tal cual', async () => {
    fetchMock.mockResolvedValue(json([{ id: 5, username: 'a-1@b.es' }]));
    await moodle.crearUsuario({ email: 'a+1@b.es', nombre: 'A', apellidos: 'B', auth: 'manual' });
    const body = fetchMock.mock.calls[0][1].body as URLSearchParams;
    expect(body.get('users[0][username]')).toBe('a-1@b.es');
    expect(body.get('users[0][email]')).toBe('a+1@b.es');
  });

  it('rechaza un email que tienen varias cuentas', async () => {
    fetchMock.mockResolvedValue(json([{ id: 1 }, { id: 2 }]));
    await expect(moodle.buscarUsuario('a@b.es')).rejects.toMatchObject({ codigo: 'email_duplicado' });
  });
});
