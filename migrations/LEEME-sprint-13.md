# Sprint 13 — Alertas y portal ampliado

## Parte 1 (este PR): reabrir tickets + alertas automáticas
Ejecutar en el SQL Editor, en este orden:
1. `00000000000040_reabrir_ticket_cerrado.sql`
2. `00000000000041_alertas_automaticas.sql`
Después mergear el PR (Netlify publica el panel "Requiere atención" del Dashboard).

### Reglas acordadas
- **Estancado:** tickets de soporte 7 días sin movimiento; reparaciones 3 días.
  "Movimiento" = cualquier cambio del ticket o un evento/nota nuevo en el historial.
- **Reparación atrasada:** la fecha estimada de entrega ya pasó y el equipo no está
  "listo para retirar" ni entregado.
- **Garantía por vencer:** vence en los próximos 7 días (avisa también al cliente si
  tiene email y notificaciones por email activas).
- **Email al técnico:** uno por caso, a los técnicos asignados (o a los admins si no
  hay ninguno). No se repite hasta que el caso cambie (nueva fecha de entrega o nuevo movimiento).
- **Resumen semanal:** lunes 08:00 (Asunción) a cada admin; el Dashboard muestra lo mismo en vivo.
- Horarios en `pg_cron` (UTC): alertas `10 11 * * *`, resumen `20 11 * * 1`.

### Píldora: security_invoker
La vista `v_alertas_actuales` usa `security_invoker = true`: se ejecuta con los permisos de
quien la consulta, así que cada técnico ve en su Dashboard solo los casos de tickets a los que
ya tiene acceso (las reglas RLS siguen valiendo). El envío diario sí ve todo porque corre con
permisos de servidor.

### Operación
- Probar sin esperar al cron: `select public.generar_alertas();` y `select public.enviar_resumen_semanal();`
  (desde el SQL Editor; mandan emails reales si hay casos nuevos).
- Ver los jobs: `select jobname, schedule from cron.job;`
- Desactivar uno: `select cron.unschedule('jcg-alertas-diarias');`
