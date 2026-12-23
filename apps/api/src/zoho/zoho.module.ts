import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { FichaPersona } from './ficha-persona.js';
import { RegistroMatriculas } from './registro-matriculas.js';
import { ZohoClient } from './zoho.client.js';

@Module({ imports: [PrismaModule], providers: [ZohoClient, RegistroMatriculas, FichaPersona], exports: [ZohoClient, RegistroMatriculas, FichaPersona] })
export class ZohoModule {}
