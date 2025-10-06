import { Queue, Worker, QueueEvents, Job } from 'bullmq';
import IORedis from 'ioredis';
import { config } from './config.js';
import { logger } from './logger.js';
import { NotificationJobPayload } from './types.js';
import { getColombiaDate, toColombiaDate } from './utils/date-utils.js';

// Redis connection
const connection = new IORedis(config.redis.url, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

// Queue name
export const NOTIFICATION_QUEUE = 'notifications';

// Create queue instance
export const notificationQueue = new Queue<NotificationJobPayload>(
  NOTIFICATION_QUEUE,
  {
    connection,
    defaultJobOptions: {
      attempts: config.worker.maxRetries,
      backoff: {
        type: 'exponential',
        delay: 2000, // Start with 2 seconds
      },
      removeOnComplete: {
        age: 3600, // Keep completed jobs for 1 hour
        count: 100, // Keep last 100 completed jobs
      },
      removeOnFail: {
        age: 86400, // Keep failed jobs for 24 hours
      },
    },
  }
);

// Queue events for monitoring
export const queueEvents = new QueueEvents(NOTIFICATION_QUEUE, {
  connection,
});

// Listen to queue events
queueEvents.on('completed', ({ jobId }) => {
  logger.info({ jobId }, 'Job completed event');
});

queueEvents.on('failed', ({ jobId, failedReason }) => {
  logger.error({ jobId, failedReason }, 'Job failed event');
});

queueEvents.on('progress', ({ jobId, data }) => {
  logger.debug({ jobId, progress: data }, 'Job progress');
});

/**
 * Enqueue a notification job
 */
export const enqueueNotification = async (
  payload: NotificationJobPayload
): Promise<Job<NotificationJobPayload>> => {
  const { notificationId, dueAt, delayMs } = payload;
  
  // Calculate delay until due time using Colombia timezone
  const now = getColombiaDate();
  const dueAtDate = toColombiaDate(dueAt);
  // const delayMs = Math.max(0, dueAtDate.getTime() - now.getTime());
  
  logger.info(
    {
      notificationId,
      now: now.toISOString(),
      dueAt: dueAtDate.toISOString(),
      delayMs: delayMs * 1000,
      delaySeconds: delayMs,
      // delaySeconds: Math.round(delayMs / 1000),
      willExecuteAt: new Date(now.getTime() + delayMs).toISOString(),
    },
    'Enqueueing notification job'
  );
  
  // Use notificationId as job ID to prevent duplicates
  const job = await notificationQueue.add(
    'process-notification',
    payload,
    {
      jobId: notificationId,
      delay: delayMs * 1000,
      attempts: config.worker.maxRetries,
    }
  );
  
  return job;
};

/**
 * Remove a job from the queue (for cancellations)
 */
export const removeJob = async (jobId: string): Promise<boolean> => {
  try {
    const job = await notificationQueue.getJob(jobId);
    
    if (job) {
      await job.remove();
      logger.info({ jobId }, 'Job removed from queue');
      return true;
    }
    
    logger.warn({ jobId }, 'Job not found in queue');
    return false;
  } catch (error) {
    logger.error({ jobId, error }, 'Failed to remove job');
    return false;
  }
};

/**
 * Get queue metrics
 */
export const getQueueMetrics = async () => {
  const [waiting, active, completed, failed, delayed] = await Promise.all([
    notificationQueue.getWaitingCount(),
    notificationQueue.getActiveCount(),
    notificationQueue.getCompletedCount(),
    notificationQueue.getFailedCount(),
    notificationQueue.getDelayedCount(),
  ]);
  
  return {
    waiting,
    active,
    completed,
    failed,
    delayed,
    total: waiting + active + completed + failed + delayed,
  };
};

/**
 * Clean up queue and close connections
 */
export const closeQueue = async (): Promise<void> => {
  await queueEvents.close();
  await notificationQueue.close();
  await connection.quit();
  logger.info('Queue connections closed');
};

// Health check
connection.on('connect', () => {
  logger.info({ redisUrl: config.redis.url }, 'Redis connected');
});

connection.on('error', (error) => {
  logger.error({ error }, 'Redis connection error');
});

connection.on('close', () => {
  logger.warn('Redis connection closed');
});
