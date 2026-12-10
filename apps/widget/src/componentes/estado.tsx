import { Badge } from '@/components/ui/badge'
import type { Estado } from '@/lib/tipos'

const TEXTO: Record<Estado, string> = {
  pendiente: 'En cola',
  en_curso: 'Procesando',
  matriculado: 'Matriculado',
  error: 'Error',
  baja: 'Baja en Moodle',
}

export function EstadoBadge({ estado, completado }: { estado: Estado; completado?: boolean }) {
  if (estado === 'matriculado' && completado) return <Badge>Completado</Badge>
  const variante = estado === 'error' ? 'destructive' : estado === 'matriculado' ? 'default' : estado === 'baja' ? 'outline' : 'secondary'
  return <Badge variant={variante}>{TEXTO[estado]}</Badge>
}
