import express, { type Express } from 'express';
import { apiRouter } from './routes.ts';

export function createApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', apiRouter);

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(500).json({
      error: err.message || 'Internal server error',
    });
  });

  return app;
}
