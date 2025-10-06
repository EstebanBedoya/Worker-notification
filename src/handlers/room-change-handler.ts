import { RealtimePayload, RoomStatus, RoomChangePayload } from '../types.js';
import { logger, logRoomChange } from '../logger.js';
import {
  getActiveService,
  getServiceTypeConfig,
  createNotification,
  cancelPendingNotifications,
  getPendingNotifications,
} from '../services/notification-service.js';
import { enqueueNotification, removeJob } from '../queue.js';
import { calculateDelay } from '../types.js';
import { mapRoomChangePayload } from '../utils/mappers.js';
import { toColombiaDate, toISOString, addSeconds } from '../utils/date-utils.js';

/**
 * Handle room status change to OCUPADA
 * Creates notification and enqueues job
 */
const handleRoomOcupada = async (payload: RoomChangePayload): Promise<void> => {
  const { id: roomId } = payload;
  
  logger.info({ roomId }, 'Handling room OCUPADA status');
  
  // Get active service for this room
  const activeService = await getActiveService(roomId);

  console.log('activeService', activeService);
  
  if (!activeService) {
    logger.warn({ roomId }, 'No active service found for OCUPADA room');
    return;
  }
  
  // Get service type configuration
  const serviceTypeConfig = await getServiceTypeConfig(activeService.serviceType);
  
  if (!serviceTypeConfig) {
    logger.warn(
      { roomId, serviceType: activeService.serviceType },
      'Service type config not found'
    );
    return;
  }
  
  // Debug: Log the policy configuration
  logger.info(
    { 
      roomId, 
      serviceType: activeService.serviceType,
      policy: serviceTypeConfig.policy 
    },
    'Service type config loaded'
  );
  
  // Check if notifications are enabled for this service type
  if (!serviceTypeConfig.policy.enabled) {
    logger.info(
      { roomId, serviceType: activeService.serviceType },
      'Notifications disabled for this service type'
    );
    return;
  }
  
  // Calculate delay in seconds
  const entryTime = toColombiaDate(activeService.entryTime);
  const delaySeconds = calculateDelay(entryTime, serviceTypeConfig.policy, activeService.serviceType);
  
  // Calculate dueAt by adding delay to entry time
  const dueAt = addSeconds(entryTime, delaySeconds);
  
  // Debug: Log calculation details
  logger.info(
    {
      roomId,
      entryTime: toISOString(entryTime),
      delaySeconds,
      dueAt: toISOString(dueAt),
      policy: serviceTypeConfig.policy,
      serviceType: activeService.serviceType
    },
    'Delay and due time calculated'
  );
  
  // Create notification (idempotent)
  const notification = await createNotification(
    roomId,
    activeService.id,
    activeService.serviceType,
    dueAt
  );
  
  if (!notification) {
    logger.error({ roomId, serviceId: activeService.id }, 'Failed to create notification');
    return;
  }
  
  // Enqueue job
  try {
    await enqueueNotification({
      notificationId: notification.id,
      roomId,
      roomServiceId: activeService.id,
      serviceTypeCode: activeService.serviceType,
      delayMs: delaySeconds, // Convert seconds to milliseconds
      dueAt: toISOString(dueAt),
    });
    
    logger.info(
      {
        roomId,
        notificationId: notification.id,
        dueAt: toISOString(dueAt),
      },
      'Notification job enqueued successfully'
    );
  } catch (error) {
    logger.error(
      { roomId, notificationId: notification.id, error },
      'Failed to enqueue notification job'
    );
  }
};

/**
 * Handle room status change to LIMPIEZA
 * Cancels pending notifications and removes jobs
 */
const handleRoomLimpieza = async (payload: RoomChangePayload): Promise<void> => {
  const { id: roomId } = payload;
  
  logger.info({ roomId }, 'Handling room LIMPIEZA status');
  
  // Get active service (might still be EN_CURSO)
  const activeService = await getActiveService(roomId);
  
  if (!activeService) {
    logger.debug({ roomId }, 'No active service for LIMPIEZA room');
    return;
  }
  
  // Get pending notifications for this service
  const pendingNotifications = await getPendingNotifications(activeService.id);
  
  if (pendingNotifications.length === 0) {
    logger.debug({ roomId }, 'No pending notifications to cancel');
    return;
  }
  
  // Cancel notifications in database
  const cancelledCount = await cancelPendingNotifications(activeService.id);
  
  // Remove jobs from queue
  let removedCount = 0;
  for (const notification of pendingNotifications) {
    const removed = await removeJob(notification.id);
    if (removed) {
      removedCount++;
    }
  }
  
  logger.info(
    {
      roomId,
      serviceId: activeService.id,
      cancelledCount,
      removedCount,
    },
    'Notifications cancelled due to LIMPIEZA status'
  );
};

/**
 * Main handler for room status changes
 */
export const handleRoomChange = async (
  payload: RealtimePayload<RoomChangePayload>
): Promise<void> => {
  try {
    const { eventType, new: newRecord, old: oldRecord } = payload;
    
    // Only handle UPDATE events
    if (eventType !== 'UPDATE') {
      return;
    }
    
    const oldStatus = oldRecord?.status;
    const newStatus = newRecord?.status;
    
    // Skip if status didn't change
    if (oldStatus === newStatus) {
      return;
    }
    
    logRoomChange(newRecord.id, oldStatus, newStatus);
    
    // Handle based on new status
    switch (newStatus) {
      case RoomStatus.OCUPADA:
        await handleRoomOcupada(newRecord);
        break;
        
      case RoomStatus.LIMPIEZA:
        await handleRoomLimpieza(newRecord);
        break;
        
      default:
        // No action needed for other statuses
        break;
    }
  } catch (error) {
    logger.error({ error, payload }, 'Error handling room change');
  }
};
