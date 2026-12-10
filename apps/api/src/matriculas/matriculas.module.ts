import { Module } from '@nestjs/common';
import { CursosModule } from '../cursos/cursos.module.js';
import { MoodleModule } from '../moodle/moodle.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ZohoModule } from '../zoho/zoho.module.js';
import { MatriculasController } from './matriculas.controller.js';
import { MatriculasService } from './matriculas.service.js';

@Module({
  imports: [PrismaModule, MoodleModule, ZohoModule, CursosModule],
  controllers: [MatriculasController],
  providers: [MatriculasService],
})
export class MatriculasModule {}
