import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ORDER_STATUS_TRANSITIONS } from '../../src/modules/order/shipment.constants';

describe('ORDER_STATUS_TRANSITIONS — manual fulfillment workflow', () => {
  it('allows shipment submission to move a pre-shipment order directly to SHIPPED', () => {
    assert.ok(ORDER_STATUS_TRANSITIONS.PENDING.includes('SHIPPED'));
    assert.ok(ORDER_STATUS_TRANSITIONS.CONFIRMED.includes('SHIPPED'));
    assert.ok(ORDER_STATUS_TRANSITIONS.PROCESSING.includes('SHIPPED'));
  });

  it('allows valid manual fulfillment transitions', () => {
    assert.ok(ORDER_STATUS_TRANSITIONS.SHIPPED.includes('OUT_FOR_DELIVERY'));
    assert.ok(ORDER_STATUS_TRANSITIONS.SHIPPED.includes('DELIVERED'));
    assert.ok(ORDER_STATUS_TRANSITIONS.OUT_FOR_DELIVERY.includes('DELIVERED'));
    assert.ok(ORDER_STATUS_TRANSITIONS.DELIVERY_FAILED.includes('OUT_FOR_DELIVERY'));
  });

  it('rejects invalid backward transitions', () => {
    assert.ok(!ORDER_STATUS_TRANSITIONS.SHIPPED.includes('PENDING'));
    assert.ok(!ORDER_STATUS_TRANSITIONS.DELIVERED.includes('SHIPPED'));
    assert.ok(!ORDER_STATUS_TRANSITIONS.DELIVERED.includes('PROCESSING'));
  });

  it('allows DISPUTED only from DELIVERED and keeps dispute resolution transitions explicit', () => {
    assert.ok(ORDER_STATUS_TRANSITIONS.DELIVERED.includes('DISPUTED'));
    for (const [from, to] of Object.entries(ORDER_STATUS_TRANSITIONS)) {
      if (from !== 'DELIVERED') {
        assert.ok(!to.includes('DISPUTED'), `${from} must not transition to DISPUTED`);
      }
    }

    assert.deepEqual(ORDER_STATUS_TRANSITIONS.DISPUTED, ['DELIVERED', 'RETURNED']);
  });

  it('has no outgoing transitions from terminal order statuses', () => {
    assert.deepEqual(ORDER_STATUS_TRANSITIONS.CANCELLED, []);
    assert.deepEqual(ORDER_STATUS_TRANSITIONS.RETURNED, []);
  });
});
