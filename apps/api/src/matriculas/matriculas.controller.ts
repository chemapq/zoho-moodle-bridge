import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import { MatriculasService } from './matriculas.service.js';
import { matriculaSchema, personaParams, personasSchema, solicitudSchema, type Personas, type Solicitud, type SolicitudMatricula } from './matriculas.schemas.js';

@Controller('api')
export class MatriculasController {
  constructor(private readonly matriculas: MatriculasService) {}

  /** Quiénes son y si están marcados como profesor en Zoho: con qué rol propone inscribirlos el widget. */
  @Post('personas')
  @HttpCode(200)
  personas(@Body({ schema: personasSchema }) body: Personas) {
    return this.matriculas.personas(body);
  }

  /** Matricula una o varias personas de Zoho en un curso, como estudiantes o como profesores. 202: se procesa en segundo plano; consultar el lote. */
  @Post('matriculas')
  @HttpCode(202)
  solicitar(@Body({ schema: matriculaSchema }) body: SolicitudMatricula) {
    return this.matriculas.solicitar(body);
  }

  /**
   * Da de baja a una o varias personas de un curso: suspende la matrícula en Moodle (conserva notas y progreso;
   * volver a matricular la reactiva) y marca «Baja» en Zoho. Responde al terminar, con el resultado de cada persona.
   */
  @Post('bajas')
  @HttpCode(200)
  darDeBaja(@Body({ schema: solicitudSchema }) body: Solicitud) {
    return this.matriculas.darDeBaja(body);
  }

  @Get('lotes/:id')
  lote(@Param('id', { schema: z.uuid() }) id: string) {
    return this.matriculas.lote(id);
  }

  @Get('personas/:modulo/:id/matriculas')
  dePersona(@Param('modulo', { schema: personaParams.modulo }) modulo: string, @Param('id', { schema: personaParams.id }) id: string) {
    return this.matriculas.dePersona(modulo, id);
  }
}
