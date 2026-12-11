import { Prisma } from '@prisma/client';
import prisma from '../../config/prisma';
import ApiError from '../../common/utils/ApiError';

const round2 = (n: number) => Math.round(n * 100) / 100;

const HARVEST_CART_INCLUDE = {
  items: {
    include: {
      listing: {
        select: {
          id: true,
          cropName: true,
          slug: true,
          cropType: true,
          pricePerUnit: true,
          unit: true,
          quantityAvailable: true,
          minOrderQty: true,
          quantityStep: true,
          isActive: true,
          sellerId: true,
          village: true,
          district: true,
          state: true,
          images: { orderBy: { sortOrder: 'asc' as const }, take: 1 },
        },
      },
    },
    orderBy: { createdAt: 'asc' as const },
  },
} satisfies Prisma.HarvestCartInclude;

type HarvestCartWithItems = Prisma.HarvestCartGetPayload<{ include: typeof HARVEST_CART_INCLUDE }>;

/**
 * Prices are always the seller's CURRENT price — a seller who changes their
 * price changes what's in everyone's cart. The order snapshots the price at
 * checkout, so what the buyer pays is exactly what they saw on the final screen.
 */
function computeHarvestCartSummary(cart: HarvestCartWithItems) {
  let subtotal = 0;
  const items = cart.items.map((item) => {
    const unitPrice = Number(item.listing.pricePerUnit);
    const quantity = Number(item.quantity);
    const lineTotal = round2(unitPrice * quantity);
    const available = Number(item.listing.quantityAvailable);
    const isAvailable = item.listing.isActive && quantity <= available && quantity >= Number(item.listing.minOrderQty);
    subtotal += lineTotal;
    return { ...item, quantity, unitPrice, lineTotal, isAvailable };
  });
  return { ...cart, items, subtotal: round2(subtotal) };
}

export async function getOrCreateHarvestCart(userId: string) {
  let cart = await prisma.harvestCart.findUnique({ where: { userId }, include: HARVEST_CART_INCLUDE });
  if (!cart) {
    cart = await prisma.harvestCart.create({ data: { userId }, include: HARVEST_CART_INCLUDE });
  }
  return computeHarvestCartSummary(cart);
}

async function validateQuantity(listingId: string, quantity: number) {
  const listing = await prisma.harvestListing.findUnique({ where: { id: listingId } });
  if (!listing || !listing.isActive) throw ApiError.notFound('This crop is no longer available.');

  const qty = round2(quantity);
  const min = Number(listing.minOrderQty);
  const available = Number(listing.quantityAvailable);

  if (available <= 0) throw ApiError.badRequest('This crop is sold out.');
  if (qty < min) throw ApiError.badRequest(`Minimum order is ${min} ${listing.unit}.`);
  if (qty > available) throw ApiError.badRequest(`Only ${available} ${listing.unit} available.`);
  return { listing, qty };
}

export async function addHarvestItem(userId: string, { listingId, quantity }: { listingId: string; quantity?: number }) {
  const base = await prisma.harvestListing.findUnique({ where: { id: listingId }, select: { minOrderQty: true } });
  if (!base) throw ApiError.notFound('This crop is no longer available.');
  const requested = quantity ?? Number(base.minOrderQty);

  const cart = await prisma.harvestCart.upsert({ where: { userId }, update: {}, create: { userId } });
  const existing = await prisma.harvestCartItem.findUnique({ where: { cartId_listingId: { cartId: cart.id, listingId } } });

  if (existing) {
    const { qty } = await validateQuantity(listingId, Number(existing.quantity) + requested);
    await prisma.harvestCartItem.update({ where: { id: existing.id }, data: { quantity: qty } });
  } else {
    const { qty } = await validateQuantity(listingId, requested);
    await prisma.harvestCartItem.create({ data: { cartId: cart.id, listingId, quantity: qty } });
  }

  return getOrCreateHarvestCart(userId);
}

export async function updateHarvestItemQuantity(userId: string, itemId: string, quantity: number) {
  const cart = await prisma.harvestCart.findUnique({ where: { userId } });
  if (!cart) throw ApiError.notFound('Cart is empty.');

  const item = await prisma.harvestCartItem.findFirst({ where: { id: itemId, cartId: cart.id } });
  if (!item) throw ApiError.notFound('Cart item not found.');

  const { qty } = await validateQuantity(item.listingId, quantity);
  await prisma.harvestCartItem.update({ where: { id: itemId }, data: { quantity: qty } });

  return getOrCreateHarvestCart(userId);
}

export async function removeHarvestItem(userId: string, itemId: string) {
  const cart = await prisma.harvestCart.findUnique({ where: { userId } });
  if (!cart) throw ApiError.notFound('Cart is empty.');

  await prisma.harvestCartItem.deleteMany({ where: { id: itemId, cartId: cart.id } });
  return getOrCreateHarvestCart(userId);
}

export async function clearHarvestCart(userId: string) {
  const cart = await prisma.harvestCart.findUnique({ where: { userId } });
  if (!cart) return getOrCreateHarvestCart(userId);

  await prisma.harvestCartItem.deleteMany({ where: { cartId: cart.id } });
  return getOrCreateHarvestCart(userId);
}
