import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { Persona } from '@/lib/tipos'
import { EstadoBadge, RolBadge } from './estado'

/**
 * El error de cada persona, en palabras de usuario. Los que redacta la API para el usuario (sin email,
 * usuario suspendido, email repetido…) se dejan tal cual; los técnicos se resumen y el original queda al pasar el ratón.
 */
function errorLegible(error: string) {
  if (/^Zoho\b/.test(error)) return 'No se pudo leer la ficha en Zoho. Vuelve a intentarlo.'
  if (/no responde|HTTP (5\d\d|429)/i.test(error)) return 'Moodle no respondía. Vuelve a intentarlo más tarde.'
  if (/no puede asignar ese rol/.test(error)) return 'La integración no tiene permiso en Moodle para inscribir con ese rol. Avisa al equipo técnico.'
  if (/^(core|enrol)_\w+:/.test(error)) return 'Moodle no aceptó la matrícula. Avisa al equipo técnico.'
  return error
}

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
              <div className="flex flex-wrap gap-1">
                <EstadoBadge estado={p.estado} completado={p.completado} />
                <RolBadge rol={p.rol} />
              </div>
            </TableCell>
            <TableCell className="max-w-64 text-xs whitespace-normal text-muted-foreground">
              {p.error ? <span title={p.error}>{errorLegible(p.error)}</span> : (p.estado === 'matriculado' ? (p.usuarioCreado ? 'Usuario nuevo: Moodle le envía la contraseña por email' : 'Ya tenía usuario en Moodle') : '')}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
