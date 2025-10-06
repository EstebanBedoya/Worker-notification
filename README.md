# 🚀 Motel Worker - BullMQ + Redis + Supabase Realtime

Worker de orquestación de notificaciones para el sistema de motel. Escucha cambios en tiempo real de la tabla `Room` vía Supabase Realtime y programa jobs de notificación con BullMQ.

## 📋 Características

- ✅ **BullMQ + Redis**: Cola de trabajos confiable con persistencia
- ✅ **Supabase Realtime**: Escucha cambios de estado de habitaciones en tiempo real
- ✅ **Idempotencia**: Previene duplicación de notificaciones
- ✅ **Reintentos automáticos**: Backoff exponencial con hasta 5 reintentos
- ✅ **Cancelación**: Cancela jobs pendientes cuando la habitación pasa a limpieza
- ✅ **Observabilidad**: Logs estructurados y métricas con Pino
- ✅ **Bull Board**: UI web para monitorear colas (opcional)
- ✅ **Docker**: Configuración lista para producción
- ✅ **Graceful Shutdown**: Manejo adecuado de señales SIGTERM/SIGINT

## 🏗️ Arquitectura

```
┌─────────────────┐
│   Supabase DB   │
│   (Postgres)    │
└────────┬────────┘
         │
         │ Realtime
         │
    ┌────▼─────┐
    │  Worker  │◄───► Redis
    │ (BullMQ) │
    └────┬─────┘
         │
         │ Updates
         │
    ┌────▼─────────┐
    │ Notification │
    │    Table     │
    └──────────────┘
         │
         │ Realtime
         │
    ┌────▼─────┐
    │ Frontend │
    └──────────┘
```

### Flujo de Eventos

1. **Room.status → OCUPADA**
   - Worker detecta el cambio vía Realtime
   - Lee `serviceType` y `entryTime` del `HistoryEntry` activo
   - Calcula `dueAt` basado en política del `ServiceType`
   - Crea `Notification` (idempotente)
   - Encola job en BullMQ con delay

2. **Job se procesa al cumplir dueAt**
   - Worker actualiza `Notification.status = 'DONE'`
   - Frontend recibe UPDATE vía Supabase Realtime

3. **Room.status → LIMPIEZA (antes del dueAt)**
   - Worker cancela jobs pendientes
   - Marca `Notification.status = 'CANCELLED'`

## 🚀 Inicio Rápido

### Prerrequisitos

- Node.js 20+
- pnpm
- Docker & Docker Compose (opcional)
- Acceso a Supabase (URL + claves)

### Instalación Local

   ```bash
# Instalar dependencias
pnpm install

# Copiar variables de entorno
   cp .env.example .env

# Editar .env con tus credenciales
nano .env

# Iniciar Redis localmente (si no usas Docker)
redis-server

# Modo desarrollo (con hot reload)
pnpm dev
```

### Con Docker Compose

```bash
# Construir e iniciar servicios
docker-compose up -d

# Ver logs
docker-compose logs -f worker

# Detener servicios
docker-compose down
```

## 🔧 Configuración

### Variables de Entorno

```bash
# Node
NODE_ENV=development

# Redis
REDIS_URL=redis://localhost:6379

# Supabase
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_ANON_KEY=eyJxxx...
SUPABASE_SERVICE_ROLE_KEY=eyJxxx...

# Worker
MAX_JOB_RETRIES=5
JOB_TIMEOUT_MS=30000

# Bull Board (opcional)
BULL_BOARD_ENABLED=true
BULL_BOARD_PORT=3001

# Logging
LOG_LEVEL=info
```

### Políticas de Notificación

Configuradas en la tabla `service_notify_types`:

```sql
INSERT INTO service_notify_types (code, name, policy) VALUES
('RATO', 'Rato', '{"enabled": true, "checkoutOffsetHours": 3, "reminderMinutes": 15}'),
('AMANECIDA', 'Amanecida', '{"enabled": true, "checkoutOffsetHours": 12, "reminderMinutes": 30}');
```

**Policy schema:**
- `enabled` (boolean): Habilitar notificaciones
- `checkoutOffsetHours` (number): Horas desde entrada hasta checkout
- `reminderMinutes` (number): Minutos antes del checkout para enviar recordatorio

## 📊 Monitoreo

### Bull Board UI

Accede a `http://localhost:3001/admin/queues` para:
- Ver jobs en cola (waiting, active, completed, failed, delayed)
- Inspeccionar detalles de cada job
- Reintentar jobs fallidos manualmente
- Limpiar jobs antiguos

### Métricas

El worker registra métricas cada 60 segundos:

```json
{
  "worker": {
    "jobsCompleted": 150,
    "jobsFailed": 2,
    "jobsRetried": 5,
    "jobsOnTime": 148,
    "onTimeRatio": 98.67,
    "avgLatencyMs": 127,
    "uptimeSeconds": 3600
  },
  "queue": {
    "waiting": 5,
    "active": 2,
    "completed": 150,
    "failed": 2,
    "delayed": 10,
    "total": 169
  }
}
```

**Métricas clave:**
- `onTimeRatio`: % de jobs ejecutados con |now - dueAt| < 5s
- `avgLatencyMs`: Latencia promedio entre `dueAt` y ejecución real
- `jobsRetried`: Total de reintentos por fallos temporales

### Health Check

```bash
# Docker
docker-compose exec worker wget -qO- http://localhost:3000/health

# Local
curl http://localhost:3000/health
```

## 🧪 Pruebas Locales

### Simular cambio de Room a OCUPADA

```sql
-- 1. Crear HistoryEntry (servicio activo)
INSERT INTO history_entries (
  room_id, service_type, status, entry_time,
  base_price, total_amount, created_by_id
) VALUES (
  '<room_id>', 'RATO', 'EN_CURSO', NOW(),
  50000, 50000, '<user_id>'
);

-- 2. Actualizar Room a OCUPADA
UPDATE rooms
SET status = 'OCUPADA'
WHERE id = '<room_id>';

-- El worker debe:
-- ✅ Detectar el cambio
-- ✅ Crear Notification
-- ✅ Encolar job con delay
```

### Simular cambio a LIMPIEZA (cancelación)

```sql
-- Actualizar Room a LIMPIEZA antes del dueAt
UPDATE rooms
SET status = 'LIMPIEZA'
WHERE id = '<room_id>';

-- El worker debe:
-- ✅ Cancelar jobs pendientes
-- ✅ Marcar Notification.status = 'CANCELLED'
```

### Verificar Notification

```sql
SELECT * FROM notifications
WHERE room_id = '<room_id>'
ORDER BY created_at DESC;
```

## 📝 Logs

Logs estructurados con Pino:

```bash
# Ver logs en Docker
docker-compose logs -f worker

# Filtrar por nivel
docker-compose logs -f worker | grep ERROR

# Logs pretty en desarrollo
pnpm dev
```

Ejemplo de log:

```json
{
  "level": 30,
  "time": 1696520400000,
  "msg": "Notification job enqueued successfully",
  "roomId": "abc123",
  "notificationId": "def456",
  "dueAt": "2025-10-05T14:30:00.000Z"
}
```

## 🔐 Seguridad

- ✅ Usa `SUPABASE_SERVICE_ROLE_KEY` solo en el worker (server-side)
- ✅ Nunca expongas claves en el frontend
- ✅ Redis debe estar en red privada (no exponer puerto 6379)
- ✅ Bull Board debe tener autenticación en producción

## 🚨 Troubleshooting

### Worker no detecta cambios

1. Verificar conexión Supabase Realtime:
   ```bash
   docker-compose logs worker | grep "Subscribed to room changes"
   ```

2. Verificar Realtime en Supabase Dashboard:
   - Settings → API → Realtime → Enabled ✅
   - Database → Replication → `rooms` table publicada

### Jobs no se procesan

1. Verificar Redis:
   ```bash
   docker-compose exec redis redis-cli ping
   # Debe responder: PONG
   ```

2. Verificar worker activo:
   ```bash
   docker-compose ps
   # worker debe estar "Up"
   ```

3. Ver logs de errores:
   ```bash
   docker-compose logs worker | grep ERROR
   ```

### Latencia alta

- Verificar recursos del contenedor (CPU/RAM)
- Ajustar `concurrency` en worker (actualmente 5)
- Revisar latencia de red con Supabase
- Optimizar queries de base de datos

## 📚 Dependencias

- **bullmq**: Cola de trabajos confiable
- **ioredis**: Cliente Redis de alto rendimiento
- **@supabase/supabase-js**: Cliente Supabase (Realtime + DB)
- **pino**: Logger estructurado y rápido
- **@bull-board/api**: UI de monitoreo de colas

## 🤝 Contribuir

1. Fork el proyecto
2. Crea una rama: `git checkout -b feature/nueva-funcionalidad`
3. Commit: `git commit -am 'feat: nueva funcionalidad'`
4. Push: `git push origin feature/nueva-funcionalidad`
5. Abre un Pull Request

## 📄 Licencia

MIT

---

**Mantenido por**: Equipo Motel  
**Última actualización**: Octubre 2025