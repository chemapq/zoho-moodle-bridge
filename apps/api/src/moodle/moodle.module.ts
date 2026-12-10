import { Module } from '@nestjs/common';
import { MoodleClient } from './moodle.client.js';

@Module({ providers: [MoodleClient], exports: [MoodleClient] })
export class MoodleModule {}
