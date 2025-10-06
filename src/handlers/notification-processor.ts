import { Job } from 'bullmq';
import { logger, logJobCompleted, logJobFailed } from '../logger.js';
import {
  NotificationJobPayload,
  NotificationStatus,
  isJobOnTime,
} from '../types.js';
import { updateNotificationStatus } from '../services/notification-service.js';

// Metrics tracking
let metricsData = {
  jobsCompleted: 0,
  jobsFailed: 0,
  jobsRetried: 0,
  jobsOnTime: 0,
  totalLatencyMs: 0,
  startTime: Date.now(),
};

/**
 * Process notification job
 * Updates notification status to DONE
 */
export const processNotification = async (
  job: Job<NotificationJobPayload>
): Promise<void> => {
  const { notificationId, dueAt, roomId, serviceTypeCode } = job.data;
  
  logger.info(
    {
      jobId: job.id,
      notificationId,
      roomId,
      serviceTypeCode,
      dueAt,
      attempt: job.attemptsMade + 1,
    },
    'Processing notification job'
  );
  
  try {
    // Update progress
    await job.updateProgress(50);
    
    // Update notification status to PROCESSING first
    await updateNotificationStatus(
      notificationId,
      NotificationStatus.PROCESSING,
      true
    );
    
    // Simulate processing time (in real scenario, might send email, SMS, etc.)
    await new Promise((resolve) => setTimeout(resolve, 100));
    
    // Update notification status to DONE
    const success = await updateNotificationStatus(
      notificationId,
      NotificationStatus.DONE
    );
    
    if (!success) {
      throw new Error('Failed to update notification status to DONE');
    }
    
    // Update progress to complete
    await job.updateProgress(100);
    
    // Calculate latency and check if on time
    const now = new Date();
    const scheduledAt = new Date(dueAt);
    const onTime = isJobOnTime(scheduledAt, now);
    const latencyMs = Math.abs(now.getTime() - scheduledAt.getTime());
    
    // Update metrics
    metricsData.jobsCompleted++;
    metricsData.totalLatencyMs += latencyMs;
    if (onTime) {
      metricsData.jobsOnTime++;
    }
    
    logJobCompleted(job.id!, {
      notificationId,
      latencyMs,
      onTime,
      scheduledAt: dueAt,
      executedAt: now.toISOString(),
    });
    
    logger.info(
      {
        jobId: job.id,
        notificationId,
        latencyMs,
        onTime,
      },
      'Notification processed successfully'
    );
  } catch (error) {
    // Update metrics
    metricsData.jobsFailed++;
    if (job.attemptsMade > 0) {
      metricsData.jobsRetried++;
    }
    
    logJobFailed(job.id!, error as Error);
    
    // If max attempts reached, mark as DEAD_LETTER
    if (job.attemptsMade >= job.opts.attempts! - 1) {
      logger.error(
        { jobId: job.id, notificationId, attempts: job.attemptsMade + 1 },
        'Max attempts reached, marking as DEAD_LETTER'
      );
      
      await updateNotificationStatus(
        notificationId,
        NotificationStatus.DEAD_LETTER
      );
    }
    
    throw error; // Re-throw to let BullMQ handle retry
  }
};

/**
 * Get current worker metrics
 */
export const getWorkerMetrics = () => {
  const uptimeSeconds = Math.floor((Date.now() - metricsData.startTime) / 1000);
  const avgLatencyMs =
    metricsData.jobsCompleted > 0
      ? Math.floor(metricsData.totalLatencyMs / metricsData.jobsCompleted)
      : 0;
  
  const onTimeRatio =
    metricsData.jobsCompleted > 0
      ? (metricsData.jobsOnTime / metricsData.jobsCompleted) * 100
      : 0;
  
  return {
    ...metricsData,
    uptimeSeconds,
    avgLatencyMs,
    onTimeRatio: parseFloat(onTimeRatio.toFixed(2)),
  };
};

/**
 * Reset metrics (for testing)
 */
export const resetMetrics = () => {
  metricsData = {
    jobsCompleted: 0,
    jobsFailed: 0,
    jobsRetried: 0,
    jobsOnTime: 0,
    totalLatencyMs: 0,
    startTime: Date.now(),
  };
};
