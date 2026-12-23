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

export type Rol = 'estudiante' | 'profesor'

/** Persona seleccionada en Zoho, con sus casillas «Profesor» y «Alumno». */
export type Seleccionada = { zohoId: string; nombre: string | null; email: string | null; profesor: boolean; alumno: boolean }

export type Persona = {
  zohoId: string
  nombre: string | null
  email: string | null
  rol: Rol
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

/** Por qué hay que revisar una etiqueta «#cursoonline…» de Observaciones. */
export type Motivo = 'sin_edicion' | 'edicion_desconocida' | 'mal_escrita' | 'dudosa'

export type PersonaEdicion = {
  zohoId: string
  nombre: string | null
  email: string | null
  profesor: boolean
  etiqueta: boolean
  campo: boolean
  revisar: Motivo | null
  nota: string | null
  matriculadoEn: number[]
}
export type Edicion = { edicion: string; cursosSugeridos: number[]; personas: PersonaEdicion[] }
export type AvisoEtiqueta = { zohoId: string; nombre: string | null; email: string | null; texto: string; motivo: Motivo; edicion: string | null }
export type Ediciones = { ediciones: Edicion[]; avisos: AvisoEtiqueta[] }
