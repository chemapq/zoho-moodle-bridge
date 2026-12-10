import type { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import type { Env } from '../config/env.js';
import { ZohoClient } from './zoho.client.js';

const config = {
  get: (k: string) =>
    ({
      ZOHO_CLIENT_ID: 'id',
      ZOHO_CLIENT_SECRET: 'secreto',
      ZOHO_REFRESH_TOKEN: 'refresh',
      ZOHO_ACCOUNTS_URL: 'https://accounts.zoho.eu',
      ZOHO_API_URL: 'https://sandbox.zohoapis.eu',
      ZOHO_CRM_VERSION: 'v8',
      ZOHO_ESCRIBIR: false,
    })[k],
} as unknown as ConfigService<Env, true>;

/** Cliente con fetch simulado: el token siempre se renueva bien y `crm` responde lo indicado. */
function cliente(crm: () => Response) {
  const z = new ZohoClient(config);
  z.fetchImpl = async (url) =>
    (url instanceof Request ? url.url : url.toString()).includes('/oauth/') ? Response.json({ access_token: 't', expires_in: 3600 }) : crm();
  return z;
}

describe('ZohoClient (diagnóstico)', () => {
  it('existeModulo: Zoho responde 204 cuando el módulo no existe', async () => {
    expect(await cliente(() => new Response(null, { status: 204 })).existeModulo('No_Existe')).toBe(false);
    expect(await cliente(() => Response.json({ modules: [{ api_name: 'Matriculas_Moodle' }] })).existeModulo('Matriculas_Moodle')).toBe(true);
  });

  it('organizacion: nombre, tipo y dominio', async () => {
    const z = cliente(() => Response.json({ org: [{ company_name: 'Carlos V', type: 'sandbox', domain_name: 'pruebas' }] }));
    expect(await z.organizacion()).toEqual({ nombre: 'Carlos V', tipo: 'sandbox', dominio: 'pruebas' });
  });
});
