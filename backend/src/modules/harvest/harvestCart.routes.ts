import { Router } from 'express';
import { z } from 'zod';
import * as harvestCartService from './harvestCart.service';
import ApiResponse from '../../common/utils/ApiResponse';
import ApiError from '../../common/utils/ApiError';
import asyncHandler from '../../common/middlewares/asyncHandler';
import validate from '../../common/middlewares/validate';
import { authenticate } from '../../common/middlewares/authenticate';
import { addHarvestItemSchema, updateHarvestItemSchema } from './harvestCart.validation';

const router = Router();

const itemIdParamSchema = z.object({ itemId: z.string().uuid() });

router.use(authenticate);

/**
 * @openapi
 * /harvest/cart:
 *   get:
 *     tags: [Harvest Market]
 *     summary: Get the current user's harvest cart with computed line totals
 */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    if (!req.user) throw ApiError.unauthorized('Authentication required.');
    ApiResponse.ok(res, await harvestCartService.getOrCreateHarvestCart(req.user.id));
  })
);

router.post(
  '/items',
  validate({ body: addHarvestItemSchema }),
  asyncHandler(async (req, res) => {
    if (!req.user) throw ApiError.unauthorized('Authentication required.');
    const cart = await harvestCartService.addHarvestItem(req.user.id, req.body);
    ApiResponse.created(res, cart, 'Added to cart.');
  })
);

router.patch(
  '/items/:itemId',
  validate({ params: itemIdParamSchema, body: updateHarvestItemSchema }),
  asyncHandler(async (req, res) => {
    if (!req.user) throw ApiError.unauthorized('Authentication required.');
    const cart = await harvestCartService.updateHarvestItemQuantity(req.user.id, req.params.itemId, req.body.quantity);
    ApiResponse.ok(res, cart, 'Cart updated.');
  })
);

router.delete(
  '/items/:itemId',
  validate({ params: itemIdParamSchema }),
  asyncHandler(async (req, res) => {
    if (!req.user) throw ApiError.unauthorized('Authentication required.');
    ApiResponse.ok(res, await harvestCartService.removeHarvestItem(req.user.id, req.params.itemId), 'Item removed.');
  })
);

router.delete(
  '/',
  asyncHandler(async (req, res) => {
    if (!req.user) throw ApiError.unauthorized('Authentication required.');
    ApiResponse.ok(res, await harvestCartService.clearHarvestCart(req.user.id), 'Cart cleared.');
  })
);

export default router;
