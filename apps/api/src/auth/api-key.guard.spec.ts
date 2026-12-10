import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { ApiKeyGuard } from './api-key.guard.js';

const clave = 'k'.repeat(40);
const config = { get: () => [clave, 'z'.repeat(40)] } as unknown as ConfigService<any, true>;
const contexto = (cabecera?: string, publico = false) =>
  ({
    getHandler: () => (publico ? 'publico' : 'privado'),
    getClass: () => null,
    switchToHttp: () => ({ getRequest: () => ({ header: () => cabecera }) }),
  }) as unknown as ExecutionContext;
const reflector = { getAllAndOverride: (_: string, [h]: string[]) => h === 'publico' } as unknown as Reflector;

describe('ApiKeyGuard', () => {
  const guard = new ApiKeyGuard(reflector, config);

  it('deja pasar con una clave válida', () => expect(guard.canActivate(contexto(clave))).toBe(true));
  it('rechaza sin clave o con una clave incorrecta', () => {
    expect(() => guard.canActivate(contexto())).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(contexto('k'.repeat(39)))).toThrow(UnauthorizedException);
  });
  it('las rutas públicas no piden clave', () => expect(guard.canActivate(contexto(undefined, true))).toBe(true));
});
