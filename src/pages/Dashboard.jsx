import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardCheck, Clock, PackageCheck, ShieldAlert, Ticket, Wrench } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { ESTADOS, estadoLabel } from '../lib/estados'
import PageHeader from '../components/ui/PageHeader'
import Card, { CardBody, CardHeader } from '../components/ui/Card'
import StatCard from '../components/ui/StatCard'
import { PageLoading } from '../components/ui/Spinner'
import Button from '../components/ui/Button'

const TONO_ESTADO = {
  nuevo: 'cyan',
  en_progreso: 'amber',
  esperando_cliente: 'purple',
  resuelto: 'emerald',
  cerrado: 'slate',
}

// Casos que calcula la vista v_alertas_actuales (migración 041).
const TIPOS_ALERTA = [
  { tipo: 'reparacion_atrasada', titulo: 'Reparaciones atrasadas', icono: Clock, color: 'text-red-500', unidad: 'día(s) de atraso' },
  { tipo: 'ticket_estancado', titulo: 'Sin movimiento', icono: AlertTriangle, color: 'text-amber-500', unidad: 'día(s) sin movimiento' },
  { tipo: 'garantia_por_vencer', titulo: 'Garantías por vencer', icono: ShieldAlert, color: 'text-cyan-600', unidad: 'día(s) restantes' },
]

export default function Dashboard() {
  const [alertas, setAlertas] = useState([])
  const [conteosSoporte, setConteosSoporte] = useState({})
  const [conteosReparacion, setConteosReparacion] = useState({})
  const [conteosProcedimiento, setConteosProcedimiento] = useState({})
  const [stockBajo, setStockBajo] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    cargarResumen()
  }, [])

  async function cargarResumen() {
    setLoading(true)

    const { data: tickets } = await supabase.from('tickets').select('estado, tipo')

    const soporte = Object.fromEntries(ESTADOS.map((e) => [e, 0]))
    const reparacion = Object.fromEntries(ESTADOS.map((e) => [e, 0]))
    const procedimiento = Object.fromEntries(ESTADOS.map((e) => [e, 0]))

    tickets?.forEach((t) => {
      const destino = t.tipo === 'reparacion' ? reparacion : t.tipo === 'procedimiento' ? procedimiento : soporte
      destino[t.estado] = (destino[t.estado] ?? 0) + 1
    })

    setConteosSoporte(soporte)
    setConteosReparacion(reparacion)
    setConteosProcedimiento(procedimiento)

    const { data: items } = await supabase
      .from('inventario_items')
      .select('id, nombre, cantidad_stock, cantidad_minima')
    setStockBajo((items ?? []).filter((i) => i.cantidad_stock <= i.cantidad_minima))

    const { data: casos } = await supabase
      .from('v_alertas_actuales')
      .select('tipo, ticket_id, codigo, titulo, cliente, dias, detalle')
      .order('dias', { ascending: false })
    setAlertas(casos ?? [])

    setLoading(false)
  }

  if (loading) return <PageLoading label="Cargando resumen…" />

  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Resumen general de soporte, reparaciones, altas/bajas e inventario." />

      <Card className="mb-6">
        <CardHeader
          title="Requiere atención"
          subtitle={
            alertas.length > 0
              ? `${alertas.length} caso(s): reparaciones atrasadas, tickets sin movimiento y garantías por vencer`
              : undefined
          }
        />
        <CardBody>
          {alertas.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              Nada pendiente: no hay reparaciones atrasadas, tickets estancados ni garantías por vencer.
            </div>
          ) : (
            <div className="space-y-4">
              {TIPOS_ALERTA.map(({ tipo, titulo, icono: Icono, color, unidad }) => {
                const casos = alertas.filter((a) => a.tipo === tipo)
                if (casos.length === 0) return null
                return (
                  <div key={tipo}>
                    <h3 className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <Icono className={`h-4 w-4 ${color}`} />
                      {titulo} ({casos.length})
                    </h3>
                    <ul className="divide-y divide-slate-100">
                      {casos.map((a) => (
                        <li key={`${a.tipo}-${a.ticket_id}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                          <Link to={`/tickets/${a.ticket_id}`} className="min-w-0 text-slate-700 hover:text-cyan-700">
                            <span className="font-medium text-cyan-700">{a.codigo}</span> · {a.cliente}
                            <span className="block truncate text-xs text-slate-400">{a.titulo}</span>
                          </Link>
                          <span className="shrink-0 text-right text-xs text-slate-500">
                            <span className="font-semibold text-slate-700">{a.dias}</span> {unidad}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </div>
          )}
        </CardBody>
      </Card>

      <div className="mb-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-navy-800">
            <Ticket className="h-4 w-4 text-slate-400" />
            Tickets de soporte
          </h2>
          <Link to="/tickets" className="flex items-center gap-1 text-xs font-medium text-cyan-700 hover:text-cyan-800">
            Ver todos <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {ESTADOS.map((estado) => (
            <StatCard
              key={estado}
              value={conteosSoporte[estado] ?? 0}
              label={estadoLabel('soporte', estado)}
              tono={TONO_ESTADO[estado]}
            />
          ))}
        </div>
      </div>

      <div className="mb-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-navy-800">
            <Wrench className="h-4 w-4 text-slate-400" />
            Reparaciones (taller)
          </h2>
          <Link to="/reparaciones" className="flex items-center gap-1 text-xs font-medium text-cyan-700 hover:text-cyan-800">
            Ver todas <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {ESTADOS.map((estado) => (
            <StatCard
              key={estado}
              value={conteosReparacion[estado] ?? 0}
              label={estadoLabel('reparacion', estado)}
              tono={TONO_ESTADO[estado]}
            />
          ))}
        </div>
      </div>

      <div className="mb-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-navy-800">
            <ClipboardCheck className="h-4 w-4 text-slate-400" />
            Altas y bajas (PRO-TI-001)
          </h2>
          <Link to="/altas-bajas" className="flex items-center gap-1 text-xs font-medium text-cyan-700 hover:text-cyan-800">
            Ver todas <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {ESTADOS.map((estado) => (
            <StatCard
              key={estado}
              value={conteosProcedimiento[estado] ?? 0}
              label={estadoLabel('procedimiento', estado)}
              tono={TONO_ESTADO[estado]}
            />
          ))}
        </div>
      </div>

      <Card>
        <CardHeader
          title="Alertas de stock bajo"
          subtitle={stockBajo.length > 0 ? `${stockBajo.length} ítem(s) por debajo del mínimo` : undefined}
        />
        <CardBody>
          {stockBajo.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              Todo el inventario está por encima del mínimo.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {stockBajo.map((item) => (
                <li key={item.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="flex items-center gap-2 text-slate-700">
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                    {item.nombre}
                  </span>
                  <span className="font-medium text-red-600">
                    {item.cantidad_stock} / mín. {item.cantidad_minima}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Button as={Link} to="/inventario" variant="link" size="sm" className="mt-3">
            <PackageCheck className="h-3.5 w-3.5" />
            Ver inventario completo
          </Button>
        </CardBody>
      </Card>
    </div>
  )
}
