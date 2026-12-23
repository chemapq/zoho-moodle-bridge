import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { CheckCircle2, GraduationCap, Loader2 } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import { MatriculasActuales } from '@/componentes/MatriculasActuales'
import { MatriculaPorEdicion } from '@/componentes/MatriculaPorEdicion'
import { RolPersonas } from '@/componentes/RolPersonas'
import { SelectorCurso } from '@/componentes/SelectorCurso'
import { TablaBajas } from '@/componentes/TablaBajas'
import { TablaPersonas } from '@/componentes/TablaPersonas'
import type { Curso, Lote, MatriculaPersona, ResultadoBaja, Rol, Seleccionada, Solicitud } from '@/lib/tipos'
import { cn } from '@/lib/utils'
import { api, AVISO, cerrar, ErrorApi, iniciar, type Contexto } from '@/lib/zoho'

const NOMBRE_MODULO = { Contacts: 'Personas', Leads: 'Leads' } as const
// Solo mensajes pensados para el usuario; lo inesperado se resume y su detalle va a la consola.
const legible = (e: unknown) => {
  if (e instanceof ErrorApi) return e.message
  console.warn('[moodle-bridge]', e)
  return AVISO.generico
}
const personas = (n: number) => (n === 1 ? '1 persona' : `${n} personas`)

type Accion = 'matricular' | 'baja'

export default function App() {
  const [ctx, setCtx] = useState<Contexto | null>(null)
  const [curso, setCurso] = useState<Curso | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [solicitud, setSolicitud] = useState<Solicitud | null>(null)
  const [lote, setLote] = useState<Lote | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [actuales, setActuales] = useState<MatriculaPersona[]>([])
  const [seleccion, setSeleccion] = useState<Seleccionada[] | null>(null)
  const [errorSeleccion, setErrorSeleccion] = useState<string | null>(null)
  const [profesores, setProfesores] = useState<Set<string>>(new Set())
  const [accion, setAccion] = useState<Accion>('matricular')
  const [confirmando, setConfirmando] = useState(false)
  const [bajas, setBajas] = useState<ResultadoBaja | null>(null)

  useEffect(() => {
    iniciar()
      .then(setCtx)
      .catch((e: unknown) => {
        console.warn('[moodle-bridge] Zoho no inició el widget', e)
        setError('No se ha podido abrir desde Zoho. Cierra esta ventana y vuelve a pulsar el botón «Matricular en Moodle».')
      })
  }, [])

  // Quiénes son y con qué rol se propone inscribirlos: profesor si tienen esa casilla en Zoho.
  const leerSeleccion = useCallback(() => {
    if (!ctx?.ids.length) return
    setErrorSeleccion(null)
    api<Seleccionada[]>('POST', '/api/personas', { modulo: ctx.modulo, ids: ctx.ids })
      .then((ps) => {
        setSeleccion(ps)
        setProfesores(new Set(ps.filter((p) => p.profesor).map((p) => p.zohoId)))
      })
      .catch((e: unknown) => setErrorSeleccion(legible(e)))
  }, [ctx])
  useEffect(leerSeleccion, [leerSeleccion])

  function cambiarRol(zohoId: string, rol: Rol) {
    setProfesores((previos) => {
      const s = new Set(previos)
      if (rol === 'profesor') s.add(zohoId)
      else s.delete(zohoId)
      return s
    })
  }

  // Una sola persona (botón de la ficha): sus matrículas actuales.
  useEffect(() => {
    if (ctx?.ids.length !== 1) return
    api<MatriculaPersona[]>('GET', `/api/personas/${ctx.modulo}/${ctx.ids[0]}/matriculas`)
      .then(setActuales)
      .catch(() => setActuales([]))
  }, [ctx])
  const matriculadoEn = new Set(actuales.filter((m) => m.estado === 'matriculado').map((m) => m.curso.id))
  // Con una sola persona se sabe en qué cursos está: al matricular no se eligen esos; al dar de baja, solo esos.
  const bloqueo = (c: Curso) => {
    if (ctx?.ids.length !== 1) return null
    if (accion === 'matricular') return matriculadoEn.has(c.id) ? 'Ya matriculado' : null
    return matriculadoEn.has(c.id) ? null : 'No matriculado'
  }

  function cambiarAccion(a: Accion) {
    setAccion(a)
    setCurso(null)
    setConfirmando(false)
    setError(null)
  }

  // Mientras el lote no termine, se consulta cada 2 segundos.
  useEffect(() => {
    if (!solicitud) return
    let activo = true
    const consultar = async () => {
      try {
        const l = await api<Lote>('GET', `/api/lotes/${solicitud.lote}`)
        if (!activo) return
        setLote(l)
        if (!l.terminado) setTimeout(consultar, 2000)
      } catch (e) {
        if (activo) setError(`${legible(e)} Las matrículas siguen procesándose aunque no se vea su progreso.`)
      }
    }
    void consultar()
    return () => {
      activo = false
    }
  }, [solicitud])

  async function matricular() {
    if (!ctx || !curso) return
    setEnviando(true)
    setError(null)
    try {
      setSolicitud(
        await api<Solicitud>('POST', '/api/matriculas', {
          modulo: ctx.modulo,
          ids: ctx.ids,
          cursoId: curso.id,
          profesores: [...profesores],
          ...(ctx.usuario ? { solicitante: ctx.usuario } : {}),
        }),
      )
    } catch (e) {
      setError(legible(e))
    } finally {
      setEnviando(false)
    }
  }

  async function darDeBaja() {
    if (!ctx || !curso) return
    setEnviando(true)
    setError(null)
    try {
      setBajas(
        await api<ResultadoBaja>('POST', '/api/bajas', {
          modulo: ctx.modulo,
          ids: ctx.ids,
          cursoId: curso.id,
          ...(ctx.usuario ? { solicitante: ctx.usuario } : {}),
        }),
      )
    } catch (e) {
      setError(legible(e))
    } finally {
      setEnviando(false)
      setConfirmando(false)
    }
  }

  if (!ctx)
    return (
      <Centro>
        {error ? <p className="text-sm text-destructive">{error}</p> : <Loader2 className="size-5 animate-spin text-muted-foreground" />}
      </Centro>
    )

  // Abierto sin seleccionar a nadie (botón «Matricular automáticamente» de Personas): por edición del curso.
  if (ctx.ids.length === 0 && ctx.modulo === 'Contacts' && !solicitud)
    return <MatriculaPorEdicion usuario={ctx.usuario} onSolicitud={setSolicitud} />

  if (ctx.ids.length === 0 && !solicitud)
    return (
      <Centro>
        <p className="text-sm text-muted-foreground">Selecciona al menos una persona en la lista y vuelve a pulsar el botón.</p>
      </Centro>
    )

  const total = solicitud?.total ?? ctx.ids.length
  const hechos = lote ? lote.resumen.matriculados + lote.resumen.errores : 0

  return (
    <main className="flex h-screen flex-col gap-3 p-4">
      <header className="flex items-center gap-2">
        <GraduationCap className="size-5 text-primary" />
        <h1 className="text-base font-semibold">Matricular en Moodle</h1>
        <span className="ml-auto text-sm text-muted-foreground">
          {personas(solicitud?.total ?? ctx.ids.length)} · {NOMBRE_MODULO[ctx.modulo]}
        </span>
      </header>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>No se pudo completar</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {bajas ? (
        <>
          <section className="space-y-1 text-sm">
            <p>
              <span className="text-muted-foreground">Curso:</span> <span className="font-medium">{bajas.curso.nombre}</span>
            </p>
            <p className="flex items-center gap-2">
              <CheckCircle2 className="size-4 text-primary" />
              {bajas.bajas === 1 ? '1 baja' : `${bajas.bajas} bajas`} de {personas(bajas.total)}.
            </p>
          </section>
          <ScrollArea className="min-h-0 flex-1 rounded-lg border">
            <TablaBajas personas={bajas.personas} />
          </ScrollArea>
          <footer className="flex justify-end border-t pt-3">
            <Button onClick={() => cerrar(true)}>Cerrar</Button>
          </footer>
        </>
      ) : !solicitud ? (
        <>
          <div role="tablist" aria-label="Acción" className="inline-flex w-fit rounded-lg border p-0.5">
            {(
              [
                ['matricular', 'Matricular'],
                ['baja', 'Dar de baja'],
              ] as const
            ).map(([a, texto]) => (
              <button
                key={a}
                type="button"
                role="tab"
                aria-selected={accion === a}
                onClick={() => cambiarAccion(a)}
                className={cn(
                  'rounded-md px-3 py-1 text-sm',
                  accion === a ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted',
                )}
              >
                {texto}
              </button>
            ))}
          </div>
          <MatriculasActuales filas={actuales} />
          {accion === 'matricular' && (
            <RolPersonas personas={seleccion} profesores={profesores} onCambiar={cambiarRol} error={errorSeleccion} onReintentar={leerSeleccion} />
          )}
          <SelectorCurso elegido={curso} onElegir={setCurso} bloqueo={bloqueo} />
          {confirmando && curso && (
            <Alert>
              <AlertTitle>
                ¿Dar de baja a {personas(ctx.ids.length)} en «{curso.nombre}»?
              </AlertTitle>
              <AlertDescription>
                Se suspende su matrícula en Moodle y dejan de ver el curso. Moodle conserva sus notas y su progreso: se deshace volviendo a
                matricular.
              </AlertDescription>
            </Alert>
          )}
          <footer className="flex items-center justify-end gap-2 border-t pt-3">
            <p className="mr-auto truncate text-sm text-muted-foreground">{curso ? curso.nombre : 'Elige un curso'}</p>
            {accion === 'matricular' ? (
              <>
                <Button variant="outline" onClick={() => cerrar(false)}>
                  Cancelar
                </Button>
                <Button disabled={!curso || !seleccion || enviando} onClick={matricular}>
                  {enviando && <Loader2 className="animate-spin" />}
                  Matricular {personas(ctx.ids.length)}
                  {profesores.size > 0 && (ctx.ids.length === 1 ? ' como profesor' : ` (${profesores.size} como profesor)`)}
                </Button>
              </>
            ) : confirmando ? (
              <>
                <Button variant="outline" disabled={enviando} onClick={() => setConfirmando(false)}>
                  Volver
                </Button>
                <Button variant="destructive" disabled={enviando} onClick={darDeBaja}>
                  {enviando && <Loader2 className="animate-spin" />}
                  Sí, dar de baja
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => cerrar(false)}>
                  Cancelar
                </Button>
                <Button variant="destructive" disabled={!curso} onClick={() => setConfirmando(true)}>
                  Dar de baja a {personas(ctx.ids.length)}
                </Button>
              </>
            )}
          </footer>
        </>
      ) : (
        <>
          <section className="space-y-2">
            <p className="text-sm">
              <span className="text-muted-foreground">Curso:</span> <span className="font-medium">{solicitud.curso.nombre}</span>
            </p>
            {lote?.terminado ? (
              <p className="flex items-center gap-2 text-sm">
                <CheckCircle2 className="size-4 text-primary" />
                Terminado: {lote.resumen.matriculados} matriculadas, {lote.resumen.errores} con error
                {solicitud.yaMatriculados > 0 && ` (${solicitud.yaMatriculados} ya lo estaban: conservan su rol)`}.
              </p>
            ) : (
              <>
                <Progress value={total ? (hechos / total) * 100 : 0} />
                <p className="text-xs text-muted-foreground">
                  Procesando {hechos} de {total}… Puedes cerrar esta ventana: sigue en segundo plano.
                </p>
              </>
            )}
          </section>
          <ScrollArea className="min-h-0 flex-1 rounded-lg border">{lote && <TablaPersonas personas={lote.personas} />}</ScrollArea>
          <footer className="flex justify-end border-t pt-3">
            <Button onClick={() => cerrar(true)}>Cerrar</Button>
          </footer>
        </>
      )}
    </main>
  )
}

function Centro({ children }: { children: ReactNode }) {
  return <main className="flex h-screen items-center justify-center p-6 text-center">{children}</main>
}
