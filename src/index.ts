import { Worker } from 'bullmq';
import { config } from './config.js';
import { logger, logMetrics } from './logger.js';
import { getPublicClient, closeClients } from './services/supabase-client.js';
import {
  notificationQueue,
  queueEvents,
  closeQueue,
  getQueueMetrics,
  NOTIFICATION_QUEUE,
} from './queue.js';
import { handleRoomChange } from './handlers/room-change-handler.js';
import { processNotification, getWorkerMetrics } from './handlers/notification-processor.js';
import { RealtimePayload, RoomChangePayload } from './types.js';
import IORedis from 'ioredis';

class NotificationWorker {
  private worker: Worker | null = null;
  private isRunning = false;
  private realtimeChannel: any = null;
  private metricsInterval: NodeJS.Timeout | null = null;

  async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('Worker is already running');
      return;
    }

    this.isRunning = true;
    logger.info(
      {
        env: config.node.env,
        redisUrl: config.redis.url,
        supabaseUrl: config.supabase.url,
      },
      'Starting notification worker...'
    );

    try {
      // Initialize BullMQ worker
      await this.initializeWorker();

      // Subscribe to Supabase Realtime
      await this.subscribeToRoomChanges();

      // Start metrics logging
      this.startMetricsLogging();

      logger.info('✅ Notification worker started successfully');
      logger.info('🔊 Listening for room status changes...');
      logger.info('⚙️  Processing notification jobs...');
    } catch (error) {
      logger.error({ error }, 'Failed to start notification worker');
      this.isRunning = false;
      throw error;
    }
  }

  private async initializeWorker(): Promise<void> {
    // Create Redis connection for worker
    const connection = new IORedis(config.redis.url, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });

    // Create BullMQ worker
    this.worker = new Worker(
      NOTIFICATION_QUEUE,
      async (job) => {
        await processNotification(job);
      },
      {
        connection,
        concurrency: 5, // Process up to 5 jobs concurrently
        limiter: {
          max: 10, // Max 10 jobs
          duration: 1000, // per second
        },
      }
    );

    // Worker event handlers
    this.worker.on('completed', (job) => {
      logger.info({ jobId: job.id }, '✅ Job completed');
    });

    this.worker.on('failed', (job, error) => {
      logger.error(
        { jobId: job?.id, error: error.message },
        '❌ Job failed'
      );
    });

    this.worker.on('error', (error) => {
      logger.error({ error }, 'Worker error');
    });

    this.worker.on('stalled', (jobId) => {
      logger.warn({ jobId }, '⚠️  Job stalled');
    });

    logger.info('BullMQ worker initialized');
  }

  private async subscribeToRoomChanges(): Promise<void> {
    const supabase = getPublicClient();

    // Subscribe to rooms table changes
    this.realtimeChannel = supabase
      .channel('room-changes')
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'rooms',
        },
        async (payload: any) => {
          logger.debug({ payload }, 'Received room change event');
          // Transform Supabase payload to our RealtimePayload type
          const transformedPayload: RealtimePayload<RoomChangePayload> = {
            schema: payload.schema,
            table: payload.table,
            commit_timestamp: payload.commit_timestamp,
            eventType: payload.eventType,
            new: payload.new,
            old: payload.old,
            errors: payload.errors,
          };
          await handleRoomChange(transformedPayload);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          logger.info('✅ Subscribed to room changes via Supabase Realtime');
        } else if (status === 'CHANNEL_ERROR') {
          logger.error('❌ Failed to subscribe to room changes');
        } else {
          logger.debug({ status }, 'Realtime subscription status');
        }
      });
  }

  private startMetricsLogging(): void {
    // Log metrics every 60 seconds
    this.metricsInterval = setInterval(async () => {
      try {
        const workerMetrics = getWorkerMetrics();
        const queueMetrics = await getQueueMetrics();

        logMetrics({
          worker: workerMetrics,
          queue: queueMetrics,
          timestamp: new Date().toISOString(),
        });
      } catch (error) {
        logger.error({ error }, 'Failed to log metrics');
      }
    }, 60000); // 60 seconds
  }

  async stop(): Promise<void> {
    if (!this.isRunning) {
      return;
    }

    logger.info('Shutting down notification worker...');
    this.isRunning = false;

    try {
      // Stop metrics logging
      if (this.metricsInterval) {
        clearInterval(this.metricsInterval);
        this.metricsInterval = null;
      }

      // Unsubscribe from Realtime
      if (this.realtimeChannel) {
        await this.realtimeChannel.unsubscribe();
        this.realtimeChannel = null;
      }

      // Close Supabase clients
      await closeClients();

      // Close worker (wait for active jobs to complete)
      if (this.worker) {
        await this.worker.close();
        this.worker = null;
      }

      // Close queue connections
      await closeQueue();

      logger.info('✅ Notification worker stopped gracefully');
    } catch (error) {
      logger.error({ error }, 'Error during shutdown');
    }

    process.exit(0);
  }

  async healthCheck(): Promise<boolean> {
    try {
      // Check if worker is running
      if (!this.isRunning || !this.worker) {
        return false;
      }

      // Check if Realtime is connected
      if (!this.realtimeChannel) {
        return false;
      }

      // Check Redis connection
      const metrics = await getQueueMetrics();
      if (metrics === null) {
        return false;
      }

      return true;
    } catch (error) {
      logger.error({ error }, 'Health check failed');
      return false;
    }
  }
}

// Create and start the worker
const worker = new NotificationWorker();

// Start the worker
worker
  .start()
  .then(() => {
    logger.info('Worker initialization complete');
  })
  .catch((error) => {
    logger.error({ error }, 'Failed to start worker');
    process.exit(1);
  });

// Graceful shutdown handlers
process.on('SIGTERM', () => {
  logger.info('Received SIGTERM signal');
  worker.stop();
});

process.on('SIGINT', () => {
  logger.info('Received SIGINT signal');
  worker.stop();
});

process.on('uncaughtException', (error) => {
  logger.error({ error }, 'Uncaught exception');
  worker.stop();
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error({ reason, promise }, 'Unhandled rejection');
  worker.stop();
});

// Health check endpoint (for container orchestration)
setInterval(async () => {
  const healthy = await worker.healthCheck();
  if (!healthy) {
    logger.error('Health check failed');
  }
}, 30000); // Check every 30 seconds

export { worker };