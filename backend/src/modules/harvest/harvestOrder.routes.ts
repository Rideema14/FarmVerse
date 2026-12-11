import { Router } from 'express';
import { z } from 'zod';
import * as controller from './harvestOrder.controller';
import validate from '../../common/middlewares/validate';
import { authenticate } from '../../common/middlewares/authenticate';
import authorize from '../../common/middlewares/authorize';
import {
  harvestCheckoutSchema,
  updateHarvestOrderStatusSchema,
  listHarvestOrdersQuerySchema,
  cancelHarvestOrderSchema,
} from './harvestOrder.validation';

const router = Router();

const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate);

/**
 * @openapi
 * /harvest/orders/checkout:
 *   post:
 *     tags: [Harvest Market]
 *     summary: Place an order from the current harvest cart and create a Razorpay payment for it
 */
router.post('/checkout', validate({ body: harvestCheckoutSchema }), controller.checkout);

router.get('/', validate({ query: listHarvestOrdersQuerySchema }), controller.list);

router.get('/:id', validate({ params: idParamSchema }), controller.getOne);

router.patch(
  '/:id/status',
  authorize('SELLER', 'ADMIN'),
  validate({ params: idParamSchema, body: updateHarvestOrderStatusSchema }),
  controller.updateStatus
);

router.post('/:id/cancel', validate({ params: idParamSchema, body: cancelHarvestOrderSchema }), controller.cancel);

export default router;
