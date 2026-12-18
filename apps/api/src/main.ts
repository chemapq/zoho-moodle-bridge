import { ConsoleLogger, Logger, StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { servirWidget } from './widget/widget.js';

const produccion = process.env.NODE_ENV === 'production';

const app = await NestFactory.create<NestExpressApplication>(AppModule, {
  logger: new ConsoleLogger({
    json: produccion,
    logLevels: produccion ? ['log', 'warn', 'error', 'fatal'] : ['log', 'warn', 'error', 'fatal', 'debug'],
    redact: ['authorization', 'x-api-key', 'token', 'wstoken'],
  }),
});
app.set('trust proxy', 1);
app.useGlobalPipes(new StandardSchemaValidationPipe());
app.enableShutdownHooks();

// Contrato de la API para quien configure Zoho.
const doc = new DocumentBuilder()
  .setTitle('Puente Zoho CRM ↔ Moodle')
  .setDescription('Cursos de Moodle, matrículas desde Zoho y sincronización de vuelta. Cabecera x-api-key en todas las rutas /api.')
  .addApiKey({ type: 'apiKey', in: 'header', name: 'x-api-key' }, 'clave')
  .addSecurityRequirements('clave')
  .build();
SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, doc));

// El widget de Zoho en /widget/ (alojamiento externo), si está compilado.
if (!servirWidget(app)) new Logger('Widget').warn('Widget sin compilar: /widget/ no se sirve (npm run build -w @zmb/widget)');

const server = app.getHttpServer();
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;

// Por defecto solo escucha en el propio servidor: se publica a través del proxy HTTPS (docs/DESPLIEGUE.md).
await app.listen(process.env.PORT ?? 3030, process.env.HOST ?? '127.0.0.1');
