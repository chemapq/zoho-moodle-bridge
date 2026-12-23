import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ApiKeyGuard } from './auth/api-key.guard.js';
import { envSchema } from './config/env.js';
import { CursosModule } from './cursos/cursos.module.js';
import { EdicionesModule } from './ediciones/ediciones.module.js';
import { EstadoModule } from './estado/estado.module.js';
import { MatriculasModule } from './matriculas/matriculas.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SaludController } from './salud/salud.controller.js';
import { SyncModule } from './sync/sync.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    ScheduleModule.forRoot(),
    PrismaModule,
    CursosModule,
    MatriculasModule,
    EdicionesModule,
    SyncModule,
    EstadoModule,
  ],
  controllers: [SaludController],
  providers: [{ provide: APP_GUARD, useClass: ApiKeyGuard }],
})
export class AppModule {}
