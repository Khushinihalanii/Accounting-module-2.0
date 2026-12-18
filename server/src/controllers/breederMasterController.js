import * as breederMasterService from '../services/breederMasterService.js';
import * as breederBreedImportService from '../services/breederBreedImportService.js';
import * as breederDashboardService from '../services/breederDashboardService.js';
import * as breederBreedCurveService from '../services/breederBreedCurveService.js';
import { successResponse, errorResponse } from '../utils/response.js';

function handleControllerError(res, err, next) {
  if (err?.statusCode) {
    return errorResponse(res, err.message, err.code || 'BREEDER_ERROR', err.statusCode, err.details || null);
  }
  if (err?.code === 11000) {
    const duplicateKey = Object.keys(err.keyPattern || {})[0] || 'record';
    return errorResponse(res, `Duplicate ${duplicateKey} already exists.`, 'DUPLICATE_KEY', 409);
  }
  if (err?.name === 'ValidationError') {
    const firstMsg = Object.values(err.errors || {})[0]?.message || err.message;
    return errorResponse(res, firstMsg, 'VALIDATION_ERROR', 400);
  }
  return next(err);
}

export async function getHomeDashboard(req, res, next) {
  try {
    const data = await breederDashboardService.getBreederHomeDashboard(req.params.companyId, {
      date: req.query.date,
      rangeDays: req.query.rangeDays,
    });
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Lookup Masters for Breeder Dropdowns ---

export async function getLookupMasters(req, res, next) {
  try {
    const data = await breederMasterService.getBreederLookupMasters(req.params.companyId);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Singleton Global Breeder Unit ---

export async function getUnitConfig(req, res, next) {
  try {
    const data = await breederMasterService.getOrInitSingletonUnitConfig(req.params.companyId, req.user?._id);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateUnitConfig(req, res, next) {
  try {
    const data = await breederMasterService.updateSingletonUnitConfig(req.params.companyId, req.body, req.user?._id);
    return successResponse(res, data, 'Breeder Unit configuration updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Breeds ---

export async function previewBreedCode(req, res, next) {
  try {
    const data = await breederMasterService.getNextBreedCode(req.params.companyId);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listBreeds(req, res, next) {
  try {
    const data = await breederMasterService.listBreeds(req.params.companyId, req.query);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getBreed(req, res, next) {
  try {
    const data = await breederMasterService.getBreedById(req.params.companyId, req.params.id);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createBreed(req, res, next) {
  try {
    const data = await breederMasterService.createBreed(req.params.companyId, req.body, req.user?._id);
    return successResponse(res, data, 'Breed created successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function previewBulkImportBreeds(req, res, next) {
  try {
    const { rows, hasBreedCodeColumn } = req.body || {};
    const data = await breederBreedImportService.previewBulkImportBreeds(
      req.params.companyId,
      rows,
      { hasBreedCodeColumn: Boolean(hasBreedCodeColumn) }
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function bulkImportBreeds(req, res, next) {
  try {
    const { rows, hasBreedCodeColumn, rejectIfAnyInvalid } = req.body || {};
    const data = await breederBreedImportService.executeBulkImportBreeds(
      req.params.companyId,
      rows,
      req.user?._id,
      {
        hasBreedCodeColumn: Boolean(hasBreedCodeColumn),
        rejectIfAnyInvalid: Boolean(rejectIfAnyInvalid),
      }
    );
    return successResponse(
      res,
      data,
      `Successfully imported ${data.importedCount} breed(s).`,
      201
    );
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateBreed(req, res, next) {
  try {
    const data = await breederMasterService.updateBreed(req.params.companyId, req.params.id, req.body, req.user?._id);
    return successResponse(res, data, 'Breed updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteBreed(req, res, next) {
  try {
    const data = await breederMasterService.deleteBreed(req.params.companyId, req.params.id, req.user?._id);
    return successResponse(res, data, 'Breed deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Sheds ---

export async function previewShedCode(req, res, next) {
  try {
    const data = await breederMasterService.getNextShedCode(req.params.companyId);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listSheds(req, res, next) {
  try {
    const data = await breederMasterService.listSheds(req.params.companyId, req.query);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getShed(req, res, next) {
  try {
    const data = await breederMasterService.getShedById(req.params.companyId, req.params.id);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createShed(req, res, next) {
  try {
    const data = await breederMasterService.createShed(req.params.companyId, req.body, req.user?._id);
    return successResponse(res, data, 'Breeder shed created successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateShed(req, res, next) {
  try {
    const data = await breederMasterService.updateShed(req.params.companyId, req.params.id, req.body, req.user?._id);
    return successResponse(res, data, 'Breeder shed updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deactivateShed(req, res, next) {
  try {
    const data = await breederMasterService.deactivateShed(req.params.companyId, req.params.id, req.user?._id);
    return successResponse(res, data, 'Breeder-Shed Master record deactivated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteShed(req, res, next) {
  try {
    const data = await breederMasterService.deleteShed(req.params.companyId, req.params.id, req.user?._id, {
      scopedBranchId: req.branchId || null,
    });
    return successResponse(res, data, 'Shed deleted successfully.');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Breeder-Flock / Batch Master ---

export async function previewFlockCode(req, res, next) {
  try {
    const data = await breederMasterService.getNextFlockCode(req.params.companyId);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listFlocks(req, res, next) {
  try {
    const data = await breederMasterService.listFlocks(req.params.companyId, req.query);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getFlock(req, res, next) {
  try {
    const data = await breederMasterService.getFlockById(req.params.companyId, req.params.id);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createFlock(req, res, next) {
  try {
    const data = await breederMasterService.createFlock(req.params.companyId, req.body, req.user?._id);
    return successResponse(res, data, 'Breeder-Flock / Batch Master record created successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateFlock(req, res, next) {
  try {
    const data = await breederMasterService.updateFlock(req.params.companyId, req.params.id, req.body, req.user?._id);
    return successResponse(res, data, 'Breeder-Flock / Batch Master record updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function closeFlock(req, res, next) {
  try {
    const data = await breederMasterService.closeFlock(req.params.companyId, req.params.id, req.body, req.user?._id);
    return successResponse(res, data, 'Breeder-Flock / Batch Master record closed successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function transitionFlockStage(req, res, next) {
  try {
    const data = await breederMasterService.transitionFlockStage(
      req.params.companyId,
      req.params.id,
      req.body,
      req.user?._id
    );
    return successResponse(res, data, 'Flock bird stage transitioned successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteFlock(req, res, next) {
  try {
    const data = await breederMasterService.deleteFlock(req.params.companyId, req.params.id, req.user?._id, {
      scopedBranchId: req.branchId || null,
    });
    return successResponse(res, data, 'Breeder-Flock / Batch Master record deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Breeder-Breed Standard Curve Master ---

export async function previewBreedStandardCurveCode(req, res, next) {
  try {
    const data = await breederBreedCurveService.getNextCurveCode(req.params.companyId);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listBreedStandardCurves(req, res, next) {
  try {
    const data = await breederBreedCurveService.listBreedStandardCurves(req.params.companyId, req.query);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getBreedStandardCurve(req, res, next) {
  try {
    const data = await breederBreedCurveService.getBreedStandardCurveById(req.params.companyId, req.params.id);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createBreedStandardCurve(req, res, next) {
  try {
    const data = await breederBreedCurveService.createBreedStandardCurve(req.params.companyId, req.body, req.user?._id);
    return successResponse(res, data, 'Breeder-Breed Standard Curve Master record created successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createBreedStandardCurvesBulk(req, res, next) {
  try {
    const data = await breederBreedCurveService.createBreedStandardCurvesBulk(req.params.companyId, req.body, req.user?._id);
    return successResponse(res, data, `${data.createdCount} Breeder-Breed Standard Curve Master record(s) created successfully`, 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateBreedStandardCurve(req, res, next) {
  try {
    const data = await breederBreedCurveService.updateBreedStandardCurve(
      req.params.companyId,
      req.params.id,
      req.body,
      req.user?._id
    );
    return successResponse(res, data, 'Breeder-Breed Standard Curve Master record updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteBreedStandardCurve(req, res, next) {
  try {
    const data = await breederBreedCurveService.deleteBreedStandardCurve(
      req.params.companyId,
      req.params.id,
      req.user?._id
    );
    return successResponse(res, data, 'Breeder-Breed Standard Curve Master record deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}
