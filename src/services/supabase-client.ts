import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { config } from '../config.js';
import { logger } from '../logger.js';

let serviceClient: SupabaseClient | null = null;
let publicClient: SupabaseClient | null = null;

/**
 * Get Supabase client with service role key (admin privileges)
 * Use for writing to database and admin operations
 */
export const getServiceClient = (): SupabaseClient => {
  if (!serviceClient) {
    serviceClient = createClient(
      config.supabase.url,
      config.supabase.serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );
    logger.info('Supabase service client initialized');
  }
  return serviceClient;
};

/**
 * Get Supabase client with anon key
 * Use for Realtime subscriptions
 */
export const getPublicClient = (): SupabaseClient => {
  if (!publicClient) {
    publicClient = createClient(
      config.supabase.url,
      config.supabase.anonKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
        realtime: {
          params: {
            eventsPerSecond: 10,
          },
        },
      }
    );
    logger.info('Supabase public client initialized');
  }
  return publicClient;
};

/**
 * Close all Supabase connections
 */
export const closeClients = async (): Promise<void> => {
  if (publicClient) {
    await publicClient.removeAllChannels();
    publicClient = null;
  }
  
  serviceClient = null;
  
  logger.info('Supabase clients closed');
};
