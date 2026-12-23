import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, GraduationCap, Loader2 } from 'lucide-react'
import { SelectorCurso } from '@/componentes/SelectorCurso'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import type { AvisoEtiqueta, Curso, Ediciones, Motivo, PersonaEdicion, Solicitud } from '@/lib/tipos'
import { abrirFicha, api, AVISO, cerrar, ErrorApi } from '@/lib/zoho'

const MAXIMO = 200 // lo que admite la API por lote
const alumnos = (n: number) => (n === 1 ? '1 alumno' : `${n} alumnos`)
const legible = (e: unknown) => {
  if (e instanceof ErrorApi) return e.message
  console.warn('[moodle-bridge]', e)
  return AVISO.generico
}

const MOTIVO: Record<Motivo, string> = {
  sin_edicion: 'Falta el nivel o la fecha',
  edicion_desconocida: 'Esa edición no existe en «Curso Online»',
  mal_escrita: 'No está escrita como «#cursoonline 18/01 A1#»',
  dudosa: 'Tiene interrogantes: sin confirmar',
}

/** Por qué no se puede matricular a esta persona en el curso; null si se puede. */
const impedimento = (p: PersonaEdicion, curso: Curso | null) =>
  !p.email ? 'Sin email' : curso && p.matriculadoEn.includes(curso.id) ? 'Ya matriculado' : null

/** Se proponen todos menos los que alguien tiene que mirar antes. */
const propuesta = (ps: PersonaEdicion[]) => new Set(ps.filter((p) => !p.revisar && !p.profesor).map((p) => p.zohoId))

type Props = { usuario: string | null; onSolicitud: (s: Solicitud) => void }

/** Matricula a todos los alumnos de una edición, buscados por su etiqueta en Observaciones y su «Curso Online». */
export function MatriculaPorEdicion({ usuario, onSolicitud }: Props) {
  const [datos, setDatos] = useState<Ediciones | null>(null)
  const [cursos, setCursos] = useState<Curso[]>([])
  const [error, setError] = useState<string | null>(null)
  const [elegida, setElegida] = useState('')
  const [curso, setCurso] = useState<Curso | null>(null)
  const [eligiendoCurso, setEligiendoCurso] = useState(false)
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [verAvisos, setVerAvisos] = useState(false)
  const [enviando, setEnviando] = useState(false)

  const cargar = useCallback(() => {
    setError(null)
    Promise.all([api<Ediciones>('GET', '/api/ediciones'), api<Curso[]>('GET', '/api/cursos')])
      .then(([d, c]) => {
        setDatos(d)
        setCursos(c)
      })
      .catch((e: unknown) => setError(legible(e)))
  }, [])
  useEffect(cargar, [cargar])

  const edicion = datos?.ediciones.find((e) => e.edicion === elegida) ?? null
  const elegibles = (edicion?.personas ?? []).filter((p) => !impedimento(p, curso))
  const ids = elegibles.filter((p) => marcados.has(p.zohoId)).map((p) => p.zohoId)

  function elegirEdicion(nombre: string) {
    const e = datos?.ediciones.find((x) => x.edicion === nombre)
    setElegida(nombre)
    setMarcados(propuesta(e?.personas ?? []))
    // Solo se propone el curso si no hay duda de cuál es.
    setCurso((e?.cursosSugeridos.length === 1 && cursos.find((c) => c.id === e.cursosSugeridos[0])) || null)
    setEligiendoCurso(false)
    setVerAvisos(false)
    setError(null)
  }

  function actualizar() {
    setDatos(null)
    elegirEdicion('')
    cargar()
  }

  function marcar(zohoId: string, si: boolean) {
    setMarcados((previos) => {
      const s = new Set(previos)
      if (si) s.add(zohoId)
      else s.delete(zohoId)
      return s
    })
  }

  async function matricular() {
    if (!curso) return
    setEnviando(true)
    setError(null)
    try {
      onSolicitud(await api<Solicitud>('POST', '/api/matriculas', { modulo: 'Contacts', ids, cursoId: curso.id, ...(usuario ? { solicitante: usuario } : {}) }))
    } catch (e) {
      setError(legible(e))
      setEnviando(false)
    }
  }

  return (
    <main className="flex h-screen flex-col gap-3 p-4">
      <header className="flex items-center gap-2">
        <GraduationCap className="size-5 text-primary" />
        <h1 className="text-base font-semibold">Matricular automáticamente</h1>
      </header>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>No se pudo completar</AlertTitle>
          <AlertDescription>
            {error}
            {!datos && (
              <Button variant="outline" size="sm" className="mt-2" onClick={cargar}>
                Reintentar
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {!datos ? (
        !error && (
          <p className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Buscando alumnos de los cursos online en Zoho…
          </p>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <label className="flex items-center gap-2">
              <span className="text-muted-foreground">Edición</span>
              <select value={elegida} onChange={(e) => elegirEdicion(e.target.value)} className="h-8 rounded-lg border border-input bg-transparent px-2">
                <option value="">Elige una…</option>
                {datos.ediciones.map((e) => (
                  <option key={e.edicion} value={e.edicion}>
                    {e.edicion} ({alumnos(e.personas.length)})
                  </option>
                ))}
              </select>
            </label>
            <Button variant="outline" size="sm" title="Zoho tarda alrededor de un minuto en encontrar una etiqueta recién escrita" onClick={actualizar}>
              Actualizar
            </Button>
            {edicion && (
              <p className="flex min-w-0 items-center gap-2">
                <span className="text-muted-foreground">Curso de Moodle</span>
                <span className="truncate font-medium">{curso?.nombre ?? 'Sin elegir'}</span>
                <Button variant="outline" size="sm" onClick={() => setEligiendoCurso(!eligiendoCurso)}>
                  {eligiendoCurso ? 'Volver a la lista' : curso ? 'Cambiar' : 'Elegir curso'}
                </Button>
              </p>
            )}
          </div>

          {datos.avisos.length > 0 && !eligiendoCurso && (
            <Alert>
              <AlertTriangle />
              <AlertTitle>
                {datos.avisos.length === 1 ? 'Hay 1 etiqueta por revisar' : `Hay ${datos.avisos.length} etiquetas por revisar`} en Observaciones
              </AlertTitle>
              <AlertDescription>
                Pueden faltar alumnos en su edición. Corrígelas en su ficha y pulsa «Actualizar» pasado un minuto, que es lo que tarda Zoho en verlas.{' '}
                <Button variant="outline" size="sm" className="ml-1" aria-expanded={verAvisos} onClick={() => setVerAvisos(!verAvisos)}>
                  {verAvisos ? 'Ocultar' : 'Ver cuáles'}
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {eligiendoCurso ? (
            <SelectorCurso
              elegido={curso}
              onElegir={(c) => {
                setCurso(c)
                setEligiendoCurso(false)
              }}
            />
          ) : verAvisos ? (
            <ListaAvisos avisos={datos.avisos} />
          ) : !edicion ? (
            <p className="flex flex-1 items-center justify-center text-center text-sm text-muted-foreground">Elige una edición para ver a sus alumnos.</p>
          ) : edicion.personas.length === 0 ? (
            <p className="flex flex-1 items-center justify-center text-center text-sm text-muted-foreground">No hay alumnos apuntados a {edicion.edicion}.</p>
          ) : (
            <>
              <label className="flex items-center gap-2 px-3 text-sm">
                <input
                  type="checkbox"
                  disabled={elegibles.length === 0}
                  checked={elegibles.length > 0 && ids.length === elegibles.length}
                  onChange={(e) => setMarcados(new Set(e.target.checked ? elegibles.map((p) => p.zohoId) : []))}
                />
                Marcar todos
                <span className="ml-auto text-muted-foreground">
                  {ids.length} de {edicion.personas.length} marcados
                </span>
              </label>
              <ScrollArea className="min-h-0 flex-1 rounded-lg border">
                <ul aria-label={`Alumnos de ${edicion.edicion}`}>
                  {edicion.personas.map((p) => {
                    const motivo = impedimento(p, curso)
                    return (
                      <li key={p.zohoId} className="border-b last:border-b-0">
                        <label className="flex items-center gap-3 px-3 py-2 text-sm">
                          <input
                            type="checkbox"
                            disabled={motivo !== null}
                            checked={motivo === null && marcados.has(p.zohoId)}
                            onChange={(e) => marcar(p.zohoId, e.target.checked)}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">{p.nombre ?? `Registro ${p.zohoId}`}</span>
                            <span className="block text-xs text-muted-foreground">{p.email ?? 'La ficha no tiene email: Moodle lo necesita'}</span>
                          </span>
                          <span className="flex flex-wrap justify-end gap-1">
                            {motivo && <Badge variant={p.email ? 'secondary' : 'destructive'}>{motivo}</Badge>}
                            {p.revisar && (
                              <Badge variant="outline" title={MOTIVO[p.revisar]}>
                                {p.revisar === 'dudosa' ? 'Sin confirmar (??)' : 'Etiqueta mal escrita'}
                              </Badge>
                            )}
                            {!p.etiqueta && <Badge variant="outline">Solo en «Curso Online»</Badge>}
                            {p.profesor && <Badge variant="outline">Profesor en Zoho</Badge>}
                            {p.nota && <Badge variant="secondary">{p.nota.slice(0, 40)}</Badge>}
                          </span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </ScrollArea>
            </>
          )}
        </>
      )}

      <footer className="flex items-center justify-end gap-2 border-t pt-3">
        <p className="mr-auto text-sm text-muted-foreground">
          {ids.length > MAXIMO ? `Como mucho ${MAXIMO} por vez: desmarca ${ids.length - MAXIMO}.` : edicion && !curso ? 'Elige el curso de Moodle' : ''}
        </p>
        <Button variant="outline" onClick={() => cerrar(false)}>
          Cancelar
        </Button>
        <Button disabled={!curso || eligiendoCurso || verAvisos || ids.length === 0 || ids.length > MAXIMO || enviando} onClick={matricular}>
          {enviando && <Loader2 className="animate-spin" />}
          Matricular {alumnos(ids.length)}
        </Button>
      </footer>
    </main>
  )
}

function ListaAvisos({ avisos }: { avisos: AvisoEtiqueta[] }) {
  return (
    <ScrollArea className="min-h-0 flex-1 rounded-lg border">
      <ul aria-label="Etiquetas por revisar">
        {avisos.map((a, i) => (
          <li key={`${a.zohoId}-${i}`} className="flex items-center gap-3 border-b px-3 py-2 text-sm last:border-b-0">
            <div className="min-w-0 flex-1">
              <p className="font-medium">{a.nombre ?? `Registro ${a.zohoId}`}</p>
              <p className="text-xs text-muted-foreground">
                <code>{a.texto}</code> · {MOTIVO[a.motivo]}
                {a.edicion && ` · Se lee ${a.edicion}`}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => abrirFicha(a.zohoId)}>
              Abrir ficha
            </Button>
          </li>
        ))}
      </ul>
    </ScrollArea>
  )
}
