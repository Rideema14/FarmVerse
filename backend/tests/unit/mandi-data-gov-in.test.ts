import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DataGovInHttpError,
  InvalidDataGovInResponseError,
  describeDataGovInError,
  parseDataGovInRecords,
} from '../../src/modules/mandi/dataGovIn';

describe('data.gov.in response and error handling', () => {
  it('accepts a response containing records', () => {
    assert.deepEqual(parseDataGovInRecords({ records: [{ Commodity: 'Rice' }] }), [{ Commodity: 'Rice' }]);
  });

  it('rejects malformed response shapes', () => {
    assert.throws(() => parseDataGovInRecords({ message: 'not an API response' }), InvalidDataGovInResponseError);
    assert.throws(() => parseDataGovInRecords({ records: [null] }), InvalidDataGovInResponseError);
  });

  it('distinguishes upstream authentication failures', () => {
    assert.equal(describeDataGovInError(new DataGovInHttpError(401)), 'authentication/authorization rejected (HTTP 401)');
    assert.equal(describeDataGovInError(new DataGovInHttpError(403)), 'authentication/authorization rejected (HTTP 403)');
  });

  it('distinguishes refused connections and timeouts', () => {
    const refused = new TypeError('fetch failed', {
      cause: Object.assign(new Error('connect failed'), { code: 'ECONNREFUSED' }),
    });
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    assert.equal(describeDataGovInError(refused), 'connection refused (ECONNREFUSED)');
    assert.equal(describeDataGovInError(timeout), 'request timed out');
  });

  it('does not expose raw error messages', () => {
    assert.equal(describeDataGovInError(new Error('request https://api.data.gov.in/?api-key=secret failed')), 'request failed');
  });
});
