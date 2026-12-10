import { Module } from '@nestjs/common';
import { RegistroMatriculas } from './registro-matriculas.js';
import { ZohoClient } from './zoho.client.js';

@Module({ providers: [ZohoClient, RegistroMatriculas], exports: [ZohoClient, RegistroMatriculas] })
export class ZohoModule {}
