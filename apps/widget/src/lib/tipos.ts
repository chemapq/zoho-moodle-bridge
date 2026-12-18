export type Curso = {
  id: number
  nombre: string
  nombreCorto: string
  categoriaId: number
  categoria: string | null
  visible: boolean
  inicio: string | null
  fin: string | null
}

export type Categoria = { id: number; nombre: string | null; cursos: number }

export type Estado = 'pendiente' | 'en_curso' | 'matriculado' | 'error' | 'baja'

export type Persona = {
  zohoId: string
  nombre: string | null
  email: string | null
  estado: Estado
  error: string | null
  usuarioCreado: boolean
  moodleUserId: number | null
  progreso: number | null
  completado: boolean
  ultimoAcceso: string | null
}

export type Solicitud = { lote: string; curso: { id: number; nombre: string }; total: number; yaMatriculados: number }

export type Lote = {
  lote: string
  curso: { id: number; nombre: string }
  terminado: string | null
  resumen: { pendientes: number; matriculados: number; errores: number }
  personas: Persona[]
}

export type { Modulo } from './zoho'
export type MatriculaPersona = Persona & { curso: { id: number; nombre: string | null } }

export type ResultadoBaja = {
  curso: { id: number; nombre: string }
  total: number
  bajas: number
  personas: { zohoId: string; nombre: string | null; email: string | null; baja: boolean; motivo: string | null }[]
}
