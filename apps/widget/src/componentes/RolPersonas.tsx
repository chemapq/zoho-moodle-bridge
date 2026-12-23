import { useState } from 'react'
import { Loader2, Presentation } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Rol, Seleccionada } from '@/lib/tipos'
import { cn } from '@/lib/utils'

const ROLES: [Rol, string][] = [
  ['estudiante', 'Alumno'],
  ['profesor', 'Profesor'],
]
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** Con qué rol se inscribe a cada persona. Se propone el de su casilla «Profesor» de Zoho y se puede cambiar. */
export function RolPersonas({
  personas,
  profesores,
  onCambiar,
  error,
  onReintentar,
}: {
  personas: Seleccionada[] | null
  profesores: Set<string>
  onCambiar: (zohoId: string, rol: Rol) => void
  error: string | null
  onReintentar: () => void
}) {
  const [abierto, setAbierto] = useState(false)
  if (error)
    return (
      <div role="alert" className="flex items-center gap-3 rounded-lg border p-3 text-sm">
        <span className="mr-auto">No se ha podido comprobar en Zoho si se inscriben como alumnos o como profesores. {error}</span>
        <Button variant="outline" size="sm" onClick={onReintentar}>
          Reintentar
        </Button>
      </div>
    )
  if (!personas)
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Leyendo las fichas en Zoho…
      </p>
    )

  const una = personas.length === 1 ? personas[0] : null
  const n = profesores.size
  const alumnos = personas.length - n
  return (
    <section aria-label="Rol en Moodle" className={cn('rounded-lg border p-3 text-sm', n > 0 && 'border-primary bg-primary/5')}>
      <div className="flex items-center gap-3">
        {n > 0 && <Presentation className="size-4 shrink-0 text-primary" />}
        <div className="mr-auto min-w-0">
          <p className="font-medium">
            {una
              ? `${una.nombre ?? 'Esta persona'} se va a inscribir como ${n ? 'profesor' : 'alumno'}`
              : n === 0
                ? 'Todos se van a inscribir como alumnos'
                : `Se van a inscribir ${cuantos(n, 'profesor', 'profesores')}${alumnos ? ` y ${cuantos(alumnos, 'alumno', 'alumnos')}` : ''}`}
          </p>
          {n > 0 && <p className="text-xs text-muted-foreground">Un profesor puede ver y calificar a los alumnos del curso en Moodle.</p>}
          {una && <Motivo p={una} />}
        </div>
        {una ? (
          <ElegirRol p={una} rol={n ? 'profesor' : 'estudiante'} onCambiar={onCambiar} />
        ) : (
          <Button variant="outline" size="sm" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
            {abierto ? 'Ocultar' : 'Ver y cambiar'}
          </Button>
        )}
      </div>
      {!una && abierto && (
        <ul className="mt-3 max-h-36 space-y-2 overflow-y-auto border-t pt-3">
          {/* Primero los marcados como profesor, sin que la fila salte al cambiarle el rol. */}
          {[...personas]
            .sort((a, b) => Number(b.profesor) - Number(a.profesor))
            .map((p) => (
              <li key={p.zohoId} className="flex items-center gap-3">
                <div className="mr-auto min-w-0">
                  <p className="truncate">{p.nombre ?? `Registro ${p.zohoId}`}</p>
                  <Motivo p={p} />
                </div>
                <ElegirRol p={p} rol={profesores.has(p.zohoId) ? 'profesor' : 'estudiante'} onCambiar={onCambiar} />
              </li>
            ))}
        </ul>
      )}
    </section>
  )
}

function Motivo({ p }: { p: Seleccionada }) {
  if (!p.profesor) return null
  return (
    <p className="text-xs text-muted-foreground">
      {p.alumno ? 'Tiene marcadas «Profesor» y «Alumno» en Zoho: comprueba el rol' : 'Tiene marcada la casilla «Profesor» en Zoho'}
    </p>
  )
}

function ElegirRol({ p, rol, onCambiar }: { p: Seleccionada; rol: Rol; onCambiar: (zohoId: string, rol: Rol) => void }) {
  return (
    <div role="group" aria-label={`Rol de ${p.nombre ?? p.zohoId}`} className="inline-flex shrink-0 rounded-lg border bg-background p-0.5">
      {ROLES.map(([r, texto]) => (
        <button
          key={r}
          type="button"
          aria-pressed={rol === r}
          onClick={() => onCambiar(p.zohoId, r)}
          className={cn('rounded-md px-2.5 py-0.5 text-xs', rol === r ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted')}
        >
          {texto}
        </button>
      ))}
    </div>
  )
}
