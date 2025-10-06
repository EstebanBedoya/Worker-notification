// Database enums
export enum RoomStatus {
  DISPONIBLE = 'DISPONIBLE',
  OCUPADA = 'OCUPADA',
  LIMPIEZA = 'LIMPIEZA',
  MANTENIMIENTO = 'MANTENIMIENTO',
}

export enum ServiceType {
  RATO = 'RATO',
  AMANECIDA = 'AMANECIDA',
  MANTENIMIENTO = 'MANTENIMIENTO',
}

export enum NotificationStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  DONE = 'DONE',
  CANCELLED = 'CANCELLED',
  DEAD_LETTER = 'DEAD_LETTER',
}

export enum HistoryStatus {
  EN_CURSO = 'EN_CURSO',
  FINALIZADA = 'FINALIZADA',
  MANTENIMIENTO = 'MANTENIMIENTO',
  CANCELADA = 'CANCELADA',
}

// Database models
export interface Room {
  id: string;
  roomNumber: string;
  name: string;
  status: RoomStatus;
  roomTypeId: string;
  createdAt: string;
  updatedAt: string;
}

export interface HistoryEntry {
  id: string;
  roomId: string;
  serviceType: ServiceType;
  status: HistoryStatus;
  entryTime: string;
  exitTime: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceTypeNotify {
  id: string;
  code: ServiceType;
  name: string;
  policy: NotificationPolicy;
  createdAt: string;
}

export interface NotificationPolicy {
  reminderSeconds?: number; // Seconds before checkout to send reminder
  checkoutOffsetSeconds?: number; // Seconds from entry to checkout (for RATO)
  notifyAtNoon?: boolean; // For AMANECIDA: notify at 12:00 PM next day
  enabled: boolean;
}

export interface Notification {
  id: string;
  roomId: string;
  roomServiceId: string; // Reference to HistoryEntry.id
  serviceTypeCode: string;
  idempotencyKey: string;
  dueAt: string;
  status: NotificationStatus;
  attempts: number;
  message: string | null;
  payload: Record<string, any> | null;
  createdAt: string;
  updatedAt: string;
}

// Realtime event types
export interface RealtimePayload<T = any> {
  schema: string;
  table: string;
  commit_timestamp: string;
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new: T;
  old: T;
  errors: null;
}

export interface RoomChangePayload {
  id: string;
  status: RoomStatus;
  updatedAt: string;
}

// Job payload types
export interface NotificationJobPayload {
  notificationId: string;
  roomId: string;
  roomServiceId: string;
  serviceTypeCode: ServiceType;
  dueAt: string;
  delayMs: number;
}

// Metrics
export interface WorkerMetrics {
  jobsCompleted: number;
  jobsFailed: number;
  jobsRetried: number;
  jobsOnTime: number; // |now - dueAt| < 5s
  avgLatencyMs: number;
  uptimeSeconds: number;
}

// Idempotency key generator
export const generateIdempotencyKey = (
  type: 'CHECKOUT_REMINDER',
  roomServiceId: string
): string => {
  return `notif:${type}:${roomServiceId}`;
};

import { toColombiaDate, toISOString } from './utils/date-utils.js';

// Calculate delay in seconds based on policy
export const calculateDelay = (
  entryTime: Date,
  policy: NotificationPolicy,
  serviceType?: ServiceType
): number => {
  // Convert entry time to Colombia timezone
  const entryTimeInColombia = toColombiaDate(entryTime);
  
  console.log('calculateDelay - Input:', {
    entryTime: toISOString(entryTime),
    entryTimeInColombia: toISOString(entryTimeInColombia),
    serviceType,
    policy
  });
  
  let delaySeconds = 0;
  
  // If checkoutOffsetSeconds is defined, just return it (minus reminderSeconds if any)
  if (policy.checkoutOffsetSeconds !== undefined) {
    delaySeconds = policy.checkoutOffsetSeconds;
    
    console.log('calculateDelay - Using checkoutOffsetSeconds:', {
      checkoutOffsetSeconds: policy.checkoutOffsetSeconds
    });
  }
  // Special logic for AMANECIDA: calculate seconds until 12:00 PM (noon)
  else if (serviceType === ServiceType.AMANECIDA && policy.notifyAtNoon) {
    // Create a date for the next noon occurrence
    const nextNoon = new Date(entryTimeInColombia);
    const entryHour = entryTimeInColombia.getHours();
    
    if (entryHour >= 12) {
      // After noon - notify at noon next day
      nextNoon.setDate(nextNoon.getDate() + 1);
    }
    // Set time to 12:00 PM
    nextNoon.setHours(12, 0, 0, 0);
    
    // Calculate seconds between entry time and next noon
    delaySeconds = Math.round((nextNoon.getTime() - entryTimeInColombia.getTime()) / 1000);
    
    console.log('calculateDelay - AMANECIDA logic:', {
      entryHour,
      nextNoon: toISOString(nextNoon),
      delaySeconds
    });
  }
  
  // Apply reminder offset (subtract seconds to notify before the due time)
  if (policy.reminderSeconds) {
    console.log('calculateDelay - Subtracting reminder:', {
      reminderSeconds: policy.reminderSeconds,
      beforeReminder: delaySeconds
    });
    
    delaySeconds -= policy.reminderSeconds;
    
    console.log('calculateDelay - After reminder:', {
      afterReminder: delaySeconds
    });
  }
  
  // Ensure delay is not negative
  delaySeconds = Math.max(0, delaySeconds);
  
  console.log('calculateDelay - Final result:', {
    entryTime: toISOString(entryTime),
    delaySeconds,
    delayMinutes: Math.round(delaySeconds / 60),
    delayHours: Math.round(delaySeconds / 3600)
  });
  
  return delaySeconds;
};

// Check if job is on time (within 5 seconds)
export const isJobOnTime = (scheduledAt: Date, executedAt: Date): boolean => {
  const diffMs = Math.abs(executedAt.getTime() - scheduledAt.getTime());
  return diffMs < 5000; // 5 seconds threshold
};
