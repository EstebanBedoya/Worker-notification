# ⚡ Quick Start - Motel Worker

Guía rápida para iniciar el worker en menos de 5 minutos.

## 🚀 Inicio Rápido con Docker

```bash
# 1. Configurar variables de entorno
cp env.example .env
nano .env  # Editar con tus credenciales de Supabase

# 2. Iniciar servicios
docker-compose up -d

# 3. Ver logs
docker-compose logs -f worker

# 4. Verificar estado
docker-compose ps
```

## ✅ Verificación Rápida

### 1. Worker está corriendo

```bash
docker-compose logs worker | grep "Notification worker started successfully"
```

Deberías ver:
```
✅ Notification worker started successfully
🔊 Listening for room status changes...
⚙️  Processing notification jobs...
```

### 2. Redis conectado

```bash
docker-compose exec redis redis-cli ping
# Respuesta: PONG
```

### 3. Realtime suscrito

```bash
docker-compose logs worker | grep "Subscribed to room changes"
```

Deberías ver:
```
✅ Subscribed to room changes via Supabase Realtime
```

## 🧪 Prueba Rápida

### SQL para probar

```sql
-- 1. Insertar política de notificación (solo una vez)
INSERT INTO service_notify_types (code, name, policy) VALUES
('RATO', 'Rato', '{"enabled": true, "checkoutOffsetHours": 0, "reminderMinutes": -1}'::jsonb)
ON CONFLICT (code) DO UPDATE SET policy = EXCLUDED.policy;

-- 2. Crear servicio activo
INSERT INTO history_entries (
  room_id, service_type, status, entry_time,
  base_price, total_amount, created_by_id
)
SELECT 
  r.id,
  'RATO'::service_type,
  'EN_CURSO'::history_status,
  NOW(),
  50000,
  50000,
  u.id
FROM rooms r
CROSS JOIN users u
WHERE r.status = 'DISPONIBLE'
LIMIT 1;

-- 3. Cambiar room a OCUPADA
UPDATE rooms
SET status = 'OCUPADA'
WHERE id = (
  SELECT room_id FROM history_entries
  WHERE status = 'EN_CURSO'
  ORDER BY created_at DESC
  LIMIT 1
);

-- 4. Ver notificación creada
SELECT * FROM notifications
ORDER BY created_at DESC
LIMIT 1;
```

### Resultado Esperado

```bash
docker-compose logs worker --tail 20
```

Deberías ver:
```
[INFO] Room status changed
[INFO] Handling room OCUPADA status
[INFO] Notification created
[INFO] Notification job enqueued successfully
[INFO] Processing notification job
[INFO] Notification status updated: status=DONE
[INFO] Job completed
```

## 📊 Monitoreo

### Bull Board (UI de colas)

1. Abre navegador: `http://localhost:3001/admin/queues`
2. Verás:
   - Jobs en cola
   - Jobs completados
   - Jobs fallidos
   - Estadísticas en tiempo real

### Métricas del Worker

```bash
# Ver métricas cada 60 segundos
docker-compose logs worker | grep "Worker metrics"
```

## 🛑 Detener Worker

```bash
# Detener servicios
docker-compose down

# Detener y eliminar volúmenes (limpia Redis)
docker-compose down -v
```

## 🔧 Comandos Útiles

```bash
# Ver todos los logs
docker-compose logs

# Reiniciar worker
docker-compose restart worker

# Ver estado de servicios
docker-compose ps

# Ejecutar comando en worker
docker-compose exec worker sh

# Ver jobs en Redis
docker-compose exec redis redis-cli keys "bull:notifications:*"
```

## ⚠️ Troubleshooting Rápido

| Problema | Solución |
|----------|----------|
| Worker no inicia | Verificar `.env` con credenciales correctas |
| No detecta cambios | Habilitar Realtime en Supabase Dashboard |
| Redis error | `docker-compose restart redis` |
| Jobs no se procesan | Ver logs: `docker-compose logs worker \| grep ERROR` |

## 📚 Documentación Completa

- [README.md](./README.md) - Documentación completa
- [SETUP.md](./SETUP.md) - Guía detallada de setup
- [scripts/seed-service-types.sql](./scripts/seed-service-types.sql) - SQL para políticas

---

**¿Problemas?** Revisa los logs: `docker-compose logs -f worker`
