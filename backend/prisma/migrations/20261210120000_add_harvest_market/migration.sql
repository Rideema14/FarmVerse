-- Harvest Market: farmer-listed harvested crops with cart, orders, Razorpay payments.
-- Idempotent (IF NOT EXISTS) so it is safe on databases built with `prisma db push`.

CREATE TABLE IF NOT EXISTS "harvest_listings" (
  "id" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "cropName" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "cropType" TEXT NOT NULL,
  "variety" TEXT,
  "grade" TEXT,
  "description" TEXT,
  "translations" JSONB,
  "isOrganic" BOOLEAN NOT NULL DEFAULT false,
  "harvestDate" TIMESTAMP(3),
  "pricePerUnit" DECIMAL(12,2) NOT NULL,
  "unit" TEXT NOT NULL DEFAULT 'kg',
  "quantityAvailable" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "minOrderQty" DECIMAL(12,2) NOT NULL DEFAULT 1,
  "quantityStep" DECIMAL(12,2) NOT NULL DEFAULT 1,
  "village" TEXT,
  "district" TEXT,
  "state" TEXT,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "viewCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "harvest_listings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "harvest_images" (
  "id" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "publicId" TEXT,
  "isPrimary" BOOLEAN NOT NULL DEFAULT false,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "harvest_images_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "harvest_carts" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "harvest_carts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "harvest_cart_items" (
  "id" TEXT NOT NULL,
  "cartId" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "quantity" DECIMAL(12,2) NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "harvest_cart_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "harvest_orders" (
  "id" TEXT NOT NULL,
  "orderNumber" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "addressId" TEXT NOT NULL,
  "status" "OrderStatus" NOT NULL DEFAULT 'PENDING',
  "subtotal" DECIMAL(12,2) NOT NULL,
  "shippingFee" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "tax" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "discount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "totalAmount" DECIMAL(12,2) NOT NULL,
  "notes" TEXT,
  "cancelReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "harvest_orders_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "harvest_order_items" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "cropName" TEXT NOT NULL,
  "unit" TEXT NOT NULL,
  "quantity" DECIMAL(12,2) NOT NULL,
  "unitPrice" DECIMAL(12,2) NOT NULL,
  "totalPrice" DECIMAL(12,2) NOT NULL,
  CONSTRAINT "harvest_order_items_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "harvest_order_status_history" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "status" "OrderStatus" NOT NULL,
  "note" TEXT,
  "changedById" TEXT,
  "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "harvest_order_status_history_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "harvest_payments" (
  "id" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "razorpayOrderId" TEXT NOT NULL,
  "razorpayPaymentId" TEXT,
  "razorpaySignature" TEXT,
  "amount" DECIMAL(12,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "status" "PaymentStatus" NOT NULL DEFAULT 'CREATED',
  "method" TEXT,
  "failureReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "harvest_payments_pkey" PRIMARY KEY ("id")
);

-- Indexes / uniques
CREATE UNIQUE INDEX IF NOT EXISTS "harvest_listings_slug_key" ON "harvest_listings"("slug");
CREATE INDEX IF NOT EXISTS "harvest_listings_sellerId_idx" ON "harvest_listings"("sellerId");
CREATE INDEX IF NOT EXISTS "harvest_listings_cropType_idx" ON "harvest_listings"("cropType");
CREATE INDEX IF NOT EXISTS "harvest_listings_isActive_idx" ON "harvest_listings"("isActive");
CREATE INDEX IF NOT EXISTS "harvest_images_listingId_idx" ON "harvest_images"("listingId");
CREATE UNIQUE INDEX IF NOT EXISTS "harvest_carts_userId_key" ON "harvest_carts"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "harvest_cart_items_cartId_listingId_key" ON "harvest_cart_items"("cartId", "listingId");
CREATE INDEX IF NOT EXISTS "harvest_cart_items_cartId_idx" ON "harvest_cart_items"("cartId");
CREATE UNIQUE INDEX IF NOT EXISTS "harvest_orders_orderNumber_key" ON "harvest_orders"("orderNumber");
CREATE INDEX IF NOT EXISTS "harvest_orders_userId_idx" ON "harvest_orders"("userId");
CREATE INDEX IF NOT EXISTS "harvest_orders_status_idx" ON "harvest_orders"("status");
CREATE INDEX IF NOT EXISTS "harvest_order_items_orderId_idx" ON "harvest_order_items"("orderId");
CREATE INDEX IF NOT EXISTS "harvest_order_status_history_orderId_idx" ON "harvest_order_status_history"("orderId");
CREATE UNIQUE INDEX IF NOT EXISTS "harvest_payments_orderId_key" ON "harvest_payments"("orderId");
CREATE UNIQUE INDEX IF NOT EXISTS "harvest_payments_razorpayOrderId_key" ON "harvest_payments"("razorpayOrderId");
CREATE INDEX IF NOT EXISTS "harvest_payments_userId_idx" ON "harvest_payments"("userId");
CREATE INDEX IF NOT EXISTS "harvest_payments_razorpayOrderId_idx" ON "harvest_payments"("razorpayOrderId");

-- Foreign keys (wrapped so re-running never fails on an existing constraint)
DO $$ BEGIN
  ALTER TABLE "harvest_listings" ADD CONSTRAINT "harvest_listings_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "harvest_images" ADD CONSTRAINT "harvest_images_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "harvest_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "harvest_carts" ADD CONSTRAINT "harvest_carts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "harvest_cart_items" ADD CONSTRAINT "harvest_cart_items_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "harvest_carts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "harvest_cart_items" ADD CONSTRAINT "harvest_cart_items_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "harvest_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "harvest_orders" ADD CONSTRAINT "harvest_orders_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "harvest_orders" ADD CONSTRAINT "harvest_orders_addressId_fkey" FOREIGN KEY ("addressId") REFERENCES "addresses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "harvest_order_items" ADD CONSTRAINT "harvest_order_items_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "harvest_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "harvest_order_items" ADD CONSTRAINT "harvest_order_items_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "harvest_listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "harvest_order_status_history" ADD CONSTRAINT "harvest_order_status_history_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "harvest_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "harvest_order_status_history" ADD CONSTRAINT "harvest_order_status_history_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "harvest_payments" ADD CONSTRAINT "harvest_payments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "harvest_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "harvest_payments" ADD CONSTRAINT "harvest_payments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
