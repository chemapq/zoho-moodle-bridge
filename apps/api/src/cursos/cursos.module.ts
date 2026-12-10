import { Module } from '@nestjs/common';
import { MoodleModule } from '../moodle/moodle.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { CursosController } from './cursos.controller.js';
import { CursosService } from './cursos.service.js';

@Module({ imports: [PrismaModule, MoodleModule], controllers: [CursosController], providers: [CursosService], exports: [CursosService] })
export class CursosModule {}
