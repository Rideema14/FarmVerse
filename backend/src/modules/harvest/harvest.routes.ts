import { Router } from 'express';
import { z } from 'zod';
import * as harvestController from './harvest.controller';
import validate from '../../common/middlewares/validate';
import { authenticate } from '../../common/middlewares/authenticate';
import authorize from '../../common/middlewares/authorize';
import { uploadImage } from '../../common/middlewares/upload';
import {
  harvestCreateSchema,
  harvestUpdateSchema,
  harvestAdjustSchema,
  harvestQuerySchema,
  harvestMineQuerySchema,
} from './harvest.validation';

const router = Router();

const idParamSchema = z.object({ id: z.string().uuid() });
const slugParamSchema = z.object({ slug: z.string().trim().min(1) });
const imageParamSchema = z.object({ id: z.string().uuid(), imageId: z.string().uuid() });

/**
 * @openapi
 * /harvest:
 *   get:
 *     tags: [Harvest Market]
 *     summary: Search/filter/paginate harvested-crop listings
 */
router.get('/', validate({ query: harvestQuerySchema }), harvestController.list);

// Seller-only routes. '/mine' MUST be registered before '/:slug' below,
// otherwise "mine" would be treated as a crop slug.
router.get(
  '/mine',
  authenticate,
  authorize('SELLER', 'ADMIN'),
  validate({ query: harvestMineQuerySchema }),
  harvestController.listMine
);

router.get(
  '/mine/:id',
  authenticate,
  authorize('SELLER', 'ADMIN'),
  validate({ params: idParamSchema }),
  harvestController.getMineById
);

router.get('/:slug', validate({ params: slugParamSchema }), harvestController.getOne);

router.post('/', authenticate, authorize('SELLER', 'ADMIN'), validate({ body: harvestCreateSchema }), harvestController.create);

router.patch(
  '/:id',
  authenticate,
  authorize('SELLER', 'ADMIN'),
  validate({ params: idParamSchema, body: harvestUpdateSchema }),
  harvestController.update
);

/**
 * @openapi
 * /harvest/{id}/adjust:
 *   patch:
 *     tags: [Harvest Market]
 *     summary: Seller's +/- controls — raise or lower the price and/or available quantity by a delta
 */
router.patch(
  '/:id/adjust',
  authenticate,
  authorize('SELLER', 'ADMIN'),
  validate({ params: idParamSchema, body: harvestAdjustSchema }),
  harvestController.adjust
);

router.delete('/:id', authenticate, authorize('SELLER', 'ADMIN'), validate({ params: idParamSchema }), harvestController.remove);

router.post(
  '/:id/images',
  authenticate,
  authorize('SELLER', 'ADMIN'),
  validate({ params: idParamSchema }),
  uploadImage.array('images', 6),
  harvestController.addImages
);

router.delete(
  '/:id/images/:imageId',
  authenticate,
  authorize('SELLER', 'ADMIN'),
  validate({ params: imageParamSchema }),
  harvestController.removeImage
);

export default router;
