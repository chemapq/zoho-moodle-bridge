import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { api, AVISO, ErrorApi } from '@/lib/zoho'
import type { Categoria, Curso } from '@/lib/tipos'
import { cn } from '@/lib/utils'

// Sin tildes ni mayúsculas: «paginas» encuentra «Páginas».
const normalizar = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es')

const fecha = (f: string | null) => (f ? new Date(f).toLocaleDateString('es-ES') : null)

type Props = {
  elegido: Curso | null
  onElegir: (c: Curso) => void
  /** Cursos que se ven pero no se pueden elegir, con el motivo («Ya matriculado», «No matriculado»…). */
  bloqueo?: (c: Curso) => string | null
}

export function SelectorCurso({ elegido, onElegir, bloqueo }: Props) {
  const [cursos, setCursos] = useState<Curso[] | null>(null)
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [texto, setTexto] = useState('')
  const [categoria, setCategoria] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Se cargan una vez y se filtran aquí: son unos cientos y así la búsqueda es instantánea.
  useEffect(() => {
    Promise.all([api<Curso[]>('GET', '/api/cursos'), api<Categoria[]>('GET', '/api/categorias')])
      .then(([c, cat]) => {
        if (!Array.isArray(c)) throw new ErrorApi(AVISO.generico, 0, { cursos: c })
        setCursos(c)
        setCategorias(Array.isArray(cat) ? cat : [])
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  const visibles = useMemo(() => {
    // Cada palabra por separado y en cualquier orden: «a1 español 19» encuentra «A1 Español - 19.10.26».
    const palabras = normalizar(texto).split(/\s+/).filter(Boolean)
    return (cursos ?? []).filter((c) => {
      if (categoria && String(c.categoriaId) !== categoria) return false
      const donde = normalizar(`${c.nombre} ${c.nombreCorto} ${c.categoria ?? ''}`)
      return palabras.every((p) => donde.includes(p))
    })
  }, [cursos, texto, categoria])

  if (error)
    return (
      <Alert variant="destructive">
        <AlertTitle>No se pueden mostrar los cursos de Moodle</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus placeholder="Buscar curso por nombre o código" value={texto} onChange={(e) => setTexto(e.target.value)} className="pl-8" />
        </div>
        <select
          aria-label="Categoría"
          value={categoria}
          onChange={(e) => setCategoria(e.target.value)}
          className="h-8 max-w-56 rounded-lg border border-input bg-transparent px-2 text-sm"
        >
          <option value="">Todas las categorías</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre ?? `Categoría ${c.id}`} ({c.cursos})
            </option>
          ))}
        </select>
      </div>
      <p className="text-xs text-muted-foreground">{cursos ? `${visibles.length} de ${cursos.length} cursos` : 'Cargando cursos de Moodle…'}</p>
      <ScrollArea className="min-h-0 flex-1 rounded-lg border">
        {cursos && visibles.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">Ningún curso coincide con la búsqueda.</p>}
        <ul role="listbox" aria-label="Cursos de Moodle">
          {visibles.map((c) => {
            const motivo = bloqueo?.(c) ?? null
            return (
              <li key={c.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={elegido?.id === c.id}
                  aria-disabled={motivo !== null}
                  disabled={motivo !== null}
                  onClick={() => onElegir(c)}
                  className={cn(
                    'flex w-full flex-col items-start gap-0.5 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted',
                    elegido?.id === c.id && 'bg-primary/10 hover:bg-primary/15',
                    motivo !== null && 'cursor-not-allowed opacity-60 hover:bg-transparent',
                  )}
                >
                  <span className="flex w-full items-start justify-between gap-2">
                    <span className="font-medium">{c.nombre}</span>
                    {motivo && <Badge variant="secondary">{motivo}</Badge>}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {[c.categoria, c.nombreCorto, fecha(c.inicio) && `${fecha(c.inicio)} – ${fecha(c.fin) ?? '…'}`].filter(Boolean).join(' · ')}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </ScrollArea>
    </div>
  )
}
