import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import swaggerUi from 'swagger-ui-express';

import { env } from './config/env';
import swaggerSpec from './config/swagger';
import routes from './routes';
import authRoutes from './modules/auth/auth.routes';
import { apiLimiter } from './common/middlewares/rateLimiters';
import notFound from './common/middlewares/notFound';
import errorHandler from './common/middlewares/errorHandler';
import logger from './common/utils/logger';

const app = express();

// Render sits behind a reverse proxy. Trust one proxy hop so
// express-rate-limit can correctly read the client's forwarded IP.
app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginOpenerPolicy: {
      policy: 'same-origin-allow-popups',
    },
  })
);

// CLIENT_URL may hold several comma-separated origins. Trailing slashes are
// ignored (a trailing "/" in CLIENT_URL is a classic cause of CORS failures),
// and this project's Vercel deployments are always allowed.
const allowedOrigins = env.clientUrl
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);
app.use(
  cors({
    origin: (origin, cb) => {
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        /^https:\/\/farmverse[a-z0-9-]*\.vercel\.app$/.test(origin)
      ) {
        return cb(null, true);
      }
      return cb(null, false);
    },
    credentials: true,
  })
);
app.use(compression());
app.use(morgan(env.nodeEnv === 'development' ? 'dev' : 'combined', { stream: { write: (msg: string) => logger.info(msg.trim()) } }));

// The `verify` hook stashes the raw request bytes on req.rawBody as JSON
// parsing happens — needed because the Razorpay webhook signature is computed
// over the exact raw payload, not a re-serialized copy of the parsed object.
app.use(
  express.json({
    limit: '2mb',
    verify: (req, res, buf) => {
      (req as express.Request).rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true }));

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

app.use(env.apiPrefix, apiLimiter, routes);

// Older/cached frontend bundles (the app is a PWA) and mis-set
// VITE_API_BASE_URL values call `/auth/...` without the API prefix, which
// produced "Route not found: POST /auth/google". Serve those too.
app.use('/auth', apiLimiter, authRoutes);

app.get('/', (req, res) => {
  res.json({ success: true, message: 'Agri Marketplace API', docs: '/api-docs' });
});

app.use(notFound);
app.use(errorHandler);

export default app;
