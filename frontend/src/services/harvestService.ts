import { api } from './api'
import type { PaginationMeta } from './productService'

/* =========================================================================
 * Shared types
 * ====================================================================== */

export const CROP_TYPES = ['GRAINS', 'PULSES', 'VEGETABLES', 'FRUITS', 'OILSEEDS', 'SPICES', 'CASH_CROPS', 'OTHER'] as const
export type CropType = (typeof CROP_TYPES)[number]

export const HARVEST_UNITS = ['kg', 'quintal', 'ton', 'dozen', 'piece'] as const
export type HarvestUnit = (typeof HARVEST_UNITS)[number]

export const HARVEST_GRADES = ['A', 'B', 'C'] as const
export type HarvestGrade = (typeof HARVEST_GRADES)[number]

/** Rounds to 2 decimals so repeated +/- taps never drift (0.1 + 0.2 ...). */
export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/* =========================================================================
 * Listings
 * ====================================================================== */

interface BackendImage {
  id: string
  url: string
  isPrimary: boolean
}
interface BackendCrop {
  id: string
  slug: string
  cropName: string
  cropType: CropType
  variety?: string | null
  grade?: HarvestGrade | null
  description?: string | null
  translations?: Record<string, Record<string, string>> | null
  isOrganic: boolean
  harvestDate?: string | null
  pricePerUnit: number | string
  unit: HarvestUnit
  quantityAvailable: number | string
  minOrderQty: number | string
  quantityStep: number | string
  village?: string | null
  district?: string | null
  state?: string | null
  isActive: boolean
  viewCount: number
  sellerId: string
  createdAt: string
  images: BackendImage[]
  seller?: { id: string; name: string; profileImage?: string | null }
}

export interface Crop {
  id: string
  slug: string
  name: string
  cropType: CropType
  variety?: string
  grade?: HarvestGrade
  description: string
  translations?: Record<string, Record<string, string>> | null
  isOrganic: boolean
  harvestDate?: string
  price: number
  unit: HarvestUnit
  quantityAvailable: number
  minOrderQty: number
  quantityStep: number
  village?: string
  district?: string
  state?: string
  isActive: boolean
  viewCount: number
  sellerId: string
  sellerName: string
  images: { id: string; url: string }[]
  createdAt: string
}

export interface CropQuery {
  page?: number
  limit?: number
  search?: string
  cropType?: CropType
  state?: string
  organic?: boolean
  inStock?: boolean
  minPrice?: number
  maxPrice?: number
  sellerId?: string
  sortBy?: 'newest' | 'price_asc' | 'price_desc' | 'popular'
}

export interface CropInput {
  cropName: string
  cropType: CropType
  variety?: string
  grade?: HarvestGrade
  description?: string
  isOrganic: boolean
  harvestDate?: string
  pricePerUnit: number
  unit: HarvestUnit
  quantityAvailable: number
  minOrderQty: number
  quantityStep: number
  village?: string
  district?: string
  state?: string
}

function mapCrop(c: BackendCrop): Crop {
  return {
    id: c.id,
    slug: c.slug,
    name: c.cropName,
    cropType: c.cropType,
    variety: c.variety ?? undefined,
    grade: c.grade ?? undefined,
    description: c.description ?? '',
    translations: c.translations ?? null,
    isOrganic: c.isOrganic,
    harvestDate: c.harvestDate ?? undefined,
    price: Number(c.pricePerUnit),
    unit: c.unit,
    quantityAvailable: Number(c.quantityAvailable),
    minOrderQty: Number(c.minOrderQty),
    quantityStep: Number(c.quantityStep),
    village: c.village ?? undefined,
    district: c.district ?? undefined,
    state: c.state ?? undefined,
    isActive: c.isActive,
    viewCount: c.viewCount,
    sellerId: c.sellerId,
    sellerName: c.seller?.name ?? '',
    images: (c.images ?? []).map((i) => ({ id: i.id, url: i.url })),
    createdAt: c.createdAt,
  }
}

export const harvestService = {
  async list(query: CropQuery = {}): Promise<{ items: Crop[]; meta: PaginationMeta }> {
    const res = await api.get<{ data: BackendCrop[]; meta: { pagination: PaginationMeta } }>('/harvest', {
      params: query,
    })
    return { items: res.data.data.map(mapCrop), meta: res.data.meta.pagination }
  },

  async getBySlug(slug: string): Promise<Crop> {
    const res = await api.get<{ data: BackendCrop }>(`/harvest/${encodeURIComponent(slug)}`)
    return mapCrop(res.data.data)
  },

  /* ---- Seller side ---------------------------------------------------- */

  async listMine(): Promise<Crop[]> {
    const res = await api.get<{ data: BackendCrop[] }>('/harvest/mine', { params: { limit: 100 } })
    return res.data.data.map(mapCrop)
  },

  async getMine(id: string): Promise<Crop> {
    const res = await api.get<{ data: BackendCrop }>(`/harvest/mine/${id}`)
    return mapCrop(res.data.data)
  },

  async create(input: CropInput): Promise<Crop> {
    const res = await api.post<{ data: BackendCrop }>('/harvest', input)
    return mapCrop(res.data.data)
  },

  async update(id: string, input: Partial<CropInput> & { isActive?: boolean }): Promise<Crop> {
    const res = await api.patch<{ data: BackendCrop }>(`/harvest/${id}`, input)
    return mapCrop(res.data.data)
  },

  /** The seller's +/- controls: send a delta, never an absolute value. */
  async adjust(id: string, delta: { quantityDelta?: number; priceDelta?: number }): Promise<Crop> {
    const res = await api.patch<{ data: BackendCrop }>(`/harvest/${id}/adjust`, delta)
    return mapCrop(res.data.data)
  },

  async remove(id: string): Promise<{ deleted: boolean; paused: boolean }> {
    const res = await api.delete<{ data: { deleted: boolean; paused: boolean } }>(`/harvest/${id}`)
    return res.data.data
  },

  async uploadImages(id: string, files: File[]): Promise<void> {
    const form = new FormData()
    files.forEach((f) => form.append('images', f))
    await api.post(`/harvest/${id}/images`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
  },

  async removeImage(id: string, imageId: string): Promise<void> {
    await api.delete(`/harvest/${id}/images/${imageId}`)
  },
}

/* =========================================================================
 * Cart
 * ====================================================================== */

interface BackendCartItem {
  id: string
  listingId: string
  quantity: number
  unitPrice: number
  lineTotal: number
  isAvailable: boolean
  listing: {
    id: string
    cropName: string
    slug: string
    pricePerUnit: number | string
    unit: HarvestUnit
    quantityAvailable: number | string
    minOrderQty: number | string
    quantityStep: number | string
    isActive: boolean
    sellerId: string
    images: { url: string }[]
  }
}
interface BackendCart {
  id: string
  items: BackendCartItem[]
  subtotal: number
}

export interface HarvestCartLine {
  itemId: string
  listingId: string
  quantity: number
  unitPrice: number
  lineTotal: number
  isAvailable: boolean
  crop: {
    id: string
    name: string
    slug: string
    unit: HarvestUnit
    imageUrl?: string
    quantityAvailable: number
    minOrderQty: number
    quantityStep: number
    sellerId: string
  }
}
export interface HarvestCart {
  lines: HarvestCartLine[]
  subtotal: number
}

function mapCart(c: BackendCart): HarvestCart {
  return {
    subtotal: c.subtotal,
    lines: c.items.map((i) => ({
      itemId: i.id,
      listingId: i.listingId,
      quantity: Number(i.quantity),
      unitPrice: i.unitPrice,
      lineTotal: i.lineTotal,
      isAvailable: i.isAvailable,
      crop: {
        id: i.listing.id,
        name: i.listing.cropName,
        slug: i.listing.slug,
        unit: i.listing.unit,
        imageUrl: i.listing.images?.[0]?.url,
        quantityAvailable: Number(i.listing.quantityAvailable),
        minOrderQty: Number(i.listing.minOrderQty),
        quantityStep: Number(i.listing.quantityStep),
        sellerId: i.listing.sellerId,
      },
    })),
  }
}

export const harvestCartService = {
  async get(): Promise<HarvestCart> {
    const res = await api.get<{ data: BackendCart }>('/harvest/cart')
    return mapCart(res.data.data)
  },
  async addItem(listingId: string, quantity?: number): Promise<HarvestCart> {
    const res = await api.post<{ data: BackendCart }>('/harvest/cart/items', { listingId, quantity })
    return mapCart(res.data.data)
  },
  async updateQuantity(itemId: string, quantity: number): Promise<HarvestCart> {
    const res = await api.patch<{ data: BackendCart }>(`/harvest/cart/items/${itemId}`, { quantity })
    return mapCart(res.data.data)
  },
  async removeItem(itemId: string): Promise<HarvestCart> {
    const res = await api.delete<{ data: BackendCart }>(`/harvest/cart/items/${itemId}`)
    return mapCart(res.data.data)
  },
  async clear(): Promise<HarvestCart> {
    const res = await api.delete<{ data: BackendCart }>('/harvest/cart')
    return mapCart(res.data.data)
  },
}

/* =========================================================================
 * Orders
 * ====================================================================== */

export type HarvestOrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PROCESSING'
  | 'SHIPPED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'RETURNED'

/** Backend status → the lowercase key the app's shared status labels use. */
export const HARVEST_STATUS_LABEL_KEY: Record<HarvestOrderStatus, string> = {
  PENDING: 'placed',
  CONFIRMED: 'confirmed',
  PROCESSING: 'packed',
  SHIPPED: 'shipped',
  OUT_FOR_DELIVERY: 'out_for_delivery',
  DELIVERED: 'delivered',
  CANCELLED: 'cancelled',
  RETURNED: 'returned',
}

/** What a seller can advance an order to, from each status. */
export const HARVEST_NEXT_STATUS: Partial<Record<HarvestOrderStatus, HarvestOrderStatus>> = {
  CONFIRMED: 'PROCESSING',
  PROCESSING: 'SHIPPED',
  SHIPPED: 'OUT_FOR_DELIVERY',
  OUT_FOR_DELIVERY: 'DELIVERED',
}

interface BackendOrderItem {
  id: string
  listingId: string
  cropName: string
  unit: HarvestUnit
  quantity: number | string
  unitPrice: number | string
  totalPrice: number | string
}
interface BackendAddress {
  fullName?: string
  phone?: string
  addressLine1: string
  addressLine2?: string | null
  city: string
  state: string
  postalCode: string
}
interface BackendPayment {
  id: string
  razorpayOrderId: string
  amount: number | string
  status: 'CREATED' | 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED'
  method?: string | null
}
interface BackendHarvestOrder {
  id: string
  orderNumber: string
  status: HarvestOrderStatus
  subtotal: number | string
  shippingFee: number | string
  tax: number | string
  totalAmount: number | string
  createdAt: string
  updatedAt: string
  items: BackendOrderItem[]
  address?: BackendAddress
  payment?: BackendPayment | null
  user?: { id: string; name: string }
}

export interface HarvestOrderLine {
  listingId: string
  name: string
  unit: HarvestUnit
  quantity: number
  unitPrice: number
  totalPrice: number
}
export interface HarvestOrder {
  id: string
  orderNumber: string
  status: HarvestOrderStatus
  subtotal: number
  shippingFee: number
  total: number
  placedAt: string
  buyerName?: string
  address?: string
  phone?: string
  paymentStatus?: BackendPayment['status']
  lines: HarvestOrderLine[]
}

function mapOrder(o: BackendHarvestOrder): HarvestOrder {
  const a = o.address
  return {
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    subtotal: Number(o.subtotal),
    shippingFee: Number(o.shippingFee),
    total: Number(o.totalAmount),
    placedAt: o.createdAt,
    buyerName: o.user?.name ?? a?.fullName,
    address: a ? [a.addressLine1, a.addressLine2, a.city, a.state].filter(Boolean).join(', ') + ` – ${a.postalCode}` : undefined,
    phone: a?.phone,
    paymentStatus: o.payment?.status,
    lines: o.items.map((i) => ({
      listingId: i.listingId,
      name: i.cropName,
      unit: i.unit,
      quantity: Number(i.quantity),
      unitPrice: Number(i.unitPrice),
      totalPrice: Number(i.totalPrice),
    })),
  }
}

export const harvestOrderService = {
  async checkout(
    addressId: string,
    notes?: string,
  ): Promise<{ order: HarvestOrder; razorpayOrderId?: string; amount?: number }> {
    const res = await api.post<{ data: { order: BackendHarvestOrder; payment: { razorpayOrderId: string; amount: number } } }>(
      '/harvest/orders/checkout',
      { addressId, notes },
    )
    const { order, payment } = res.data.data
    // `payment.amount` from the create-payment response is in paise.
    return {
      order: mapOrder(order),
      razorpayOrderId: payment?.razorpayOrderId,
      amount: payment?.amount ? Number(payment.amount) / 100 : undefined,
    }
  },

  async list(params: { page?: number; limit?: number; status?: HarvestOrderStatus; scope?: 'mine' | 'selling' } = {}): Promise<{
    items: HarvestOrder[]
    meta: PaginationMeta
  }> {
    const res = await api.get<{ data: BackendHarvestOrder[]; meta: { pagination: PaginationMeta } }>('/harvest/orders', {
      params,
    })
    return { items: res.data.data.map(mapOrder), meta: res.data.meta.pagination }
  },

  async updateStatus(orderId: string, status: HarvestOrderStatus, note?: string): Promise<HarvestOrder> {
    const res = await api.patch<{ data: BackendHarvestOrder }>(`/harvest/orders/${orderId}/status`, { status, note })
    return mapOrder(res.data.data)
  },

  async cancel(orderId: string, reason?: string): Promise<HarvestOrder> {
    const res = await api.post<{ data: BackendHarvestOrder }>(`/harvest/orders/${orderId}/cancel`, { reason })
    return mapOrder(res.data.data)
  },
}

/* =========================================================================
 * Payments (retry for an order whose first payment attempt didn't complete)
 * ====================================================================== */

export const harvestPaymentService = {
  /** Creates a fresh Razorpay order for an unpaid order. Returns the amount in RUPEES. */
  async create(orderId: string): Promise<{ razorpayOrderId: string; amount: number }> {
    const res = await api.post<{ data: { razorpayOrderId: string; amount: number } }>('/harvest/payments/create', { orderId })
    return { razorpayOrderId: res.data.data.razorpayOrderId, amount: Number(res.data.data.amount) / 100 }
  },
}

export const HARVEST_VERIFY_ENDPOINT = '/harvest/payments/verify'
