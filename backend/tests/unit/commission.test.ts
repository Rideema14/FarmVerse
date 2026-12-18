import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { splitSellerAmount } from '../../src/common/utils/commission';

describe('splitSellerAmount', () => {
  it('deducts the 20% platform commission from the product amount', () => {
    assert.deepEqual(splitSellerAmount(10_000), { sellerAmount: 8_000, commissionAmount: 2_000 });
  });

  it('rounds commission to cents and assigns the remainder to the seller', () => {
    assert.deepEqual(splitSellerAmount(12.35), { sellerAmount: 9.88, commissionAmount: 2.47 });
  });
});
