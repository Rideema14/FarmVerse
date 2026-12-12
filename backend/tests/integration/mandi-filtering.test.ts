import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../../src/config/prisma';
import ApiError from '../../src/common/utils/ApiError';
import { env } from '../../src/config/env';
import { listMandis } from '../../src/modules/mandi/mandi.service';
import { listPrices } from '../../src/modules/mandi/price.service';

const mandiIds: string[] = [];

after(async () => {
  if (mandiIds.length > 0) {
    await prisma.mandi.deleteMany({ where: { id: { in: mandiIds } } });
  }
  await prisma.$disconnect();
});

describe('Mandi state and district filtering', () => {
  it('reads prices only from the database, even when upstream credentials are configured', async () => {
    const previousApiKey = env.dataGovIn.apiKey;
    const previousResourceId = env.dataGovIn.resourceId;
    const previousFetch = globalThis.fetch;
    let upstreamRequests = 0;
    env.dataGovIn.apiKey = 'test-api-key';
    env.dataGovIn.resourceId = 'test-resource-id';
    globalThis.fetch = async () => {
      upstreamRequests += 1;
      throw new Error('Unexpected upstream request');
    };

    try {
      const result = await listPrices({ state: 'No matching state', district: 'No matching district' });
      assert.equal(result.items.length, 0);
      assert.equal(upstreamRequests, 0);
    } finally {
      env.dataGovIn.apiKey = previousApiKey;
      env.dataGovIn.resourceId = previousResourceId;
      globalThis.fetch = previousFetch;
    }
  });

  it('rejects a district that belongs to another selected state', async () => {
    const mandi = await prisma.mandi.create({
      data: {
        name: `Filter test ${Date.now()}`,
        state: 'Kerala',
        district: 'Pathanamthitta',
      },
    });
    mandiIds.push(mandi.id);

    await assert.rejects(
      () => listMandis({ state: 'Jharkhand', district: 'Pathanamthitta' }),
      (error: unknown) => error instanceof ApiError && error.statusCode === 400,
    );

    const keralaMandis = await listMandis({ state: 'Kerala', district: 'Pathanamthitta' });
    assert.ok(keralaMandis.items.some((item) => item.id === mandi.id));
  });
});
