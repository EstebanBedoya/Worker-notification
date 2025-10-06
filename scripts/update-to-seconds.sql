-- Script to update existing service_notify_types to use seconds instead of hours/minutes
-- Run this to migrate existing data

-- Update RATO: 3 hours (10800 seconds) checkout, 15 minutes (900 seconds) reminder
UPDATE service_notify_types 
SET policy = '{
  "enabled": true,
  "checkoutOffsetSeconds": 10800,
  "reminderSeconds": 900
}'::jsonb
WHERE code = 'RATO';

-- Update AMANECIDA: notify at noon (12:00 PM), 30 minutes (1800 seconds) reminder
UPDATE service_notify_types 
SET policy = '{
  "enabled": true,
  "notifyAtNoon": true,
  "reminderSeconds": 1800
}'::jsonb
WHERE code = 'AMANECIDA';

-- For testing: RATO with 1 minute (60 seconds)
-- UPDATE service_notify_types 
-- SET policy = '{
--   "enabled": true,
--   "checkoutOffsetSeconds": 60,
--   "reminderSeconds": 0
-- }'::jsonb
-- WHERE code = 'RATO';

-- For testing: AMANECIDA with immediate notification (for testing purposes)
-- UPDATE service_notify_types 
-- SET policy = '{
--   "enabled": true,
--   "notifyAtNoon": true,
--   "reminderSeconds": 0
-- }'::jsonb
-- WHERE code = 'AMANECIDA';

-- Verify changes
SELECT code, name, policy FROM service_notify_types ORDER BY code;
