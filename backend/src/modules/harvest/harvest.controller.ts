import * as harvestService from './harvest.service';
import ApiResponse from '../../common/utils/ApiResponse';
import ApiError from '../../common/utils/ApiError';
import asyncHandler from '../../common/middlewares/asyncHandler';

export const list = asyncHandler(async (req, res) => {
  const { items, meta } = await harvestService.listHarvest(req.query as any);
  ApiResponse.paginated(res, items, meta);
});

export const listMine = asyncHandler(async (req, res) => {
  if (!req.user) throw ApiError.unauthorized('Authentication required.');
  const { items, meta } = await harvestService.listMyHarvest(req.user, req.query as any);
  ApiResponse.paginated(res, items, meta);
});

export const getOne = asyncHandler(async (req, res) => {
  ApiResponse.ok(res, await harvestService.getHarvestBySlug(req.params.slug));
});

export const getMineById = asyncHandler(async (req, res) => {
  if (!req.user) throw ApiError.unauthorized('Authentication required.');
  ApiResponse.ok(res, await harvestService.getHarvestForOwner(req.params.id, req.user));
});

export const create = asyncHandler(async (req, res) => {
  if (!req.user) throw ApiError.unauthorized('Authentication required.');
  ApiResponse.created(res, await harvestService.createHarvestListing(req.user, req.body), 'Crop listed.');
});

export const update = asyncHandler(async (req, res) => {
  if (!req.user) throw ApiError.unauthorized('Authentication required.');
  ApiResponse.ok(res, await harvestService.updateHarvestListing(req.params.id, req.user, req.body), 'Listing updated.');
});

export const adjust = asyncHandler(async (req, res) => {
  if (!req.user) throw ApiError.unauthorized('Authentication required.');
  ApiResponse.ok(res, await harvestService.adjustHarvestListing(req.params.id, req.user, req.body), 'Listing adjusted.');
});

export const remove = asyncHandler(async (req, res) => {
  if (!req.user) throw ApiError.unauthorized('Authentication required.');
  const result = await harvestService.deleteHarvestListing(req.params.id, req.user);
  ApiResponse.ok(
    res,
    result,
    result.paused ? 'Listing has past orders, so it was paused instead of deleted.' : 'Listing deleted.'
  );
});

export const addImages = asyncHandler(async (req, res) => {
  if (!req.user) throw ApiError.unauthorized('Authentication required.');
  const files = req.files as Express.Multer.File[] | undefined;
  if (!files || files.length === 0) throw ApiError.badRequest('No image files uploaded. Use the "images" field.');
  ApiResponse.created(res, await harvestService.addHarvestImages(req.params.id, req.user, files), 'Images uploaded.');
});

export const removeImage = asyncHandler(async (req, res) => {
  if (!req.user) throw ApiError.unauthorized('Authentication required.');
  await harvestService.removeHarvestImage(req.params.id, req.params.imageId, req.user);
  ApiResponse.noContent(res);
});
