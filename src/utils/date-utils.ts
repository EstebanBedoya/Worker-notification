import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';

// Configure dayjs
dayjs.extend(customParseFormat);
dayjs.extend(timezone);
dayjs.extend(utc);

// Colombia timezone
const COLOMBIA_TZ = 'America/Bogota';

/**
 * Get current time in Colombia timezone as Date object
 */
export const getColombiaDate = (): Date => {
  return dayjs().tz(COLOMBIA_TZ).toDate();
};

/**
 * Convert any timestamp to Colombia timezone as Date object
 */
export const toColombiaDate = (timestamp: string | Date): Date => {
  return dayjs(timestamp).tz(COLOMBIA_TZ).toDate();
};

/**
 * Get Colombia timestamp as ISO string
 */
export const getColombiaTimestamp = (): string => {
  return dayjs().tz(COLOMBIA_TZ).toISOString();
};

/**
 * Parse a date string to Colombia timezone
 */
export const parseColombiaDate = (dateString: string): Date => {
  return dayjs.tz(dateString, COLOMBIA_TZ).toDate();
};

/**
 * Add seconds to a date in Colombia timezone
 */
export const addSeconds = (date: Date, seconds: number): Date => {
  return dayjs(date).tz(COLOMBIA_TZ).add(seconds, 'second').toDate();
};

/**
 * Subtract seconds from a date in Colombia timezone
 */
export const subtractSeconds = (date: Date, seconds: number): Date => {
  return dayjs(date).tz(COLOMBIA_TZ).subtract(seconds, 'second').toDate();
};

/**
 * Format date to ISO string in Colombia timezone
 */
export const toISOString = (date: Date): string => {
  return dayjs(date).tz(COLOMBIA_TZ).toISOString();
};
