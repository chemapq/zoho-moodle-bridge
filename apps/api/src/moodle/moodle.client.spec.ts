import { ConfigService } from '@nestjs/config';
import { vi } from 'vitest';
import { aplanar, MoodleClient, MoodleError } from './moodle.client.js';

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

  it('convierte la excepción que Moodle devuelve con HTTP 200 en un error no reintentable', async () => {
    fetchMock.mockResolvedValue(json({ exception: 'x', errorcode: 'accessexception', message: 'Access control exception' }));
    const e = await moodle.infoSitio().catch((e: unknown) => e);
    expect(e).toBeInstanceOf(MoodleError);
    expect(e).toMatchObject({ codigo: 'accessexception', reintentable: false });
  });

  it('un fallo de red o un 5xx es reintentable', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed')).mockResolvedValueOnce(new Response('', { status: 503 }));
    await expect(moodle.infoSitio()).rejects.toMatchObject({ codigo: 'red', reintentable: true });
    await expect(moodle.infoSitio()).rejects.toMatchObject({ codigo: 'http_503', reintentable: true });
  });

  it('busca por email y, si no aparece, por usuario', async () => {
    fetchMock.mockResolvedValueOnce(json([])).mockResolvedValueOnce(json([{ id: 9, username: 'a@b.es' }]));
    expect(await moodle.buscarUsuario('a@b.es')).toMatchObject({ id: 9 });
    expect((fetchMock.mock.calls[1][1].body as URLSearchParams).get('field')).toBe('username');
  });

  it('rechaza un email que tienen varias cuentas', async () => {
    fetchMock.mockResolvedValue(json([{ id: 1 }, { id: 2 }]));
    await expect(moodle.buscarUsuario('a@b.es')).rejects.toMatchObject({ codigo: 'email_duplicado' });
  });
});
