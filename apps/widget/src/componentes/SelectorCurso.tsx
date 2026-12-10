import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { api } from '@/lib/zoho'
import type { Categoria, Curso } from '@/lib/tipos'
import { cn } from '@/lib/utils'

const fecha = (f: string | null) => (f ? new Date(f).toLocaleDateString('es-ES') : null)

export function SelectorCurso({ elegido, onElegir }: { elegido: Curso | null; onElegir: (c: Curso) => void }) {
  const [cursos, setCursos] = useState<Curso[] | null>(null)
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [texto, setTexto] = useState('')
  const [categoria, setCategoria] = useState('')
  const [error, setError] = useState<string | null>(null)

  // Se cargan una vez y se filtran aquí: son unos cientos y así la búsqueda es instantánea.
  useEffect(() => {
    Promise.all([api<Curso[]>('GET', '/api/cursos'), api<Categoria[]>('GET', '/api/categorias')])
      .then(([c, cat]) => {
        setCursos(c)
        setCategorias(cat)
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  const visibles = useMemo(() => {
    const q = texto.trim().toLocaleLowerCase('es')
    return (cursos ?? []).filter(
      (c) =>
        (!categoria || String(c.categoriaId) === categoria) &&
        (!q || c.nombre.toLocaleLowerCase('es').includes(q) || c.nombreCorto.toLocaleLowerCase('es').includes(q)),
    )
  }, [cursos, texto, categoria])

  if (error) return <p className="text-sm text-destructive">No se pudieron cargar los cursos: {error}</p>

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
        <ul role="listbox" aria-label="Cursos de Moodle">
          {visibles.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                role="option"
                aria-selected={elegido?.id === c.id}
                onClick={() => onElegir(c)}
                className={cn(
                  'flex w-full flex-col items-start gap-0.5 border-b px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted',
                  elegido?.id === c.id && 'bg-primary/10 hover:bg-primary/15',
                )}
              >
                <span className="font-medium">{c.nombre}</span>
                <span className="text-xs text-muted-foreground">
                  {[c.categoria, c.nombreCorto, fecha(c.inicio) && `${fecha(c.inicio)} – ${fecha(c.fin) ?? '…'}`].filter(Boolean).join(' · ')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </ScrollArea>
    </div>
  )
}
