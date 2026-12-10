import { Controller, HttpCode, Post } from '@nestjs/common';
import { SyncService } from './sync.service.js';

@Controller('api')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  /** Lanza ahora la sincronización Moodle → Zoho (además de la de cada hora). */
  @Post('sincronizar')
  @HttpCode(200)
  sincronizar() {
    return this.sync.sincronizar();
  }
}
