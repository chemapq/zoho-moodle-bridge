import { z } from 'zod';

export const MODULOS = ['Contacts', 'Leads'] as const;
const idZoho = z.string().regex(/^\d{5,25}$/, 'id de registro de Zoho no válido');

export const solicitudSchema = z.strictObject({
  modulo: z.enum(MODULOS),
  ids: z.array(idZoho).min(1).max(200).transform((a) => [...new Set(a)]),
  cursoId: z.number().int().positive(),
  /** Usuario de Zoho que lo pide (lo rellena el widget). */
  solicitante: z.string().trim().max(200).optional(),
});
export type Solicitud = z.infer<typeof solicitudSchema>;

export const personaParams = { modulo: z.enum(MODULOS), id: idZoho };
