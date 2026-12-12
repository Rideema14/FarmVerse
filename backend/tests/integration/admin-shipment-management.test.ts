import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../../src/config/prisma';
import { submitShipment } from '../../src/modules/order/shipment.service';
import { getOrderAdminDetail, listAllOrders } from '../../src/modules/admin/admin.service';
import { updateStatus } from '../../src/modules/order/order.service';
import { createUser, createCategory, createProduct, createAddress, createOrder, cleanup } from '../helpers/fixtures';

const orderIds: string[] = [];
const productIds: string[] = [];
const categoryIds: string[] = [];
const userIds: string[] = [];

after(async () => {
  await cleanup({ orderIds, productIds, categoryIds, userIds });
  await prisma.$disconnect();
});

async function setupOrder() {
  const buyer = await createUser('BUYER');
  const seller = await createUser('SELLER');
  const admin = await createUser('ADMIN');
  const category = await createCategory();
  const product = await createProduct(seller.id, category.id);
  const address = await createAddress(buyer.id);
  const order = await createOrder(buyer.id, address.id, product, { status: 'PENDING', paid: true });

  userIds.push(buyer.id, seller.id, admin.id);
  categoryIds.push(category.id);
  productIds.push(product.id);
  orderIds.push(order.id);

  return { buyer, seller, admin, product, order };
}

describe('admin order management', () => {
  it('lists submitted shipments and exposes details while order status is managed manually', async () => {
    const { seller, admin, order } = await setupOrder();
    await submitShipment(order.id, seller, { carrierCode: 'DTDC', awb: 'DTDC7778889990' });

    const { items, meta } = await listAllOrders({ search: 'DTDC7778889990' });
    assert.equal(items.length, 1);
    assert.equal(items[0].shipment?.awb, 'DTDC7778889990');
    assert.equal(items[0].orderNumber, order.orderNumber);
    assert.equal(items[0].sellers.some((entry) => entry.id === seller.id), true);
    assert.equal(meta.totalItems, 1);

    const updated = await updateStatus(order.id, admin, { status: 'OUT_FOR_DELIVERY', note: 'Courier handoff confirmed.' });
    assert.equal(updated.status, 'OUT_FOR_DELIVERY');

    const detail = await getOrderAdminDetail(order.id);
    assert.equal(detail.order.shipment?.awb, 'DTDC7778889990');
    assert.equal(detail.order.status, 'OUT_FOR_DELIVERY');
    assert.ok(detail.auditLog.some((entry) => entry.action === 'SELLER_SUBMITTED_AWB'));
    assert.ok(detail.auditLog.some((entry) => entry.action === 'ADMIN_OVERRODE_ORDER_STATUS'));
  });
});
