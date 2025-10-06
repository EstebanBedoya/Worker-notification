import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

export const config = {
  node: {
    env: process.env.NODE_ENV || 'development',
    isDevelopment: process.env.NODE_ENV === 'development',
    isProduction: process.env.NODE_ENV === 'production',
  },
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
  },
  supabase: {
    url: process.env.SUPABASE_URL!,
    anonKey: process.env.SUPABASE_ANON_KEY!,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
  },
  database: {
    url: process.env.DATABASE_URL,
  },
  worker: {
    maxRetries: parseInt(process.env.MAX_JOB_RETRIES || '5', 10),
    jobTimeoutMs: parseInt(process.env.JOB_TIMEOUT_MS || '30000', 10),
  },
  bullBoard: {
    enabled: process.env.BULL_BOARD_ENABLED === 'true',
    port: parseInt(process.env.BULL_BOARD_PORT || '3001', 10),
  },
  logging: {
    level: process.env.LOG_LEVEL || 'info',
  },
} as const;

// Validate required environment variables
const requiredEnvVars = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
];

const missingEnvVars = requiredEnvVars.filter(
  (varName) => !process.env[varName]
);

if (missingEnvVars.length > 0) {
  throw new Error(
    `Missing required environment variables: ${missingEnvVars.join(', ')}`
  );
}

export type Config = typeof config;
