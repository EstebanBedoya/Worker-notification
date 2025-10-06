import pino from 'pino';
import { config } from './config.js';

// Create logger instance with pretty printing in development
export const logger = pino({
  level: config.logging.level,
  transport: config.node.isDevelopment
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'HH:MM:ss',
          ignore: 'pid,hostname',
        },
      }
    : undefined,
  base: {
    env: config.node.env,
  },
});

// Helper functions for structured logging
export const logJobCreated = (jobId: string, data: any) => {
  logger.info({ jobId, data }, 'Job created');
};

export const logJobCompleted = (jobId: string, result?: any) => {
  logger.info({ jobId, result }, 'Job completed');
};

export const logJobFailed = (jobId: string, error: Error) => {
  logger.error({ jobId, err: error }, 'Job failed');
};

export const logRoomChange = (roomId: string, oldStatus: string, newStatus: string) => {
  logger.info({ roomId, oldStatus, newStatus }, 'Room status changed');
};

export const logNotificationCreated = (notificationId: string, dueAt: Date) => {
  logger.info({ notificationId, dueAt }, 'Notification created');
};

export const logNotificationUpdated = (
  notificationId: string,
  status: string,
  attempts: number
) => {
  logger.info({ notificationId, status, attempts }, 'Notification updated');
};

export const logMetrics = (metrics: Record<string, any>) => {
  logger.info({ metrics }, 'Worker metrics');
};
