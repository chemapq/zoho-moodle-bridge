import { z } from 'zod';

export const MODULOS = ['Contacts', 'Leads'] as const;
const idZoho = z.string().regex(/^\d{5,25}$/, 'id de registro de Zoho no válido');

/** Personas seleccionadas en Zoho. */
export const personasSchema = z.strictObject({
  modulo: z.enum(MODULOS),
  ids: z.array(idZoho).min(1).max(200).transform((a) => [...new Set(a)]),
});
export type Personas = z.infer<typeof personasSchema>;

export const solicitudSchema = z.strictObject({
  modulo: z.enum(MODULOS),
  ids: z.array(idZoho).min(1).max(200).transform((a) => [...new Set(a)]),
  cursoId: z.number().int().positive(),
  /** Usuario de Zoho que lo pide (lo rellena el widget). */
  solicitante: z.string().trim().max(200).optional(),
});
export type Solicitud = z.infer<typeof solicitudSchema>;

export const matriculaSchema = solicitudSchema
  .extend({
    /** De `ids`, quiénes se inscriben como profesor. El resto, como estudiante. */
    profesores: z.array(idZoho).max(200).default([]),
  })
  .refine((s) => s.profesores.every((id) => s.ids.includes(id)), 'profesores: todos deben estar en ids');
export type SolicitudMatricula = z.input<typeof matriculaSchema>;

export const personaParams = { modulo: z.enum(MODULOS), id: idZoho };
