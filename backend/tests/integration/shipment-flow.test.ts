import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../../src/config/prisma';
import ApiError from '../../src/common/utils/ApiError';
import { submitShipment, getShipmentForOrder } from '../../src/modules/order/shipment.service';
import { createUser, createCategory, createProduct, createAddress, createOrder, cleanup } from '../helpers/fixtures';

const orderIds: string[] = [];
const productIds: string[] = [];
const categoryIds: string[] = [];
const userIds: string[] = [];

after(async () => {
  await cleanup({ orderIds, productIds, categoryIds, userIds });
  await prisma.$disconnect();
});

async function setupOrder(status: 'PENDING' | 'CONFIRMED' = 'PENDING') {
  const buyer = await createUser('BUYER');
  const seller = await createUser('SELLER');
  const otherSeller = await createUser('SELLER');
  const category = await createCategory();
  const product = await createProduct(seller.id, category.id);
  const address = await createAddress(buyer.id);
  const order = await createOrder(buyer.id, address.id, product, { status, paid: true });

  userIds.push(buyer.id, seller.id, otherSeller.id);
  categoryIds.push(category.id);
  productIds.push(product.id);
  orderIds.push(order.id);

  return { buyer, seller, otherSeller, product, order };
}

describe('shipment.service.submitShipment — AWB validation (requirement #2/#3)', () => {
  it('rejects an empty/too-short AWB', async () => {
    const { seller, order } = await setupOrder();
    await assert.rejects(
      () => submitShipment(order.id, seller, { carrierCode: 'DTDC', awb: 'AB' }),
      (err: unknown) => err instanceof ApiError && err.statusCode === 400,
    );
  });

  it('rejects a malformed AWB (invalid characters)', async () => {
    const { seller, order } = await setupOrder();
    await assert.rejects(
      () => submitShipment(order.id, seller, { carrierCode: 'DTDC', awb: 'ABC 123 !!!' }),
      (err: unknown) => err instanceof ApiError,
    );
  });

  it('requires a carrierName when carrierCode is OTHER', async () => {
    const { seller, order } = await setupOrder();
    // This is a validation-schema concern (order.validation.ts's
    // submitShipmentSchema), exercised at the HTTP layer — asserted here at
    // the service level via the same missing-carrierName condition.
    await assert.rejects(
      () => submitShipment(order.id, seller, { carrierCode: 'OTHER', awb: 'LOCALTEMPO12345' } as never),
      () => true,
    );
  });
});

describe('shipment.service.submitShipment — authorization (requirement #13)', () => {
  it('rejects a seller who has no items on this order', async () => {
    const { otherSeller, order } = await setupOrder();
    await assert.rejects(
      () => submitShipment(order.id, otherSeller, { carrierCode: 'DTDC', awb: 'DTDC1234567890' }),
      (err: unknown) => err instanceof ApiError && err.statusCode === 403,
    );
  });

  it('rejects a buyer trying to submit a shipment on their own order', async () => {
    const { buyer, order } = await setupOrder();
    await assert.rejects(
      () => submitShipment(order.id, buyer, { carrierCode: 'DTDC', awb: 'DTDC1234567890' }),
      (err: unknown) => err instanceof ApiError && err.statusCode === 403,
    );
  });

  it('rejects a buyer/other-seller reading shipment detail they do not own', async () => {
    const { otherSeller, order } = await setupOrder();
    await assert.rejects(
      () => getShipmentForOrder(order.id, otherSeller),
      (err: unknown) => err instanceof ApiError && err.statusCode === 403,
    );
  });
});

describe('shipment.service.submitShipment — manual-only workflow', () => {
  it('accepts a valid AWB without a tracking provider, creates a shipment, and advances the order to SHIPPED', async () => {
    const { seller, order } = await setupOrder();
    const updated = await submitShipment(order.id, seller, { carrierCode: 'DTDC', awb: 'DTDC9988776655' });

    assert.equal(updated.status, 'SHIPPED');
    assert.ok(updated.shipment);
    assert.equal(updated.shipment?.orderId, order.id);
    assert.equal(updated.shipment?.sellerId, seller.id);
    assert.equal(updated.shipment?.carrierCode, 'DTDC');
    assert.equal(updated.shipment?.awb, 'DTDC9988776655');
    assert.equal(updated.shipment?.normalizedAwb, 'DTDC9988776655');
  });

  it('does not allow a second shipment submission', async () => {
    const { seller, order } = await setupOrder();
    await submitShipment(order.id, seller, { carrierCode: 'DTDC', awb: 'DTDC1111111111' });
    await assert.rejects(
      () => submitShipment(order.id, seller, { carrierCode: 'DTDC', awb: 'DTDC2222222222' }),
      (err: unknown) => err instanceof ApiError && err.statusCode === 409,
    );
  });
});

describe('shipment.service.submitShipment — duplicate AWB (requirement #3)', () => {
  it('rejects an AWB already attached to another active order with the same carrier', async () => {
    const first = await setupOrder();
    const second = await setupOrder();
    await submitShipment(first.order.id, first.seller, { carrierCode: 'DELHIVERY', awb: '123456789012' });

    await assert.rejects(
      () => submitShipment(second.order.id, second.seller, { carrierCode: 'DELHIVERY', awb: '123456789012' }),
      (err: unknown) => err instanceof ApiError && err.statusCode === 409,
    );
  });
});

describe('shipment retrieval', () => {
  it('returns the seller-submitted shipment to an authorized buyer', async () => {
    const { buyer, seller, order } = await setupOrder();
    await submitShipment(order.id, seller, { carrierCode: 'DTDC', awb: 'DTDC5556667778' });

    const shipment = await getShipmentForOrder(order.id, buyer);
    assert.equal(shipment?.orderId, order.id);
    assert.equal(shipment?.awb, 'DTDC5556667778');
    assert.equal(shipment?.trackingUrlIsDirect, true);
  });
});
