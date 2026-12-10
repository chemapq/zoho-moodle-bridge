import { useEffect, useState } from 'react'
import { api } from '@/lib/zoho'
import type { MatriculaPersona, Modulo } from '@/lib/tipos'
import { EstadoBadge } from './estado'

/** En la ficha de una persona: sus cursos de Moodle gestionados desde Zoho. */
export function MatriculasActuales({ modulo, id }: { modulo: Modulo; id: string }) {
  const [filas, setFilas] = useState<MatriculaPersona[] | null>(null)
  useEffect(() => {
    api<MatriculaPersona[]>('GET', `/api/personas/${modulo}/${id}/matriculas`)
      .then(setFilas)
      .catch(() => setFilas([]))
  }, [modulo, id])
  if (!filas?.length) return null
  return (
    <div className="rounded-lg border bg-muted/40 p-3">
      <p className="mb-2 text-xs font-medium text-muted-foreground">Ya en Moodle</p>
      <ul className="space-y-1.5 text-sm">
        {filas.map((m) => (
          <li key={m.curso.id} className="flex items-center justify-between gap-3">
            <span className="truncate">{m.curso.nombre ?? `Curso ${m.curso.id}`}</span>
            <span className="flex shrink-0 items-center gap-2">
              {m.progreso !== null && <span className="text-xs text-muted-foreground">{Math.round(m.progreso)} %</span>}
              <EstadoBadge estado={m.estado} completado={m.completado} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
