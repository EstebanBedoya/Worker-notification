-- Script to seed service_notify_types table
-- Run this in your Supabase SQL Editor or via psql

-- Insert service type configurations
INSERT INTO service_notify_types (id, code, name, policy) VALUES
  (
    'service-rato-001',
    'RATO',
    'Servicio de Rato',
    '{
      "enabled": true,
      "checkoutOffsetSeconds": 10800,
      "reminderSeconds": 900
    }'::jsonb
  ),
  (
    'service-amanecida-001',
    'AMANECIDA',
    'Servicio de Amanecida',
    '{
      "enabled": true,
      "notifyAtNoon": true,
      "reminderSeconds": 1800
    }'::jsonb
  ),
  (
    'service-mantenimiento-001',
    'MANTENIMIENTO',
    'Mantenimiento',
    '{
      "enabled": false,
      "checkoutOffsetHours": 0,
      "reminderMinutes": 0
    }'::jsonb
  )
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  policy = EXCLUDED.policy;

-- Verify insertion
SELECT * FROM service_notify_types ORDER BY code;
