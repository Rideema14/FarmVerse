import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  matchesMandiMarketName,
  normalizeMandiPrices,
} from '../../src/modules/mandi/price-normalization';

describe('normalizeMandiPrices', () => {
  it('parses government field aliases and thousands separators', () => {
    assert.deepEqual(
      normalizeMandiPrices({
        Min_Price: '0',
        min_price: '1,250',
        Max_x0020_Price: '2,500',
        Modal_Price: '2,000',
      }),
      { minPrice: 1250, maxPrice: 2500, modalPrice: 2000 },
    );
  });

  describe('matchesMandiMarketName', () => {
    it('matches market labels despite common APMC and F&V suffix formatting', () => {
      assert.equal(matchesMandiMarketName('Jabalpur APMC', 'Jabalpur(F&V) APMC'), true);
      assert.equal(matchesMandiMarketName('Sihora', 'Sihora APMC'), true);
      assert.equal(matchesMandiMarketName('Shahpura', 'Shahpura(Jabalpur) APMC'), true);
    });
  });

  it('rejects missing or blank prices instead of converting them to zero', () => {
    assert.equal(
      normalizeMandiPrices({
        Min_Price: '',
        Max_Price: '0',
        Modal_Price: '0',
      }),
      null,
    );
    assert.equal(normalizeMandiPrices({}), null);
  });

  it('rejects records with a zero modal price', () => {
    assert.equal(
      normalizeMandiPrices({
        Min_Price: '10',
        Max_Price: '20',
        Modal_Price: '0',
      }),
      null,
    );
  });
});
