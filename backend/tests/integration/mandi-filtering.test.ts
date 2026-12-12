import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import prisma from '../../src/config/prisma';
import ApiError from '../../src/common/utils/ApiError';
import { listMandis } from '../../src/modules/mandi/mandi.service';

const mandiIds: string[] = [];

after(async () => {
  if (mandiIds.length > 0) {
    await prisma.mandi.deleteMany({ where: { id: { in: mandiIds } } });
  }
  await prisma.$disconnect();
});

describe('Mandi state and district filtering', () => {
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
