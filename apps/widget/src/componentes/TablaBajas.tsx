import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { ResultadoBaja } from '@/lib/tipos'

/** Resultado de una baja: a quién se le suspendió la matrícula y, a quien no, por qué. */
export function TablaBajas({ personas }: { personas: ResultadoBaja['personas'] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Persona</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead>Detalle</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {personas.map((p) => (
          <TableRow key={p.zohoId}>
            <TableCell>
              <div className={p.nombre ? 'font-medium' : 'text-muted-foreground'}>{p.nombre ?? `Registro ${p.zohoId}`}</div>
              {p.email && <div className="text-xs text-muted-foreground">{p.email}</div>}
            </TableCell>
            <TableCell>{p.baja ? <Badge variant="outline">Baja en Moodle</Badge> : <Badge variant="secondary">Sin cambios</Badge>}</TableCell>
            <TableCell className="max-w-64 text-xs whitespace-normal text-muted-foreground">
              {p.baja ? 'Matrícula suspendida: conserva notas y progreso' : p.motivo}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
