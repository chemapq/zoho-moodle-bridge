import { z } from 'zod';

const lista = (s: string | undefined) =>
  (s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

/** Variables de entorno. Si falta una obligatoria, la app no arranca. */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3030),
  DATABASE_URL: z.string().min(1),

  /** Claves con las que Zoho llama a la API (cabecera x-api-key). Separadas por comas. */
  API_KEYS: z
    .string()
    .transform(lista)
    .refine((a) => a.length > 0 && a.every((k) => k.length >= 32), 'API_KEYS: al menos una clave de 32 caracteres o más'),

  MOODLE_URL: z.url().transform((s) => s.replace(/\/+$/, '')),
  MOODLE_TOKEN: z.string().min(1),
  /** id del rol «Estudiante» en Moodle (5 en una instalación estándar). */
  MOODLE_ROL_ESTUDIANTE: z.coerce.number().int().positive().default(5),
  /** id del rol «Profesor» en Moodle (3 en una instalación estándar; 4 es «Profesor sin permiso de edición»). */
  MOODLE_ROL_PROFESOR: z.coerce.number().int().positive().default(3),
  /** Método de autenticación de los usuarios que crea la app. */
  MOODLE_AUTH: z.string().min(1).default('manual'),
  /** Si se indica, solo se ofrecen cursos de estas categorías (ids separados por comas, incluye subcategorías). */
  MOODLE_CATEGORIAS: z
    .string()
    .optional()
    .transform((s) => lista(s).map(Number))
    .refine((a) => a.every(Number.isInteger), 'MOODLE_CATEGORIAS: ids numéricos separados por comas'),

  ZOHO_CLIENT_ID: z.string().min(1),
  ZOHO_CLIENT_SECRET: z.string().min(1),
  ZOHO_REFRESH_TOKEN: z.string().min(1),
  ZOHO_ACCOUNTS_URL: z.url().default('https://accounts.zoho.eu').transform((s) => s.replace(/\/+$/, '')),
  /** https://www.zohoapis.eu (producción) o https://sandbox.zohoapis.eu (sandbox). */
  ZOHO_API_URL: z.url().default('https://www.zohoapis.eu').transform((s) => s.replace(/\/+$/, '')),
  ZOHO_CRM_VERSION: z.string().default('v8'),
  /** false: la app lee de Zoho pero no escribe nada (registros y notas se omiten). */
  ZOHO_ESCRIBIR: z.stringbool().default(false),
  /** Módulo de Zoho donde se registra cada matrícula. Vacío: solo se añade una nota en la ficha. */
  ZOHO_MODULO_MATRICULAS: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;
