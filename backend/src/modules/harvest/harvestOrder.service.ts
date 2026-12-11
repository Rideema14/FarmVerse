import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import type { User } from '@prisma/client';
import prisma from '../../config/prisma';
import { env } from '../../config/env';
import ApiError from '../../common/utils/ApiError';
import { parsePagination, buildPaginationMeta } from '../../common/utils/pagination';
import { emitOrderUpdate } from '../../config/socket';
import { notifyUser } from '../notification/notification.service';
import type {
  HarvestCheckoutInput,
  ListHarvestOrdersQuery,
  UpdateHarvestOrderStatusInput,
  CancelHarvestOrderInput,
} from './harvestOrder.validation';

const round2 = (n: number) => Math.round(n * 100) / 100;

const HARVEST_ORDER_INCLUDE_DETAIL = {
  items: { include: { listing: { select: { id: true, cropName: true, slug: true, sellerId: true } } } },
  address: true,
  statusHistory: { orderBy: { changedAt: 'asc' as const } },
  payment: true,
} satisfies Prisma.HarvestOrderInclude;

type HarvestOrderWithDetail = Prisma.HarvestOrderGetPayload<{ include: typeof HARVEST_ORDER_INCLUDE_DETAIL }>;

// Shipping follows the same platform rules as the Seed Store / main store (.env).
const FREE_SHIPPING_THRESHOLD = env.pricing.freeShippingThreshold;
const FLAT_SHIPPING_FEE = env.pricing.platformFee;
// Unprocessed farm produce is GST-exempt in India, so — unlike the Seed Store —
// no tax is added to harvest orders.
const HARVEST_TAX_RATE = 0;

async function generateUniqueHarvestOrderNumber(): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const rand = crypto.randomInt(1000, 9999);
    const candidate = `HORD-${ymd}-${rand}`;
    // eslint-disable-next-line no-await-in-loop
    const clash = await prisma.harvestOrder.findUnique({ where: { orderNumber: candidate } });
    if (!clash) return candidate;
  }
  throw ApiError.internal('Could not generate a unique order number. Please try again.');
}

function assertCanView(order: HarvestOrderWithDetail, user: User) {
  if (user.role === 'ADMIN') return;
  if (order.userId === user.id) return;
  if (order.items.some((item) => item.listing?.sellerId === user.id)) return;
  throw ApiError.forbidden('You do not have permission to view this order.');
}

export async function checkoutHarvest(userId: string, { addressId, notes }: HarvestCheckoutInput): Promise<HarvestOrderWithDetail> {
  const address = await prisma.address.findFirst({ where: { id: addressId, userId } });
  if (!address) throw ApiError.badRequest('Address not found for this account.');

  const cart = await prisma.harvestCart.findUnique({
    where: { userId },
    include: { items: { include: { listing: true } } },
  });
  if (!cart || cart.items.length === 0) throw ApiError.badRequest('Your harvest cart is empty.');

  for (const item of cart.items) {
    const qty = Number(item.quantity);
    if (!item.listing.isActive) {
      throw ApiError.badRequest(`"${item.listing.cropName}" is no longer available. Remove it from your cart.`);
    }
    if (item.listing.sellerId === userId) {
      throw ApiError.badRequest(`You cannot buy your own listing ("${item.listing.cropName}"). Remove it from your cart.`);
    }
    if (qty < Number(item.listing.minOrderQty)) {
      throw ApiError.badRequest(`Minimum order for "${item.listing.cropName}" is ${Number(item.listing.minOrderQty)} ${item.listing.unit}.`);
    }
    if (Number(item.listing.quantityAvailable) < qty) {
      throw ApiError.badRequest(
        `Only ${Number(item.listing.quantityAvailable)} ${item.listing.unit} of "${item.listing.cropName}" available.`
      );
    }
  }

  const orderNumber = await generateUniqueHarvestOrderNumber();

  let subtotal = 0;
  const itemsData = cart.items.map((item) => {
    const unitPrice = Number(item.listing.pricePerUnit);
    const quantity = Number(item.quantity);
    const totalPrice = round2(unitPrice * quantity);
    subtotal += totalPrice;
    return {
      listingId: item.listingId,
      cropName: item.listing.cropName,
      unit: item.listing.unit,
      quantity,
      unitPrice,
      totalPrice,
    };
  });
  subtotal = round2(subtotal);

  const shippingFee = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_FEE;
  const tax = round2(subtotal * HARVEST_TAX_RATE);
  const totalAmount = round2(subtotal + shippingFee + tax);

  const order = await prisma.$transaction(async (tx) => {
    const created = await tx.harvestOrder.create({
      data: {
        orderNumber,
        userId,
        addressId,
        notes,
        subtotal,
        shippingFee,
        tax,
        totalAmount,
        items: { create: itemsData },
        statusHistory: { create: { status: 'PENDING', note: 'Order placed.' } },
      },
      include: HARVEST_ORDER_INCLUDE_DETAIL,
    });

    // Race-safe: a conditional UPDATE ... WHERE quantityAvailable >= qty, so two
    // buyers (or a buyer and the seller's own "−" tap) can't oversell the same crop.
    for (const item of cart.items) {
      // eslint-disable-next-line no-await-in-loop
      const result = await tx.harvestListing.updateMany({
        where: { id: item.listingId, isActive: true, quantityAvailable: { gte: item.quantity } },
        data: { quantityAvailable: { decrement: item.quantity } },
      });
      if (result.count === 0) {
        throw ApiError.conflict(`"${item.listing.cropName}" was just sold or reduced by the farmer. Please update your cart.`);
      }
    }

    await tx.harvestCartItem.deleteMany({ where: { cartId: cart.id } });

    return created;
  });

  const sellerIds = [...new Set(cart.items.map((item) => item.listing.sellerId))];
  Promise.all(
    sellerIds.map((sellerId) =>
      notifyUser({
        userId: sellerId,
        type: 'ORDER_STATUS',
        title: 'New Crop Order Received',
        message: `You have received a new crop order (#${orderNumber}). Please check your harvest orders.`,
        relatedEntityType: 'HARVEST_ORDER',
        relatedEntityId: order.id,
        email: {
          subject: `New Crop Order Received - #${orderNumber}`,
          html: `<p>Good news! A buyer has ordered your harvest (<b>#${orderNumber}</b>).</p><p>Log in to your seller dashboard to review and fulfil it.</p>`,
        },
      })
    )
  ).catch(() => {});

  return order;
}

async function restoreStockForHarvestOrder(tx: Prisma.TransactionClient, order: HarvestOrderWithDetail) {
  for (const item of order.items) {
    // eslint-disable-next-line no-await-in-loop
    await tx.harvestListing.update({
      where: { id: item.listingId },
      data: { quantityAvailable: { increment: item.quantity } },
    });
  }
}

export async function listHarvestOrders(user: User, query: ListHarvestOrdersQuery) {
  const { page, limit, skip, take } = parsePagination(query);

  const where: Prisma.HarvestOrderWhereInput = {};
  if (query.scope === 'selling') {
    where.items = { some: { listing: { sellerId: user.id } } };
  } else if (user.role === 'ADMIN') {
    if (query.userId) where.userId = query.userId;
  } else {
    where.userId = user.id;
  }
  if (query.status) where.status = query.status;

  const itemsWhere: Prisma.HarvestOrderItemWhereInput | undefined =
    query.scope === 'selling' && user.role !== 'ADMIN' ? { listing: { sellerId: user.id } } : undefined;

  const [items, totalItems] = await Promise.all([
    prisma.harvestOrder.findMany({
      where,
      include: {
        items: {
          where: itemsWhere,
          include: { listing: { select: { id: true, cropName: true, slug: true, sellerId: true } } },
        },
        address: true,
        user: { select: { id: true, name: true, email: true } },
        payment: { select: { status: true, method: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.harvestOrder.count({ where }),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, totalItems) };
}

export async function getHarvestOrderById(orderId: string, user: User) {
  const order = await prisma.harvestOrder.findUnique({ where: { id: orderId }, include: HARVEST_ORDER_INCLUDE_DETAIL });
  if (!order) throw ApiError.notFound('Order not found.');
  assertCanView(order, user);
  return order;
}

export async function updateHarvestOrderStatus(orderId: string, user: User, { status, note }: UpdateHarvestOrderStatusInput) {
  const order = await prisma.harvestOrder.findUnique({ where: { id: orderId }, include: HARVEST_ORDER_INCLUDE_DETAIL });
  if (!order) throw ApiError.notFound('Order not found.');

  if (user.role !== 'ADMIN') {
    const isSellerOnOrder = order.items.some((item) => item.listing?.sellerId === user.id);
    if (!isSellerOnOrder) throw ApiError.forbidden('You do not have permission to update this order.');
  }

  if (['DELIVERED', 'CANCELLED', 'RETURNED'].includes(order.status)) {
    throw ApiError.badRequest(`Order is already ${order.status.toLowerCase()} and cannot be changed further.`);
  }
  if (order.status === 'PENDING' && status !== 'CANCELLED' && order.payment?.status !== 'PAID') {
    throw ApiError.badRequest('This order has not been paid yet. Wait for the payment before fulfilling it.');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.harvestOrder.update({
      where: { id: orderId },
      data: { status, statusHistory: { create: { status, note, changedById: user.id } } },
      include: HARVEST_ORDER_INCLUDE_DETAIL,
    });
    if (status === 'CANCELLED' || status === 'RETURNED') {
      await restoreStockForHarvestOrder(tx, order);
    }
    return result;
  });

  emitOrderUpdate(updated);
  return updated;
}

export async function cancelHarvestOrder(orderId: string, user: User, { reason }: CancelHarvestOrderInput) {
  const order = await prisma.harvestOrder.findUnique({ where: { id: orderId }, include: HARVEST_ORDER_INCLUDE_DETAIL });
  if (!order) throw ApiError.notFound('Order not found.');

  if (user.role !== 'ADMIN' && order.userId !== user.id) {
    throw ApiError.forbidden('You do not have permission to cancel this order.');
  }
  if (order.status !== 'PENDING') {
    throw ApiError.badRequest(`Order can no longer be cancelled once it is ${order.status.toLowerCase()}.`);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.harvestOrder.update({
      where: { id: orderId },
      data: {
        status: 'CANCELLED',
        cancelReason: reason,
        statusHistory: { create: { status: 'CANCELLED', note: reason || 'Cancelled by request.', changedById: user.id } },
      },
      include: HARVEST_ORDER_INCLUDE_DETAIL,
    });
    await restoreStockForHarvestOrder(tx, order);
    return result;
  });

  emitOrderUpdate(updated);
  return updated;
}
