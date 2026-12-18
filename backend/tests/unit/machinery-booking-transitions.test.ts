import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MACHINERY_BOOKING_TRANSITIONS } from '../../src/modules/machinery/machinery.validation';

describe('MACHINERY_BOOKING_TRANSITIONS', () => {
  it('lets an owner accept or reject a pending booking', () => {
    assert.deepEqual(MACHINERY_BOOKING_TRANSITIONS.PENDING, ['CONFIRMED', 'REJECTED']);
  });

  it('requires active service before completion and keeps terminal states closed', () => {
    assert.deepEqual(MACHINERY_BOOKING_TRANSITIONS.CONFIRMED, ['ACTIVE', 'CANCELLED']);
    assert.deepEqual(MACHINERY_BOOKING_TRANSITIONS.ACTIVE, ['COMPLETED']);
    assert.deepEqual(MACHINERY_BOOKING_TRANSITIONS.REJECTED, []);
    assert.deepEqual(MACHINERY_BOOKING_TRANSITIONS.COMPLETED, []);
    assert.deepEqual(MACHINERY_BOOKING_TRANSITIONS.CANCELLED, []);
  });
});
