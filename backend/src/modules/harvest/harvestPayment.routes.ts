import { Router } from 'express';
import { z } from 'zod';
import * as controller from './harvestPayment.controller';
import validate from '../../common/middlewares/validate';
import { authenticate } from '../../common/middlewares/authenticate';
import { createHarvestPaymentSchema, verifyHarvestPaymentSchema } from './harvestPayment.validation';

const router = Router();

const orderIdParamSchema = z.object({ orderId: z.string().uuid() });

/**
 * @openapi
 * /harvest/payments/webhook:
 *   post:
 *     tags: [Harvest Market]
 *     summary: Razorpay server-to-server webhook for harvest orders (not user-authenticated; verified via HMAC signature)
 */
router.post('/webhook', controller.webhook);

router.use(authenticate);

router.post('/create', validate({ body: createHarvestPaymentSchema }), controller.create);

router.post('/verify', validate({ body: verifyHarvestPaymentSchema }), controller.verify);

router.get('/order/:orderId', validate({ params: orderIdParamSchema }), controller.getForOrder);

export default router;
