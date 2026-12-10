import { Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { CursosService } from './cursos.service.js';

const filtrosSchema = z.object({
  q: z.string().trim().max(100).optional(),
  categoria: z.coerce.number().int().positive().optional(),
  ocultos: z.stringbool().optional(),
});

@Controller('api')
export class CursosController {
  constructor(private readonly cursos: CursosService) {}

  /** Cursos que se pueden ofrecer en Zoho (por defecto, solo los visibles). */
  @Get('cursos')
  listar(@Query({ schema: filtrosSchema }) f: z.infer<typeof filtrosSchema>) {
    return this.cursos.listar(f);
  }

  @Get('categorias')
  categorias() {
    return this.cursos.categorias();
  }

  /** Vuelve a leer los cursos de Moodle ahora (además del refresco cada 10 minutos). */
  @Post('cursos/refrescar')
  @HttpCode(200)
  async refrescar() {
    return { total: await this.cursos.refrescar() };
  }
}
