import { Module } from '@nestjs/common';
import { CursosModule } from '../cursos/cursos.module.js';
import { MoodleModule } from '../moodle/moodle.module.js';
import { ZohoModule } from '../zoho/zoho.module.js';
import { EstadoController } from './estado.controller.js';

@Module({ imports: [MoodleModule, ZohoModule, CursosModule], controllers: [EstadoController] })
export class EstadoModule {}
