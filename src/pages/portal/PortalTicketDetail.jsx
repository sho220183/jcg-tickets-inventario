import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Calendar, Ticket as TicketIcon } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { estadoLabel, tipoTicketLabel, TIPO_EQUIPO_LABEL } from '../../lib/estados'
import { formatearFecha, formatearGs } from '../../lib/comprobantes'
import Badge from '../../components/ui/Badge'
import Card, { CardBody, CardHeader } from '../../components/ui/Card'
import EmptyState from '../../components/ui/EmptyState'
import { PageLoading } from '../../components/ui/Spinner'

const ESTADO_TONO = {
  nuevo: 'cyan',
  en_progreso: 'amber',
  esperando_cliente: 'purple',
  resuelto: 'emerald',
  cerrado: 'slate',
}

export default function PortalTicketDetail() {
  const { id } = useParams()
  const [ticket, setTicket] = useState(null)
  const [equipo, setEquipo] = useState(null)
  const [eventos, setEventos] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    cargarTicket()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  async function cargarTicket() {
    setLoading(true)
    const { data, error } = await supabase
      .from('tickets')
      .select('id, codigo, titulo, descripcion, categoria, tipo, prioridad, estado, created_at, closed_at')
      .eq('id', id)
      .maybeSingle()

    if (error) console.error(error)
    setTicket(data ?? null)

    if (data) {
      // Las políticas de la base solo devuelven notas marcadas como visibles y cambios de estado.
      const { data: ev } = await supabase
        .from('ticket_eventos')
        .select('id, tipo, contenido, estado_anterior, estado_nuevo, created_at')
        .eq('ticket_id', id)
        .order('created_at', { ascending: false })
      setEventos(ev ?? [])

      if (data.tipo === 'reparacion') {
        const { data: eq } = await supabase
          .from('equipos_reparacion')
          .select('*')
          .eq('ticket_id', id)
          .maybeSingle()
        setEquipo(eq ?? null)
      }
    }
    setLoading(false)
  }

  if (loading) return <PageLoading label="Cargando ticket…" />

  if (!ticket) {
    return (
      <EmptyState
        icon={TicketIcon}
        title="Ticket no encontrado"
        description="Puede que no exista o que no tengas acceso a él."
        action={
          <Link to="/portal" className="text-sm font-medium text-cyan-700 hover:text-cyan-800">
            Volver a mis tickets
          </Link>
        }
      />
    )
  }

  return (
    <div>
      <Link to="/portal" className="mb-4 flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-700">
        <ArrowLeft className="h-4 w-4" />
        Volver a mis tickets
      </Link>

      <Card>
        <CardHeader
          title={`${ticket.codigo} — ${ticket.titulo}`}
          subtitle={tipoTicketLabel(ticket.tipo)}
          action={<Badge tono={ESTADO_TONO[ticket.estado]}>{estadoLabel(ticket.tipo, ticket.estado)}</Badge>}
        />
        <CardBody>
          {ticket.descripcion && (
            <p className="mb-4 whitespace-pre-wrap text-sm text-slate-700">{ticket.descripcion}</p>
          )}

          <dl className="grid grid-cols-2 gap-4 text-sm">
            {ticket.categoria && (
              <div>
                <dt className="text-xs text-slate-400">Categoría</dt>
                <dd className="capitalize text-slate-700">{ticket.categoria}</dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-slate-400">Prioridad</dt>
              <dd className="capitalize text-slate-700">{ticket.prioridad}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-1 text-xs text-slate-400">
                <Calendar className="h-3 w-3" /> Creado
              </dt>
              <dd className="text-slate-700">{new Date(ticket.created_at).toLocaleDateString('es-PY')}</dd>
            </div>
            {ticket.closed_at && (
              <div>
                <dt className="flex items-center gap-1 text-xs text-slate-400">
                  <Calendar className="h-3 w-3" /> Cerrado
                </dt>
                <dd className="text-slate-700">{new Date(ticket.closed_at).toLocaleDateString('es-PY')}</dd>
              </div>
            )}
          </dl>
        </CardBody>
      </Card>

      {equipo && (
        <Card className="mt-4">
          <CardHeader title="Tu equipo" subtitle={TIPO_EQUIPO_LABEL[equipo.tipo_equipo] ?? equipo.tipo_equipo} />
          <CardBody>
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-slate-400">Marca / modelo</dt>
                <dd className="text-slate-700">{[equipo.marca, equipo.modelo].filter(Boolean).join(' ') || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">N° de serie</dt>
                <dd className="text-slate-700">{equipo.numero_serie || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">Entrega estimada</dt>
                <dd className="text-slate-700">{formatearFecha(equipo.fecha_estimada_entrega)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">Presupuesto</dt>
                <dd className="text-slate-700">
                  {equipo.presupuesto_estimado ? formatearGs(equipo.presupuesto_estimado) : 'Todavía sin presupuesto'}
                  {equipo.presupuesto_estimado > 0 && (
                    <span className="block text-xs text-slate-500">
                      {equipo.presupuesto_aprobado === null
                        ? 'Pendiente de tu respuesta (te lo enviamos por email)'
                        : equipo.presupuesto_aprobado
                          ? 'Aprobado ✓'
                          : 'Rechazado'}
                    </span>
                  )}
                </dd>
              </div>
              {equipo.fecha_entrega_real && (
                <div className="col-span-2">
                  <dt className="text-xs text-slate-400">Garantía</dt>
                  <dd className="text-slate-700">
                    {equipo.garantia_dias} días, hasta el{' '}
                    {formatearFecha(
                      new Date(new Date(equipo.fecha_entrega_real).getTime() + equipo.garantia_dias * 86400000)
                        .toLocaleDateString('en-CA', { timeZone: 'America/Asuncion' })
                    )}
                  </dd>
                </div>
              )}
            </dl>
          </CardBody>
        </Card>
      )}

      <Card className="mt-4">
        <CardHeader title="Seguimiento" subtitle="Cambios de estado y novedades de nuestro equipo" />
        <CardBody>
          {eventos.length === 0 ? (
            <p className="text-sm text-slate-400">Todavía no hay novedades para mostrar.</p>
          ) : (
            <ul className="space-y-3">
              {eventos.map((ev) => (
                <li key={ev.id} className="border-l-2 border-cyan-200 pl-3 text-sm">
                  <p className="text-slate-700">
                    {ev.tipo === 'cambio_estado'
                      ? `Estado: ${estadoLabel(ticket.tipo, ev.estado_anterior)} → ${estadoLabel(ticket.tipo, ev.estado_nuevo)}`
                      : ev.contenido}
                  </p>
                  <p className="text-xs text-slate-400">{new Date(ev.created_at).toLocaleString('es-PY')}</p>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  )
}
