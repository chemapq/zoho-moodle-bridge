import { Controller, Get } from '@nestjs/common';
import { EdicionesService } from './ediciones.service.js';

@Controller('api')
export class EdicionesController {
  constructor(private readonly ediciones: EdicionesService) {}

  /** Ediciones de los cursos online con sus alumnos, y las etiquetas de «Observaciones» que hay que revisar. */
  @Get('ediciones')
  listar() {
    return this.ediciones.listar();
  }
}
