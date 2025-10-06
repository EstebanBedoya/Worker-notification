import express, { Express } from 'express';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter.js';
import { ExpressAdapter } from '@bull-board/express';
import { notificationQueue } from './queue.js';
import { config } from './config.js';
import { logger } from './logger.js';

const app: Express = express();

// Setup Bull Board
const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath('/admin/queues');

createBullBoard({
  queues: [new BullMQAdapter(notificationQueue)],
  serverAdapter: serverAdapter,
});

app.use('/admin/queues', serverAdapter.getRouter());

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

const port = config.bullBoard.port;

app.listen(port, () => {
  logger.info(
    { port, url: `http://localhost:${port}/admin/queues` },
    '🎯 Bull Board started'
  );
});

export { app };
