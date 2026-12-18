import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { CSP_WIDGET, servirWidget } from './widget.js';

@Module({})
class Vacio {}

describe('servirWidget', () => {
  let carpeta: string;
  let app: NestExpressApplication | undefined;

  beforeEach(() => {
    carpeta = mkdtempSync(join(tmpdir(), 'widget-'));
  });
  afterEach(async () => {
    await app?.close();
    app = undefined;
    rmSync(carpeta, { recursive: true, force: true });
  });

  const montar = async () => {
    app = await NestFactory.create<NestExpressApplication>(Vacio, { logger: false });
    const servido = servirWidget(app, carpeta);
    await app.init();
    return { servido, http: request(app.getHttpServer()) };
  };

  it('sirve el widget en /widget/ con la CSP de Zoho y sin caché en el HTML', async () => {
    writeFileSync(join(carpeta, 'index.html'), '<!doctype html><title>w</title>');
    writeFileSync(join(carpeta, 'app-abc123.js'), 'console.log(1)');
    const { servido, http } = await montar();
    expect(servido).toBe(true);

    const html = await http.get('/widget/index.html').expect(200);
    expect(html.headers['content-security-policy']).toBe(CSP_WIDGET);
    expect(CSP_WIDGET).toContain('https://*.zoho.eu');
    expect(html.headers['cache-control']).toBe('no-cache');

    const js = await http.get('/widget/app-abc123.js').expect(200);
    expect(js.headers['cache-control']).toContain('immutable');
  });

  it('no redirige /widget (se saldría de la ruta del proxy) ni sirve fuera de su carpeta', async () => {
    writeFileSync(join(carpeta, 'index.html'), 'x');
    const { http } = await montar();
    await http.get('/widget').expect(404);
    await http.get('/widget/../package.json').expect(404);
  });

  it('sin el widget compilado no sirve nada', async () => {
    const { servido, http } = await montar();
    expect(servido).toBe(false);
    await http.get('/widget/index.html').expect(404);
  });
});
