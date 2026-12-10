import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Publico } from '../auth/api-key.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Controller()
@Publico()
export class SaludController {
  constructor(private readonly prisma: PrismaService) {}

  /** El proceso está vivo (no toca la base de datos). */
  @Get('health')
  health() {
    return { ok: true };
  }

  /** Puede atender: la base de datos responde. */
  @Get('ready')
  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { ok: true };
    } catch {
      throw new ServiceUnavailableException('Base de datos no disponible');
    }
  }
}
