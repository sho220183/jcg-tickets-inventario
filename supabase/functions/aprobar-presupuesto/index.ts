// Edge Function: aprobar-presupuesto  (PÚBLICA — se despliega con --no-verify-jwt)
//
// La usa la página /aprobar/:token para que el cliente apruebe o rechace un
// presupuesto SIN tener cuenta. Es deliberadamente delgada: valida el formato
// del token, calcula su hash SHA-256 y llama a dos funciones SQL que solo
// service_role puede ejecutar. Toda la lógica (vencimiento, un solo uso,
// ticket cerrado, cambio de monto) vive en la base, dentro de una transacción.
//
//   GET  ?token=...                          -> datos del presupuesto y su estado
//   POST { token, decision, comentario? }    -> registra la decisión del cliente
//
// Variables: SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (las inyecta Supabase).
// Despliegue:  npx supabase functions deploy aprobar-presupuesto --no-verify-jwt

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const supabase = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
)

// Solo el panel oficial (y el entorno local de desarrollo) pueden llamarla desde un navegador.
const ORIGENES_PERMITIDOS = ['https://jcg-tickets-inventario.netlify.app', 'http://localhost:5173']

// El token son dos UUID sin guiones = 64 caracteres hexadecimales.
const FORMATO_TOKEN = /^[a-f0-9]{64}$/

function cors(req: Request) {
  const origen = req.headers.get('Origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ORIGENES_PERMITIDOS.includes(origen) ? origen : ORIGENES_PERMITIDOS[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  }
}

function json(req: Request, cuerpo: unknown, status = 200) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { ...cors(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

// Mismo cálculo que hace SQL: encode(sha256(convert_to(token,'utf8')),'hex')
async function hashear(token: string) {
  const bytes = new TextEncoder().encode(token)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) })

  try {
    if (req.method === 'GET') {
      const token = new URL(req.url).searchParams.get('token') ?? ''
      if (!FORMATO_TOKEN.test(token)) return json(req, { estado: 'invalido' })

      const { data, error } = await supabase.rpc('obtener_presupuesto_enlace', { p_hash: await hashear(token) })
      if (error) {
        console.error('obtener_presupuesto_enlace:', error.message)
        return json(req, { error: 'No se pudo consultar el presupuesto.' }, 500)
      }
      return json(req, data)
    }

    if (req.method === 'POST') {
      const cuerpo = await req.json().catch(() => null)
      const token = typeof cuerpo?.token === 'string' ? cuerpo.token : ''
      if (!FORMATO_TOKEN.test(token) || typeof cuerpo?.decision !== 'boolean') {
        return json(req, { resultado: 'invalido' })
      }
      const comentario = typeof cuerpo.comentario === 'string' ? cuerpo.comentario.slice(0, 500) : null

      const { data, error } = await supabase.rpc('registrar_decision_presupuesto', {
        p_hash: await hashear(token),
        p_decision: cuerpo.decision,
        p_comentario: comentario,
      })
      if (error) {
        console.error('registrar_decision_presupuesto:', error.message)
        return json(req, { error: 'No se pudo registrar tu respuesta. Intentá de nuevo.' }, 500)
      }
      return json(req, data)
    }

    return json(req, { error: 'Método no permitido' }, 405)
  } catch (err) {
    console.error('aprobar-presupuesto:', err)
    return json(req, { error: 'Error inesperado.' }, 500)
  }
})
