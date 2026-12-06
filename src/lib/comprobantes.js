// Generación de PDFs del taller: comprobante de ingreso, comprobante de
// entrega y etiqueta con QR. Todo se arma en el navegador con jsPDF (no hay
// servidor de por medio). Los datos de la empresa y los textos legales están
// en src/lib/empresa.js.

import { EMPRESA, CONDICIONES_INGRESO, CONDICIONES_ENTREGA } from './empresa'
import { TIPO_EQUIPO_LABEL } from './estados'

const NAVY = [30, 58, 84]
const GRIS = [100, 108, 116]
const FONDO = [239, 244, 239]
const MARGEN = 15

// ---------- utilidades ----------

export function formatearGs(n) {
  if (n === null || n === undefined || n === '') return '—'
  return `Gs. ${Number(n).toLocaleString('es-PY')}`
}

export function formatearFecha(valor) {
  if (!valor) return '—'
  // "2026-12-05" (columna date) se interpreta como fecha local, no UTC.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? new Date(`${valor}T12:00:00`) : new Date(valor)
  return d.toLocaleDateString('es-PY', { timeZone: 'America/Asuncion' })
}

function sumarDias(valor, dias) {
  const d = new Date(valor)
  d.setDate(d.getDate() + Number(dias || 0))
  return d
}

async function cargarImagen(url) {
  const respuesta = await fetch(url)
  const blob = await respuesta.blob()
  return new Promise((resolve, reject) => {
    const lector = new FileReader()
    lector.onload = () => resolve(lector.result)
    lector.onerror = reject
    lector.readAsDataURL(blob)
  })
}

async function crearQR(texto) {
  const QR = await import('qrcode')
  const toDataURL = QR.toDataURL ?? QR.default.toDataURL
  return toDataURL(texto, { margin: 0, width: 360, errorCorrectionLevel: 'M' })
}

async function nuevoDocumento(opciones) {
  const { jsPDF } = await import('jspdf')
  const { autoTable } = await import('jspdf-autotable')
  return { doc: new jsPDF(opciones), autoTable }
}

function nombreArchivo(prefijo, ticket) {
  return `${prefijo}-${ticket.codigo}.pdf`
}

// ---------- piezas comunes del A4 ----------

function encabezado(doc, logo, titulo, ticket, fechaTexto) {
  const ancho = doc.internal.pageSize.getWidth()
  doc.addImage(logo, 'PNG', MARGEN, 12, 36, 16.9) // proporción del logo 241x113

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.setTextColor(...NAVY)
  doc.text(EMPRESA.nombre.toUpperCase(), MARGEN + 40, 17)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(...GRIS)
  doc.text(`RUC ${EMPRESA.ruc}`, MARGEN + 40, 22)
  doc.text(`${EMPRESA.direccion} · ${EMPRESA.ciudad}`, MARGEN + 40, 26.5)
  doc.text(`Tel./WhatsApp: ${EMPRESA.telefono} · ${EMPRESA.email}`, MARGEN + 40, 31)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.setTextColor(...NAVY)
  doc.text(titulo, ancho - MARGEN, 17, { align: 'right' })
  doc.setFontSize(11)
  doc.text(`N° ${ticket.codigo}`, ancho - MARGEN, 23.5, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...GRIS)
  doc.text(fechaTexto, ancho - MARGEN, 29, { align: 'right' })

  doc.setDrawColor(...NAVY)
  doc.setLineWidth(0.6)
  doc.line(MARGEN, 36, ancho - MARGEN, 36)
  return 42
}

function bloque(doc, autoTable, y, titulo, filas) {
  autoTable(doc, {
    startY: y,
    margin: { left: MARGEN, right: MARGEN },
    head: [[{ content: titulo, colSpan: 2 }]],
    body: filas,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 2, lineColor: [208, 216, 208], lineWidth: 0.2, textColor: [40, 48, 56] },
    headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' },
    columnStyles: { 0: { fillColor: FONDO, fontStyle: 'bold', cellWidth: 44 } },
  })
  return doc.lastAutoTable.finalY + 5
}

function condiciones(doc, y, textos) {
  const ancho = doc.internal.pageSize.getWidth() - MARGEN * 2
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...NAVY)
  doc.text('Condiciones', MARGEN, y)
  y += 4.5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...GRIS)
  textos.forEach((t) => {
    const lineas = doc.splitTextToSize(`• ${t}`, ancho)
    doc.text(lineas, MARGEN, y)
    y += lineas.length * 3.6 + 1.2
  })
  return y + 2
}

function firmas(doc, y, izquierda, derecha) {
  const ancho = doc.internal.pageSize.getWidth()
  y = Math.max(y, 230) // las firmas siempre quedan en el último tercio de la hoja
  doc.setDrawColor(120)
  doc.setLineWidth(0.3)
  doc.line(MARGEN, y, MARGEN + 70, y)
  doc.line(ancho - MARGEN - 70, y, ancho - MARGEN, y)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(60)
  doc.text(izquierda, MARGEN + 35, y + 4.5, { align: 'center' })
  doc.text(derecha, ancho - MARGEN - 35, y + 4.5, { align: 'center' })
}

function pie(doc, texto) {
  const ancho = doc.internal.pageSize.getWidth()
  const alto = doc.internal.pageSize.getHeight()
  doc.setFontSize(7.5)
  doc.setTextColor(...GRIS)
  doc.text(texto, ancho / 2, alto - 10, { align: 'center' })
}

function filasCliente(cliente) {
  return [
    ['Cliente', cliente?.nombre || '—'],
    ['RUC / CI', cliente?.ruc || '—'],
    ['Contacto', [cliente?.telefono, cliente?.email].filter(Boolean).join(' · ') || '—'],
  ]
}

function filasEquipo(equipo) {
  const descripcion = [TIPO_EQUIPO_LABEL[equipo.tipo_equipo], equipo.marca, equipo.modelo].filter(Boolean).join(' ')
  return [
    ['Equipo', descripcion || '—'],
    ['N° de serie', equipo.numero_serie || '—'],
    ['Accesorios entregados', equipo.accesorios_entregados || 'Ninguno'],
    ['Estado al recibir', equipo.estado_al_recibir || '—'],
  ]
}

// ---------- API pública ----------

export async function generarComprobanteIngreso({ ticket, cliente, equipo }) {
  const { doc, autoTable } = await nuevoDocumento({ unit: 'mm', format: 'a4' })
  const logo = await cargarImagen(EMPRESA.logo)

  let y = encabezado(doc, logo, 'COMPROBANTE DE INGRESO', ticket, `Fecha de ingreso: ${formatearFecha(ticket.created_at)}`)
  y = bloque(doc, autoTable, y, 'Datos del cliente', filasCliente(cliente))
  y = bloque(doc, autoTable, y, 'Equipo recibido', filasEquipo(equipo))
  y = bloque(doc, autoTable, y, 'Motivo del ingreso', [
    ['Problema reportado', ticket.titulo || '—'],
    ['Detalle', ticket.descripcion || '—'],
  ])
  y = bloque(doc, autoTable, y, 'Presupuesto y plazos', [
    ['Presupuesto estimado', equipo.presupuesto_estimado ? formatearGs(equipo.presupuesto_estimado) : 'A confirmar tras el diagnóstico'],
    ['Entrega estimada', formatearFecha(equipo.fecha_estimada_entrega)],
    ['Garantía del trabajo', equipo.garantia_dias > 0 ? `${equipo.garantia_dias} días desde la entrega` : 'Sin garantía adicional'],
  ])
  y = condiciones(doc, y, CONDICIONES_INGRESO)
  firmas(doc, y + 6, 'Firma y aclaración del cliente', `Recibido por ${EMPRESA.nombre}`)
  pie(doc, `${EMPRESA.nombre} · RUC ${EMPRESA.ruc} · Este comprobante no reemplaza la factura legal.`)

  doc.save(nombreArchivo('Ingreso', ticket))
}

export async function generarComprobanteEntrega({ ticket, cliente, equipo }) {
  const { doc, autoTable } = await nuevoDocumento({ unit: 'mm', format: 'a4' })
  const logo = await cargarImagen(EMPRESA.logo)

  const fechaEntrega = equipo.fecha_entrega_real || ticket.closed_at || new Date().toISOString()
  let y = encabezado(doc, logo, 'COMPROBANTE DE ENTREGA', ticket, `Fecha de entrega: ${formatearFecha(fechaEntrega)}`)
  y = bloque(doc, autoTable, y, 'Datos del cliente', filasCliente(cliente))
  y = bloque(doc, autoTable, y, 'Equipo entregado', filasEquipo(equipo))
  y = bloque(doc, autoTable, y, 'Trabajo realizado', [
    ['Ingreso', formatearFecha(ticket.created_at)],
    ['Problema reportado', ticket.titulo || '—'],
    ['Importe del trabajo', formatearGs(equipo.presupuesto_estimado)],
    [
      'Garantía',
      equipo.garantia_dias > 0
        ? `${equipo.garantia_dias} días · vence el ${formatearFecha(sumarDias(fechaEntrega, equipo.garantia_dias))}`
        : 'Sin garantía adicional',
    ],
  ])
  y = condiciones(doc, y, CONDICIONES_ENTREGA(equipo.garantia_dias))
  firmas(doc, y + 6, 'Conforme del cliente (firma y aclaración)', `Entregado por ${EMPRESA.nombre}`)
  pie(doc, `${EMPRESA.nombre} · RUC ${EMPRESA.ruc} · Este comprobante no reemplaza la factura legal.`)

  doc.save(nombreArchivo('Entrega', ticket))
}

// Etiqueta adhesiva 70 x 40 mm para pegar en el equipo. El QR abre el ticket
// en el panel interno: exige iniciar sesión, así que quien lo escanee sin
// cuenta no ve ningún dato.
export async function generarEtiquetaQR({ ticket, cliente, equipo, baseUrl }) {
  const { doc } = await nuevoDocumento({ unit: 'mm', format: [70, 40], orientation: 'landscape' })
  const qr = await crearQR(`${baseUrl}/tickets/${ticket.id}`)

  doc.setDrawColor(...NAVY)
  doc.setLineWidth(0.4)
  doc.roundedRect(1.5, 1.5, 67, 37, 2, 2)
  doc.addImage(qr, 'PNG', 4, 4.5, 31, 31)

  const x = 38.5
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.setTextColor(...NAVY)
  doc.text(ticket.codigo, x, 11)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(40)
  const equipoTxt = [TIPO_EQUIPO_LABEL[equipo.tipo_equipo], equipo.marca, equipo.modelo].filter(Boolean).join(' ')
  doc.text(doc.splitTextToSize(equipoTxt || 'Equipo', 29).slice(0, 2), x, 16)
  doc.text(doc.splitTextToSize(cliente?.nombre || '', 29).slice(0, 2), x, 24)
  doc.setFontSize(6.5)
  doc.setTextColor(...GRIS)
  doc.text(`Ingreso ${formatearFecha(ticket.created_at)}`, x, 32)
  doc.text(EMPRESA.nombre, x, 35.5)

  doc.save(nombreArchivo('Etiqueta', ticket))
}
