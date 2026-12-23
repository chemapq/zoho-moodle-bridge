import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ZohoModule } from '../zoho/zoho.module.js';
import { EdicionesController } from './ediciones.controller.js';
import { EdicionesService } from './ediciones.service.js';

@Module({ imports: [PrismaModule, ZohoModule], controllers: [EdicionesController], providers: [EdicionesService] })
export class EdicionesModule {}
