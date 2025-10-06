/**
 * Utility functions to map snake_case database fields to camelCase TypeScript interfaces
 */

/**
 * Convert snake_case object to camelCase
 */
export const toCamelCase = (obj: any): any => {
  if (obj === null || obj === undefined) {
    return obj;
  }
  
  if (Array.isArray(obj)) {
    return obj.map(toCamelCase);
  }
  
  if (typeof obj === 'object') {
    const result: any = {};
    for (const key in obj) {
      if (obj.hasOwnProperty(key)) {
        const camelKey = snakeToCamel(key);
        result[camelKey] = toCamelCase(obj[key]);
      }
    }
    return result;
  }
  
  return obj;
};

/**
 * Convert snake_case string to camelCase
 */
export const snakeToCamel = (str: string): string => {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
};

/**
 * Map ServiceTypeNotify from database to TypeScript interface
 */
export const mapServiceTypeNotify = (data: any) => {
  return {
    id: data.id,
    code: data.code,
    name: data.name,
    policy: data.policy,
    createdAt: data.created_at,
  };
};

/**
 * Map HistoryEntry from database to TypeScript interface
 */
export const mapHistoryEntry = (data: any) => {
  return {
    id: data.id,
    roomId: data.room_id,
    serviceType: data.service_type,
    status: data.status,
    entryTime: data.entry_time,
    exitTime: data.exit_time,
    createdById: data.created_by_id,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
};

/**
 * Map Notification from database to TypeScript interface
 */
export const mapNotification = (data: any) => {
  return {
    id: data.id,
    roomId: data.room_id,
    roomServiceId: data.room_service_id,
    serviceTypeCode: data.service_notify_type_code,
    idempotencyKey: data.idempotency_key,
    dueAt: data.due_at,
    status: data.status,
    attempts: data.attempts,
    message: data.message,
    payload: data.payload,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
};

/**
 * Map RoomChangePayload from Supabase Realtime to TypeScript interface
 */
export const mapRoomChangePayload = (data: any) => {
  return {
    id: data.id,
    status: data.status,
    updatedAt: data.updated_at || new Date().toISOString(),
  };
};
