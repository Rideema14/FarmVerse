import * as harvestOrderService from './harvestOrder.service';
import * as harvestPaymentService from './harvestPayment.service';
import ApiResponse from '../../common/utils/ApiResponse';
import ApiError from '../../common/utils/ApiError';
import asyncHandler from '../../common/middlewares/asyncHandler';

/**
 * One call for the frontend, matching the Seed Store: places the order,
 * reserves the crop quantity, clears the cart AND creates the matching
 * Razorpay order in one response.
 */
export const checkout = asyncHandler(async (req, res) => {
  if (!req.user) throw ApiError.unauthorized('Authentication required.');
  const order = await harvestOrderService.checkoutHarvest(req.user.id, req.body);
  const payment = await harvestPaymentService.createHarvestPaymentForOrder(order.id, req.user);
  ApiResponse.created(res, { order, payment }, 'Order placed. Proceed to payment.');
});

export const list = asyncHandler(async (req, res) => {
  if (!req.user) throw ApiError.unauthorized('Authentication required.');
  const { items, meta } = await harvestOrderService.listHarvestOrders(req.user, req.query as any);
  ApiResponse.paginated(res, items, meta);
});

export const getOne = asyncHandler(async (req, res) => {
  if (!req.user) throw ApiError.unauthorized('Authentication required.');
  ApiResponse.ok(res, await harvestOrderService.getHarvestOrderById(req.params.id, req.user));
});

export const updateStatus = asyncHandler(async (req, res) => {
  if (!req.user) throw ApiError.unauthorized('Authentication required.');
  ApiResponse.ok(res, await harvestOrderService.updateHarvestOrderStatus(req.params.id, req.user, req.body), 'Order status updated.');
});

export const cancel = asyncHandler(async (req, res) => {
  if (!req.user) throw ApiError.unauthorized('Authentication required.');
  ApiResponse.ok(res, await harvestOrderService.cancelHarvestOrder(req.params.id, req.user, req.body), 'Order cancelled.');
});
