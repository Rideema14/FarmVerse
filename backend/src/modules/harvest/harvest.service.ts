import { Prisma } from '@prisma/client';
import type { User } from '@prisma/client';
import prisma from '../../config/prisma';
import ApiError from '../../common/utils/ApiError';
import { slugify } from '../../common/utils/slugify';
import { uploadBuffer, deleteAsset } from '../../config/cloudinary';
import { parsePagination, buildPaginationMeta } from '../../common/utils/pagination';
import { translateContent, mergeContentTranslations } from '../../common/utils/contentTranslation.service';
import type { HarvestCreateInput, HarvestUpdateInput, HarvestAdjustInput, HarvestQuery, HarvestMineQuery } from './harvest.validation';

const round2 = (n: number) => Math.round(n * 100) / 100;

const HARVEST_INCLUDE_SUMMARY = {
  images: { orderBy: { sortOrder: 'asc' as const } },
  seller: { select: { id: true, name: true, profileImage: true } },
} satisfies Prisma.HarvestListingInclude;

function assertOwnership(listing: { sellerId: string }, user: User) {
  if (user.role !== 'ADMIN' && listing.sellerId !== user.id) {
    throw ApiError.forbidden('You do not have permission to modify this crop listing.');
  }
}

async function getListingForOwner(id: string, user: User) {
  const listing = await prisma.harvestListing.findUnique({ where: { id } });
  if (!listing) throw ApiError.notFound('Crop listing not found.');
  assertOwnership(listing, user);
  return listing;
}

function sortToOrderBy(sortBy: HarvestQuery['sortBy']): Prisma.HarvestListingOrderByWithRelationInput {
  switch (sortBy) {
    case 'price_asc':
      return { pricePerUnit: 'asc' };
    case 'price_desc':
      return { pricePerUnit: 'desc' };
    case 'popular':
      return { viewCount: 'desc' };
    case 'newest':
    default:
      return { createdAt: 'desc' };
  }
}

export async function listHarvest(query: HarvestQuery) {
  const { page, limit, skip, take } = parsePagination(query);

  const where: Prisma.HarvestListingWhereInput = { isActive: true };

  if (query.search) {
    where.OR = [
      { cropName: { contains: query.search, mode: 'insensitive' } },
      { variety: { contains: query.search, mode: 'insensitive' } },
      { description: { contains: query.search, mode: 'insensitive' } },
      { village: { contains: query.search, mode: 'insensitive' } },
      { district: { contains: query.search, mode: 'insensitive' } },
    ];
  }
  if (query.cropType) where.cropType = query.cropType;
  if (query.state) where.state = { equals: query.state, mode: 'insensitive' };
  if (query.organic) where.isOrganic = query.organic === 'true';
  if (query.inStock === 'true') where.quantityAvailable = { gt: 0 };
  if (query.sellerId) where.sellerId = query.sellerId;
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    where.pricePerUnit = {};
    if (query.minPrice !== undefined) where.pricePerUnit.gte = query.minPrice;
    if (query.maxPrice !== undefined) where.pricePerUnit.lte = query.maxPrice;
  }

  const [items, totalItems] = await Promise.all([
    prisma.harvestListing.findMany({
      where,
      include: HARVEST_INCLUDE_SUMMARY,
      orderBy: sortToOrderBy(query.sortBy),
      skip,
      take,
    }),
    prisma.harvestListing.count({ where }),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, totalItems) };
}

/** The seller's own listings, including paused (inactive) and sold-out ones. */
export async function listMyHarvest(user: User, query: HarvestMineQuery) {
  const { page, limit, skip, take } = parsePagination(query, { defaultLimit: 50 });
  const where: Prisma.HarvestListingWhereInput = { sellerId: user.id };

  const [items, totalItems] = await Promise.all([
    prisma.harvestListing.findMany({
      where,
      include: HARVEST_INCLUDE_SUMMARY,
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.harvestListing.count({ where }),
  ]);

  return { items, meta: buildPaginationMeta(page, limit, totalItems) };
}

export async function getHarvestBySlug(slug: string) {
  const listing = await prisma.harvestListing.findUnique({ where: { slug }, include: HARVEST_INCLUDE_SUMMARY });
  if (!listing || !listing.isActive) throw ApiError.notFound('Crop listing not found.');

  prisma.harvestListing.update({ where: { id: listing.id }, data: { viewCount: { increment: 1 } } }).catch(() => {});
  return listing;
}

/** Seller-facing fetch by id (works for paused listings too) — used by the edit form. */
export async function getHarvestForOwner(id: string, user: User) {
  const listing = await prisma.harvestListing.findUnique({ where: { id }, include: HARVEST_INCLUDE_SUMMARY });
  if (!listing) throw ApiError.notFound('Crop listing not found.');
  assertOwnership(listing, user);
  return listing;
}

export async function createHarvestListing(seller: User, data: HarvestCreateInput) {
  if (data.minOrderQty > data.quantityAvailable && data.quantityAvailable > 0) {
    throw ApiError.badRequest('Minimum order quantity cannot be more than the quantity available.');
  }

  // slugify() strips non-Latin characters, so a Hindi-only name would produce an empty slug.
  const baseSlug = slugify(data.cropName) || 'crop';
  const clash = await prisma.harvestListing.findUnique({ where: { slug: baseSlug } });
  const slug = clash || baseSlug === 'crop' ? `${baseSlug}-${Math.random().toString(36).slice(2, 7)}` : baseSlug;
  const translations = await translateContent({ name: data.cropName, description: data.description });

  return prisma.harvestListing.create({
    data: {
      ...data,
      slug,
      sellerId: seller.id,
      translations: Object.keys(translations).length ? translations : undefined,
    },
    include: HARVEST_INCLUDE_SUMMARY,
  });
}

export async function updateHarvestListing(id: string, user: User, data: HarvestUpdateInput) {
  const listing = await getListingForOwner(id, user);
  const updateData: Prisma.HarvestListingUncheckedUpdateInput = { ...data };

  if (data.cropName && data.cropName !== listing.cropName) {
    const baseSlug = slugify(data.cropName) || 'crop';
    const clash = await prisma.harvestListing.findFirst({ where: { slug: baseSlug, NOT: { id } } });
    updateData.slug = clash || baseSlug === 'crop' ? `${baseSlug}-${Math.random().toString(36).slice(2, 7)}` : baseSlug;
  }

  if (data.cropName !== undefined || data.description !== undefined) {
    const refreshed = await translateContent({
      name: data.cropName ?? listing.cropName,
      description: data.description ?? listing.description,
    });
    updateData.translations = mergeContentTranslations(listing.translations, refreshed);
  }

  return prisma.harvestListing.update({ where: { id }, data: updateData, include: HARVEST_INCLUDE_SUMMARY });
}

/**
 * Seller's "+ / −" controls for price and available quantity.
 *
 * Quantity moves with a conditional UPDATE (… WHERE quantityAvailable >= n),
 * not read-modify-write: if a buyer's checkout and the seller's "−" tap land
 * in the same instant, stock can never go negative and neither change is lost.
 */
export async function adjustHarvestListing(id: string, user: User, { quantityDelta = 0, priceDelta = 0 }: HarvestAdjustInput) {
  await getListingForOwner(id, user);

  return prisma.$transaction(async (tx) => {
    if (quantityDelta !== 0) {
      if (quantityDelta < 0) {
        const dec = Math.abs(quantityDelta);
        const result = await tx.harvestListing.updateMany({
          where: { id, quantityAvailable: { gte: dec } },
          data: { quantityAvailable: { decrement: dec } },
        });
        if (result.count === 0) {
          throw ApiError.badRequest('You cannot reduce the quantity below zero.');
        }
      } else {
        await tx.harvestListing.update({ where: { id }, data: { quantityAvailable: { increment: quantityDelta } } });
      }
    }

    if (priceDelta !== 0) {
      const current = await tx.harvestListing.findUniqueOrThrow({ where: { id }, select: { pricePerUnit: true } });
      const nextPrice = round2(Number(current.pricePerUnit) + priceDelta);
      if (nextPrice <= 0) throw ApiError.badRequest('Price must stay above ₹0.');
      await tx.harvestListing.update({ where: { id }, data: { pricePerUnit: nextPrice } });
    }

    return tx.harvestListing.findUniqueOrThrow({ where: { id }, include: HARVEST_INCLUDE_SUMMARY });
  });
}

export async function deleteHarvestListing(id: string, user: User) {
  const listing = await getListingForOwner(id, user);

  const hasOrders = await prisma.harvestOrderItem.findFirst({ where: { listingId: id }, select: { id: true } });
  if (hasOrders) {
    // Past orders reference this listing for their history — pause it instead of deleting.
    await prisma.harvestListing.update({ where: { id }, data: { isActive: false } });
    return { deleted: false, paused: true };
  }

  const images = await prisma.harvestImage.findMany({ where: { listingId: id } });
  await prisma.harvestListing.delete({ where: { id: listing.id } });
  await Promise.all(images.filter((img) => img.publicId).map((img) => deleteAsset(img.publicId as string).catch(() => {})));
  return { deleted: true, paused: false };
}

export async function addHarvestImages(listingId: string, user: User, files: Express.Multer.File[]) {
  const listing = await getListingForOwner(listingId, user);
  const existingCount = await prisma.harvestImage.count({ where: { listingId } });

  const uploaded = await Promise.all(files.map((file) => uploadBuffer(file.buffer, { folder: 'agri-marketplace/harvest' })));

  return prisma.$transaction(
    uploaded.map((img, idx) =>
      prisma.harvestImage.create({
        data: {
          listingId: listing.id,
          url: img.url,
          publicId: img.publicId,
          isPrimary: existingCount === 0 && idx === 0,
          sortOrder: existingCount + idx,
        },
      })
    )
  );
}

export async function removeHarvestImage(listingId: string, imageId: string, user: User) {
  await getListingForOwner(listingId, user);
  const image = await prisma.harvestImage.findFirst({ where: { id: imageId, listingId } });
  if (!image) throw ApiError.notFound('Image not found.');

  await prisma.harvestImage.delete({ where: { id: imageId } });
  if (image.publicId) await deleteAsset(image.publicId).catch(() => {});

  if (image.isPrimary) {
    const next = await prisma.harvestImage.findFirst({ where: { listingId }, orderBy: { sortOrder: 'asc' } });
    if (next) await prisma.harvestImage.update({ where: { id: next.id }, data: { isPrimary: true } });
  }
}
