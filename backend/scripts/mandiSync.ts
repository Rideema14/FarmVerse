/**
 * One-off Mandi price sync — run it from an INDIAN IP (your laptop), because
 * data.gov.in refuses connections from most overseas cloud hosts (Render etc.).
 *
 *   cd backend
 *   # .env must have DATABASE_URL (pointing at the PRODUCTION db),
 *   # DATA_GOV_IN_API_KEY and DATA_GOV_IN_RESOURCE_ID
 *   npm run mandi:sync
 */
import 'dotenv/config';
import { syncRecentMandiData } from '../src/jobs/mandiDailyCron';
import prisma from '../src/config/prisma';

syncRecentMandiData()
  .then(() => console.log('Done.'))
  .catch((err) => {
    console.error('Sync failed:', err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
