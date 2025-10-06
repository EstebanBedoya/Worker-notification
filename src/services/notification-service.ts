import { getServiceClient } from './supabase-client.js';
import { logger, logNotificationCreated } from '../logger.js';
import {
  Notification,
  NotificationStatus,
  ServiceType,
  ServiceTypeNotify,
  HistoryEntry,
  generateIdempotencyKey,
} from '../types.js';
import { mapServiceTypeNotify, mapHistoryEntry, mapNotification } from '../utils/mappers.js';
import { getColombiaTimestamp, toISOString } from '../utils/date-utils.js';

/**
 * Get service type configuration
 */
export const getServiceTypeConfig = async (
  serviceType: ServiceType
): Promise<ServiceTypeNotify | null> => {
  console.log('getServiceTypeConfig', serviceType);
  const supabase = getServiceClient();
  
  const { data, error } = await supabase
    .from('service_notify_types')
    .select('*')
    .eq('code', serviceType)
    .single();
  
  if (error) {
    logger.error({ serviceType, error }, 'Failed to get service type config');
    return null;
  }
  
  // Debug: Log raw data from database
  logger.info({ serviceType, rawData: data }, 'Raw service type config from DB');
  
  const mapped = mapServiceTypeNotify(data) as ServiceTypeNotify;
  logger.info({ serviceType, mapped }, 'Mapped service type config');
  
  return mapped;
};

/**
 * Get active service (HistoryEntry) for a room
 */
export const getActiveService = async (
  roomId: string
): Promise<HistoryEntry | null> => {
  const supabase = getServiceClient();
  
  const { data, error } = await supabase
    .from('history_entries')
    .select('*')
    .eq('room_id', roomId)
    .eq('status', 'EN_CURSO')
    .order('created_at', { ascending: false })
    .limit(1)
    .single();
  
  if (error) {
    if (error.code === 'PGRST116') {
      // No active service found
      return null;
    }
    logger.error({ roomId, error }, 'Failed to get active service');
    return null;
  }
  
  return mapHistoryEntry(data) as HistoryEntry;
};

/**
 * Create a notification with idempotency
 */
export const createNotification = async (
  roomId: string,
  roomServiceId: string,
  serviceTypeCode: ServiceType,
  dueAt: Date
): Promise<Notification | null> => {
  const supabase = getServiceClient();
  
  // Generate idempotency key
  const idempotencyKey = generateIdempotencyKey('CHECKOUT_REMINDER', roomServiceId);
  
  // Check if notification already exists
  const { data: existing } = await supabase
    .from('notifications')
    .select('*')
    .eq('idempotency_key', idempotencyKey)
    .single();
  
  if (existing) {
    logger.info(
      { notificationId: existing.id, idempotencyKey },
      'Notification already exists (idempotent)'
    );
    return existing as Notification;
  }
  
  // Create new notification
  const now = getColombiaTimestamp();
  const notification = {
    id: crypto.randomUUID(), // Generate UUID for the notification
    room_id: roomId,
    room_service_id: roomServiceId,
    service_notify_type_code: serviceTypeCode,
    idempotency_key: idempotencyKey,
    due_at: toISOString(dueAt),
    status: NotificationStatus.PENDING,
    attempts: 0,
    message: `Recordatorio de checkout para servicio ${serviceTypeCode}`,
    payload: {
      roomId,
      serviceId: roomServiceId,
      serviceType: serviceTypeCode,
    },
    created_at: now,
    updated_at: now,
  };
  
  const { data, error } = await supabase
    .from('notifications')
    .insert(notification)
    .select()
    .single();
  
  if (error) {
    logger.error({ error, notification }, 'Failed to create notification');
    return null;
  }
  
  logNotificationCreated(data.id, dueAt);
  
  return mapNotification(data) as Notification;
};

/**
 * Update notification status
 */
export const updateNotificationStatus = async (
  notificationId: string,
  status: NotificationStatus,
  incrementAttempts: boolean = false
): Promise<boolean> => {
  const supabase = getServiceClient();
  
  const updates: any = {
    status,
    updated_at: getColombiaTimestamp(),
  };
  
  if (incrementAttempts) {
    // Use Postgres function to increment atomically
    const { data: current } = await supabase
      .from('notifications')
      .select('attempts')
      .eq('id', notificationId)
      .single();
    
    if (current) {
      updates.attempts = current.attempts + 1;
    }
  }
  
  const { error } = await supabase
    .from('notifications')
    .update(updates)
    .eq('id', notificationId);
  
  if (error) {
    logger.error(
      { notificationId, status, error },
      'Failed to update notification status'
    );
    return false;
  }
  
  logger.info(
    { notificationId, status, attempts: updates.attempts },
    'Notification status updated'
  );
  
  return true;
};

/**
 * Get pending notifications for a room service
 */
export const getPendingNotifications = async (
  roomServiceId: string
): Promise<Notification[]> => {
  const supabase = getServiceClient();
  
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('room_service_id', roomServiceId)
    .in('status', [NotificationStatus.PENDING, NotificationStatus.PROCESSING]);
  
  if (error) {
    logger.error({ roomServiceId, error }, 'Failed to get pending notifications');
    return [];
  }
  
  return (data || []).map(mapNotification) as Notification[];
};

/**
 * Cancel pending notifications for a room service
 */
export const cancelPendingNotifications = async (
  roomServiceId: string
): Promise<number> => {
  const supabase = getServiceClient();
  
  const { data, error } = await supabase
    .from('notifications')
    .update({
      status: NotificationStatus.CANCELLED,
      updated_at: getColombiaTimestamp(),
    })
    .eq('room_service_id', roomServiceId)
    .in('status', [NotificationStatus.PENDING, NotificationStatus.PROCESSING])
    .select();
  
  if (error) {
    logger.error({ roomServiceId, error }, 'Failed to cancel notifications');
    return 0;
  }
  
  const count = data?.length || 0;
  logger.info({ roomServiceId, count }, 'Notifications cancelled');
  
  return count;
};
