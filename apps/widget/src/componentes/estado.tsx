import { Badge } from '@/components/ui/badge'
import type { Estado, Rol } from '@/lib/tipos'

const TEXTO: Record<Estado, string> = {
  pendiente: 'En cola',
  en_curso: 'Procesando',
  matriculado: 'Matriculado',
  error: 'Error',
  baja: 'Baja en Moodle',
}

/** Solo se señala a los profesores: lo normal es ser estudiante. */
export function RolBadge({ rol }: { rol: Rol }) {
  return rol === 'profesor' ? <Badge variant="secondary">Profesor</Badge> : null
}

export function EstadoBadge({ estado, completado }: { estado: Estado; completado?: boolean }) {
  if (estado === 'matriculado' && completado) return <Badge>Completado</Badge>
  const variante = estado === 'error' ? 'destructive' : estado === 'matriculado' ? 'default' : estado === 'baja' ? 'outline' : 'secondary'
  return <Badge variant={variante}>{TEXTO[estado]}</Badge>
}
