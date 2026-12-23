import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

export class ZohoError extends Error {
  constructor(
    message: string,
    readonly reintentable = false,
  ) {
    super(message);
  }
}

export type RegistroZoho = Record<string, unknown> & { id: string };

/** Cliente de la API de Zoho CRM con un refresh token (Self Client). */
@Injectable()
export class ZohoClient {
  private readonly logger = new Logger(ZohoClient.name);
  private readonly cfg: { clientId: string; clientSecret: string; refreshToken: string; accounts: string; api: string; version: string };
  readonly escribir: boolean;
  private token: { valor: string; caduca: number } | null = null;
  private renovando: Promise<string> | null = null;
  private readonly camposLeidos = new Map<string, { campos: Map<string, Set<string> | null>; caduca: number }>();
  /** Solo tests: sustituye fetch. */
  fetchImpl: typeof fetch = (...a) => fetch(...a);

  constructor(config: ConfigService<Env, true>) {
    const get = <K extends keyof Env>(k: K) => config.get(k, { infer: true });
    this.cfg = {
      clientId: get('ZOHO_CLIENT_ID'),
      clientSecret: get('ZOHO_CLIENT_SECRET'),
      refreshToken: get('ZOHO_REFRESH_TOKEN'),
      accounts: get('ZOHO_ACCOUNTS_URL'),
      api: get('ZOHO_API_URL'),
      version: get('ZOHO_CRM_VERSION'),
    };
    this.escribir = get('ZOHO_ESCRIBIR');
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.caduca > Date.now() + 60_000) return this.token.valor;
    // Una sola renovación a la vez: Zoho limita cuántos tokens se piden por minuto.
    this.renovando ??= (async () => {
      const body = new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: this.cfg.clientId,
        client_secret: this.cfg.clientSecret,
        refresh_token: this.cfg.refreshToken,
      });
      const r = await this.fetchImpl(`${this.cfg.accounts}/oauth/v2/token`, { method: 'POST', body, signal: AbortSignal.timeout(15_000) });
      const j = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
      if (!r.ok || !j.access_token) throw new ZohoError(`Zoho no renueva el token: ${j.error ?? r.status}`, r.status >= 500);
      this.token = { valor: j.access_token, caduca: Date.now() + (j.expires_in ?? 3600) * 1000 };
      return this.token.valor;
    })().finally(() => (this.renovando = null));
    return this.renovando;
  }

  private async crm<T>(method: string, ruta: string, body?: unknown): Promise<T | null> {
    let r: Response;
    try {
      r = await this.fetchImpl(`${this.cfg.api}/crm/${this.cfg.version}/${ruta}`, {
        method,
        headers: { Authorization: `Zoho-oauthtoken ${await this.accessToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20_000),
      });
    } catch (e) {
      if (e instanceof ZohoError) throw e;
      throw new ZohoError(`Zoho no responde (${(e as Error).name})`, true);
    }
    if (r.status === 204) return null;
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (r.status === 401) this.token = null;
    if (!r.ok) throw new ZohoError(`Zoho ${method} ${ruta.split('?')[0]}: ${r.status} ${JSON.stringify(j.code ?? '')} ${JSON.stringify(j.message ?? '')}`.trim(), r.status >= 500 || r.status === 429 || r.status === 401);
    return j as T;
  }

  /** Datos de la organización: sirve para comprobar el token y si es el sandbox o producción. */
  async organizacion(): Promise<{ nombre: string; tipo: string; dominio: string }> {
    const j = await this.crm<{ org?: { company_name?: string; type?: string; domain_name?: string }[] }>('GET', 'org');
    const o = j?.org?.[0] ?? {};
    return { nombre: o.company_name ?? '', tipo: o.type ?? '', dominio: o.domain_name ?? '' };
  }

  /** ¿Existe el módulo (por su nombre de API)? */
  async existeModulo(apiName: string): Promise<boolean> {
    try {
      // Si no existe, Zoho responde 204 sin cuerpo (o 400/404 según el caso).
      const j = await this.crm<{ modules?: unknown[] }>('GET', `settings/modules/${encodeURIComponent(apiName)}`);
      return (j?.modules?.length ?? 0) > 0;
    } catch (e) {
      if (e instanceof ZohoError && /: 40[04] /.test(e.message)) return false;
      throw e;
    }
  }

  /** Campos de un módulo (nombre de API) y, en las listas, sus opciones. Se recuerdan 10 minutos. */
  async campos(modulo: string): Promise<Map<string, Set<string> | null>> {
    const previo = this.camposLeidos.get(modulo);
    if (previo && previo.caduca > Date.now()) return previo.campos;
    type Campo = { api_name: string; data_type: string; pick_list_values?: { actual_value: string }[] };
    const j = await this.crm<{ fields?: Campo[] }>('GET', `settings/fields?module=${encodeURIComponent(modulo)}`);
    const campos = new Map(
      (j?.fields ?? []).map((c) => [c.api_name, c.data_type.endsWith('picklist') ? new Set((c.pick_list_values ?? []).map((v) => v.actual_value)) : null]),
    );
    this.camposLeidos.set(modulo, { campos, caduca: Date.now() + 600_000 });
    return campos;
  }

  /** Registros por id (hasta 100 por llamada). */
  async registros(modulo: string, ids: string[], campos: string[]): Promise<RegistroZoho[]> {
    const salida: RegistroZoho[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const trozo = ids.slice(i, i + 100);
      const q = new URLSearchParams({ ids: trozo.join(','), fields: campos.join(',') });
      const j = await this.crm<{ data?: RegistroZoho[] }>('GET', `${modulo}?${q}`);
      salida.push(...(j?.data ?? []));
    }
    return salida;
  }

  /** Busca registros por palabra (en todos sus campos) o por criterio. Hasta 2000, el máximo de Zoho. */
  async buscar(modulo: string, por: { word: string } | { criteria: string }, campos: string[]): Promise<RegistroZoho[]> {
    const salida: RegistroZoho[] = [];
    for (let page = 1; page <= 10; page++) {
      const q = new URLSearchParams({ ...por, fields: campos.join(','), per_page: '200', page: String(page) });
      const j = await this.crm<{ data?: RegistroZoho[]; info?: { more_records?: boolean } }>('GET', `${modulo}/search?${q}`);
      salida.push(...(j?.data ?? []));
      if (!j?.info?.more_records) return salida;
    }
    this.logger.warn('Búsqueda en Zoho cortada: hay más de 2000 resultados', { modulo });
    return salida;
  }

  private comprobar(j: { data?: { status: string; code: string; message: string; details?: { id?: string } }[] } | null, que: string) {
    const d = j?.data?.[0];
    if (!d || d.status !== 'success') throw new ZohoError(`${que}: ${d?.code ?? 'sin respuesta'} ${d?.message ?? ''}`.trim());
    return d.details?.id ?? '';
  }

  /** Crea un registro. Con ZOHO_ESCRIBIR=false no hace nada y devuelve null. */
  async crear(modulo: string, datos: Record<string, unknown>): Promise<string | null> {
    if (!this.escribir) return this.omitido('crear', modulo);
    return this.comprobar(await this.crm('POST', modulo, { data: [datos] }), `Crear en ${modulo}`);
  }

  async actualizar(modulo: string, id: string, datos: Record<string, unknown>): Promise<void> {
    if (!this.escribir) return void this.omitido('actualizar', modulo);
    this.comprobar(await this.crm('PUT', `${modulo}/${id}`, { data: [datos] }), `Actualizar ${modulo}/${id}`);
  }

  async nota(modulo: string, id: string, titulo: string, texto: string): Promise<void> {
    if (!this.escribir) return void this.omitido('nota', modulo);
    this.comprobar(
      await this.crm('POST', `${modulo}/${id}/Notes`, { data: [{ Note_Title: titulo, Note_Content: texto }] }),
      `Nota en ${modulo}/${id}`,
    );
  }

  private omitido(que: string, modulo: string) {
    this.logger.warn('ZOHO_ESCRIBIR=false: no se escribe en Zoho', { que, modulo });
    return null;
  }
}
