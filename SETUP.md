# 🛠️ Setup Guide - Motel Worker

Guía detallada de configuración e instalación del worker de notificaciones.

## 📋 Prerrequisitos

### 1. Base de Datos

Asegúrate de que tu base de datos tenga las tablas necesarias:

- ✅ `rooms` - con columna `status` (DISPONIBLE, OCUPADA, LIMPIEZA, MANTENIMIENTO)
- ✅ `history_entries` - con servicios activos (EN_CURSO)
- ✅ `service_notify_types` - con políticas de notificación
- ✅ `notifications` - para almacenar notificaciones

### 2. Habilitar Realtime en Supabase

1. Ve a **Settings → API → Realtime**
2. Asegúrate de que Realtime esté **Enabled** ✅
3. Ve a **Database → Replication**
4. Publica la tabla `rooms`:
   ```sql
   -- Habilitar replicación para la tabla rooms
   ALTER TABLE rooms REPLICA IDENTITY FULL;
   ```

### 3. Insertar Políticas de Servicio

Ejecuta el script SQL para crear las configuraciones:

```bash
psql $DATABASE_URL -f scripts/seed-service-types.sql
```

O manualmente en Supabase SQL Editor:

```sql
INSERT INTO service_notify_types (code, name, policy) VALUES
  ('RATO', 'Servicio de Rato', '{"enabled": true, "checkoutOffsetHours": 3, "reminderMinutes": 15}'::jsonb),
  ('AMANECIDA', 'Servicio de Amanecida', '{"enabled": true, "checkoutOffsetHours": 12, "reminderMinutes": 30}'::jsonb)
ON CONFLICT (code) DO UPDATE SET policy = EXCLUDED.policy;
```

## 🚀 Instalación

### Opción 1: Local (Desarrollo)

#### 1. Instalar Dependencias

```bash
cd motel-worker
pnpm install
```

#### 2. Configurar Variables de Entorno

```bash
cp env.example .env
```

Edita `.env` con tus credenciales:

```bash
NODE_ENV=development
REDIS_URL=redis://localhost:6379

# Obtén estas claves de Supabase → Settings → API
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_ANON_KEY=eyJxxx...
SUPABASE_SERVICE_ROLE_KEY=eyJxxx...

MAX_JOB_RETRIES=5
JOB_TIMEOUT_MS=30000

BULL_BOARD_ENABLED=true
BULL_BOARD_PORT=3001

LOG_LEVEL=info
```

#### 3. Iniciar Redis

**Con Docker:**
```bash
docker run -d -p 6379:6379 --name redis redis:7-alpine
```

**O instalar localmente:**
```bash
# macOS
brew install redis
redis-server

# Ubuntu/Debian
sudo apt-get install redis-server
sudo systemctl start redis
```

#### 4. Iniciar Worker

```bash
# Modo desarrollo con hot-reload
pnpm dev
```

#### 5. (Opcional) Iniciar Bull Board

En otra terminal:
```bash
pnpm board
```

Accede a: `http://localhost:3001/admin/queues`

### Opción 2: Docker Compose (Producción)

#### 1. Configurar Variables de Entorno

```bash
cp env.example .env
# Editar .env con credenciales de producción
```

#### 2. Construir e Iniciar

```bash
# Construir imágenes
docker-compose build

# Iniciar servicios en background
docker-compose up -d

# Ver logs
docker-compose logs -f worker
```

#### 3. Verificar Estado

```bash
# Ver servicios en ejecución
docker-compose ps

# Verificar logs de Redis
docker-compose logs redis

# Verificar worker
docker-compose exec worker wget -qO- http://localhost:3000/health
```

## 🧪 Pruebas

### Test 1: Crear Servicio y Notificación

```sql
-- 1. Obtener un room_id y user_id
SELECT id FROM rooms WHERE status = 'DISPONIBLE' LIMIT 1;
SELECT id FROM users LIMIT 1;

-- 2. Crear servicio activo
INSERT INTO history_entries (
  room_id,
  service_type,
  status,
  entry_time,
  base_price,
  total_amount,
  created_by_id
) VALUES (
  '<room_id>',
  'RATO',
  'EN_CURSO',
  NOW(),
  50000,
  50000,
  '<user_id>'
);

-- 3. Actualizar room a OCUPADA
UPDATE rooms
SET status = 'OCUPADA', updated_at = NOW()
WHERE id = '<room_id>';
```

**Resultado esperado en logs del worker:**
```
[INFO] Room status changed: roomId=xxx, oldStatus=DISPONIBLE, newStatus=OCUPADA
[INFO] Handling room OCUPADA status
[INFO] Notification created: notificationId=xxx, dueAt=2025-10-05T14:30:00.000Z
[INFO] Notification job enqueued successfully
```

**Verificar en DB:**
```sql
SELECT * FROM notifications
WHERE room_id = '<room_id>'
ORDER BY created_at DESC;
```

### Test 2: Cancelación por Limpieza

```sql
-- Actualizar room a LIMPIEZA antes del dueAt
UPDATE rooms
SET status = 'LIMPIEZA', updated_at = NOW()
WHERE id = '<room_id>';
```

**Resultado esperado:**
```
[INFO] Room status changed: roomId=xxx, oldStatus=OCUPADA, newStatus=LIMPIEZA
[INFO] Handling room LIMPIEZA status
[INFO] Notifications cancelled: roomId=xxx, count=1
[INFO] Job removed from queue: jobId=xxx
```

**Verificar en DB:**
```sql
SELECT * FROM notifications
WHERE room_id = '<room_id>' AND status = 'CANCELLED';
```

### Test 3: Ejecución del Job

Espera hasta que `dueAt` se cumpla o ajusta la política para un tiempo corto:

```sql
-- Configurar reminder para 1 minuto (para pruebas)
UPDATE service_notify_types
SET policy = '{"enabled": true, "checkoutOffsetHours": 0, "reminderMinutes": -1}'::jsonb
WHERE code = 'RATO';
```

**Resultado esperado después de 1 minuto:**
```
[INFO] Processing notification job: jobId=xxx
[INFO] Notification status updated: status=DONE
[INFO] Job completed: onTime=true, latencyMs=127
```

## 📊 Monitoreo

### Logs

```bash
# Ver logs en tiempo real
docker-compose logs -f worker

# Filtrar por nivel
docker-compose logs worker | grep ERROR
docker-compose logs worker | grep "Job completed"

# Ver métricas
docker-compose logs worker | grep "Worker metrics"
```

### Bull Board

Accede a `http://localhost:3001/admin/queues` para:
- Inspeccionar jobs en cola
- Ver historial de completados/fallidos
- Reintentar jobs manualmente
- Limpiar jobs antiguos

### Métricas clave

El worker registra métricas cada 60 segundos:

```json
{
  "worker": {
    "jobsCompleted": 150,
    "jobsFailed": 2,
    "onTimeRatio": 98.67,  // % de jobs ejecutados a tiempo
    "avgLatencyMs": 127     // Latencia promedio
  },
  "queue": {
    "waiting": 5,
    "active": 2,
    "delayed": 10
  }
}
```

## 🔒 Seguridad

### En Producción

1. **Variables de Entorno**: Nunca commitees `.env` al repositorio
2. **Service Role Key**: Solo úsala en el worker (server-side)
3. **Redis**: Configurar contraseña y red privada
4. **Bull Board**: Agregar autenticación básica

```typescript
// src/bull-board.ts
app.use('/admin/queues', (req, res, next) => {
  const auth = { login: 'admin', password: process.env.ADMIN_PASSWORD };
  const b64auth = (req.headers.authorization || '').split(' ')[1] || '';
  const [login, password] = Buffer.from(b64auth, 'base64').toString().split(':');

  if (login === auth.login && password === auth.password) {
    return next();
  }

  res.set('WWW-Authenticate', 'Basic realm="401"');
  res.status(401).send('Authentication required.');
});
```

## 🐛 Troubleshooting

### Worker no inicia

```bash
# Verificar Redis
docker-compose exec redis redis-cli ping
# Respuesta esperada: PONG

# Ver logs de error
docker-compose logs worker | grep ERROR
```

### No detecta cambios de Room

1. Verificar Realtime habilitado en Supabase
2. Verificar tabla `rooms` publicada (Replication)
3. Ver logs de suscripción:
   ```bash
   docker-compose logs worker | grep "Subscribed to room changes"
   ```

### Jobs no se procesan

1. Verificar que Redis esté corriendo
2. Ver jobs en Bull Board
3. Verificar logs del worker
4. Revisar `MAX_JOB_RETRIES` en `.env`

### Latencia alta

- Revisar recursos del servidor (CPU/RAM)
- Ajustar `concurrency` en `src/index.ts`
- Verificar latencia de red con Supabase
- Optimizar queries de base de datos

## 📚 Siguientes Pasos

1. ✅ Configurar monitoreo con Sentry/DataDog
2. ✅ Agregar tests unitarios (Jest)
3. ✅ Configurar CI/CD (GitHub Actions)
4. ✅ Implementar envío real de notificaciones (Email/SMS)
5. ✅ Escalar worker con múltiples instancias

---

**¿Necesitas ayuda?** Revisa el [README.md](./README.md) o abre un issue en el repositorio.
