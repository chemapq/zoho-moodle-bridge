import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { Persona } from '@/lib/tipos'
import { EstadoBadge } from './estado'

export function TablaPersonas({ personas }: { personas: Persona[] }) {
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
              <div className={p.nombre ? 'font-medium' : 'text-muted-foreground'}>
                {p.nombre ?? (p.estado === 'pendiente' || p.estado === 'en_curso' ? 'Leyendo ficha de Zoho…' : `Registro ${p.zohoId}`)}
              </div>
              {p.email && <div className="text-xs text-muted-foreground">{p.email}</div>}
            </TableCell>
            <TableCell>
              <EstadoBadge estado={p.estado} completado={p.completado} />
            </TableCell>
            <TableCell className="max-w-64 text-xs whitespace-normal text-muted-foreground">
              {p.error ?? (p.estado === 'matriculado' ? (p.usuarioCreado ? 'Usuario nuevo: Moodle le envía la contraseña por email' : 'Ya tenía usuario en Moodle') : '')}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
