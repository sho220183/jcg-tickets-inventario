import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Clock, XCircle } from 'lucide-react'
import { EMPRESA } from '../lib/empresa'
import { formatearGs } from '../lib/comprobantes'
import Button from '../components/ui/Button'
import { Textarea } from '../components/ui/Field'
import { PageLoading } from '../components/ui/Spinner'

// Página PÚBLICA (sin login). Habla solo con la Edge Function "aprobar-presupuesto".
const URL_FUNCION = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/aprobar-presupuesto`

const MENSAJES_FINALES = {
  aprobado: { icono: CheckCircle2, color: 'text-emerald-600', titulo: 'Presupuesto aprobado', texto: 'Ya registramos tu aprobación. Nos ponemos a trabajar en tu equipo y te avisaremos cuando esté listo.' },
  rechazado: { icono: XCircle, color: 'text-slate-500', titulo: 'Presupuesto rechazado', texto: 'Registramos tu respuesta. Nos pondremos en contacto con vos para coordinar los pasos a seguir.' },
  vencido: { icono: Clock, color: 'text-amber-600', titulo: 'Este enlace ya no está vigente', texto: 'Venció o el presupuesto cambió. Comunicate con nosotros y te enviamos uno nuevo.' },
  invalido: { icono: AlertCircle, color: 'text-red-600', titulo: 'Enlace no válido', texto: 'No encontramos este presupuesto. Revisá que hayas abierto el enlace completo del email.' },
  error: { icono: AlertCircle, color: 'text-red-600', titulo: 'No pudimos cargar el presupuesto', texto: 'Hubo un problema de conexión. Probá de nuevo en unos minutos.' },
}

export default function AprobarPresupuesto() {
  const { token } = useParams()
  const [datos, setDatos] = useState(null)
  const [estado, setEstado] = useState('cargando') // cargando | pendiente | aprobado | rechazado | vencido | invalido | error
  const [comentario, setComentario] = useState('')
  const [enviando, setEnviando] = useState(null) // true = aprobando, false = rechazando
  const [errorEnvio, setErrorEnvio] = useState(null)

  useEffect(() => {
    let activo = true
    fetch(`${URL_FUNCION}?token=${encodeURIComponent(token)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!activo) return
        setDatos(d)
        setEstado(d.estado ?? 'error')
      })
      .catch(() => activo && setEstado('error'))
    return () => {
      activo = false
    }
  }, [token])

  async function responder(decision) {
    setEnviando(decision)
    setErrorEnvio(null)
    try {
      const r = await fetch(URL_FUNCION, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, decision, comentario: comentario.trim() || null }),
      })
      const d = await r.json()
      if (d.resultado === 'ok') setEstado(decision ? 'aprobado' : 'rechazado')
      else if (d.resultado === 'usado') setEstado('vencido')
      else if (d.resultado) setEstado(d.resultado === 'invalido' ? 'invalido' : 'vencido')
      else setErrorEnvio(d.error ?? 'No se pudo registrar tu respuesta.')
    } catch {
      setErrorEnvio('Sin conexión. Probá de nuevo.')
    } finally {
      setEnviando(null)
    }
  }

  const final = MENSAJES_FINALES[estado]

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <img src={EMPRESA.logo} alt={EMPRESA.nombre} className="mx-auto mb-5 h-12 w-auto" />

        {estado === 'cargando' && <PageLoading />}

        {final && (
          <div className="text-center">
            <final.icono className={`mx-auto mb-3 h-12 w-12 ${final.color}`} />
            <h1 className="text-lg font-semibold text-slate-800">{final.titulo}</h1>
            <p className="mt-2 text-sm text-slate-500">{final.texto}</p>
            {['vencido', 'invalido', 'error'].includes(estado) && (
              <p className="mt-4 text-sm text-slate-600">
                {EMPRESA.telefono} · {EMPRESA.email}
              </p>
            )}
          </div>
        )}

        {estado === 'pendiente' && datos && (
          <>
            <h1 className="text-center text-lg font-semibold text-slate-800">Presupuesto de reparación</h1>
            <p className="mt-1 text-center text-sm text-slate-500">
              Hola {datos.cliente}, revisá el presupuesto y avisanos si lo aprobás.
            </p>

            <dl className="my-5 space-y-2 rounded-lg bg-slate-50 p-4 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500">Ticket</dt>
                <dd className="font-medium text-slate-800">{datos.codigo}</dd>
              </div>
              {datos.equipo && (
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-500">Equipo</dt>
                  <dd className="text-right font-medium text-slate-800">{datos.equipo}</dd>
                </div>
              )}
              <div className="flex justify-between gap-4 border-t border-slate-200 pt-2">
                <dt className="text-slate-500">Importe</dt>
                <dd className="text-base font-bold text-navy-700">{formatearGs(datos.monto)}</dd>
              </div>
            </dl>

            <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor="comentario">
              Comentario (opcional)
            </label>
            <Textarea
              id="comentario"
              rows={3}
              maxLength={500}
              value={comentario}
              onChange={(e) => setComentario(e.target.value)}
              placeholder="Si querés, contanos el motivo o alguna consulta"
            />

            {errorEnvio && <p className="mt-3 text-sm text-red-600">{errorEnvio}</p>}

            <div className="mt-4 grid grid-cols-2 gap-3">
              <Button variant="outline" onClick={() => responder(false)} loading={enviando === false} disabled={enviando !== null}>
                Rechazar
              </Button>
              <Button variant="accent" onClick={() => responder(true)} loading={enviando === true} disabled={enviando !== null}>
                Aprobar
              </Button>
            </div>
            <p className="mt-4 text-center text-xs text-slate-400">
              Este enlace es personal y vence el {new Date(datos.expira_at).toLocaleDateString('es-PY')}.
            </p>
          </>
        )}
      </div>
    </div>
  )
}
