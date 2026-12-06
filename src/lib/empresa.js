// Datos de la empresa que salen impresos en los comprobantes PDF.
// Tomados de la "Plantilla de presupuestos JCG". Para cambiar un dato (o un
// texto de condiciones) se edita SOLO este archivo; no hace falta tocar el
// código que genera los PDF.

export const EMPRESA = {
  nombre: 'JCG InfraTech',
  ruc: '3769383-2',
  direccion: 'Juan de Salazar y Espinoza 318',
  ciudad: 'Lambaré',
  telefono: '0981575856', // Tel. / WhatsApp
  email: 'jguerrero@jcginfotech.net.py',
  responsable: 'Julio Guerrero',
  cargo: 'Gerente',
  logo: '/logo-jcg.png', // archivo en /public
}

// Cuántos días tiene el cliente para retirar el equipo ya reparado. REVISAR.
export const DIAS_RETIRO = 30

// REVISAR: texto provisorio redactado a partir de la plantilla de presupuestos
// (precios en Gs. con IVA, trabajos adicionales aparte). Ajustalo a tu criterio
// antes de entregarlo a clientes.
export const CONDICIONES_INGRESO = [
  'El equipo se recibe en el estado descripto en este comprobante. El diagnóstico y el presupuesto se comunican al cliente para su aprobación antes de iniciar la reparación.',
  'Los precios están expresados en guaraníes (Gs.) e incluyen IVA. Cualquier trabajo adicional no incluido en el presupuesto será presupuestado por separado.',
  `Para retirar el equipo es obligatorio presentar este comprobante y un documento de identidad. Pasados ${DIAS_RETIRO} días de avisada la finalización, JCG InfraTech podrá cobrar costos de almacenamiento.`,
  'JCG InfraTech no se responsabiliza por la información almacenada en el equipo. Se recomienda respaldarla antes de la entrega.',
]

export const CONDICIONES_ENTREGA = (garantiaDias) => [
  garantiaDias > 0
    ? `La garantía cubre únicamente el trabajo realizado y los repuestos instalados, por ${garantiaDias} días corridos desde la fecha de entrega. No cubre daños por golpes, líquidos, sobretensión, mal uso o intervención de terceros.`
    : 'Este trabajo se entrega sin garantía adicional del taller; rigen las condiciones del fabricante de los repuestos, si las hubiera.',
  'El cliente declara recibir el equipo en funcionamiento y conforme con el trabajo realizado, junto con los accesorios indicados en el comprobante de ingreso.',
]
