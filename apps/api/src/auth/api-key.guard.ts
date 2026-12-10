import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import type { Env } from '../config/env.js';

const PUBLICO = 'publico';
/** Ruta sin clave (salud). */
export const Publico = () => SetMetadata(PUBLICO, true);

const huella = (s: string) => createHash('sha256').update(s).digest();

/** Todas las rutas piden la cabecera x-api-key, salvo las marcadas con @Publico(). */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly claves: Buffer[];

  constructor(
    private readonly reflector: Reflector,
    config: ConfigService<Env, true>,
  ) {
    this.claves = config.get('API_KEYS', { infer: true }).map(huella);
  }

  canActivate(context: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>(PUBLICO, [context.getHandler(), context.getClass()])) return true;
    const valor = context.switchToHttp().getRequest<Request>().header('x-api-key');
    // Se comparan huellas de igual longitud, en tiempo constante, contra todas las claves.
    const h = huella(valor ?? '');
    const valida = this.claves.reduce((ok, k) => timingSafeEqual(k, h) || ok, false);
    if (!valor || !valida) throw new UnauthorizedException('Falta la clave de la API o no es válida');
    return true;
  }
}
