import { Module } from '@nestjs/common';
import { MoodleModule } from '../moodle/moodle.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ZohoModule } from '../zoho/zoho.module.js';
import { SyncController } from './sync.controller.js';
import { SyncService } from './sync.service.js';

@Module({ imports: [PrismaModule, MoodleModule, ZohoModule], controllers: [SyncController], providers: [SyncService] })
export class SyncModule {}
