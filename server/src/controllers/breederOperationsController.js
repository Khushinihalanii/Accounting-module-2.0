import * as breederDailyLogService from '../services/breederDailyLogService.js';
import * as breederFeedDetailService from '../services/breederFeedDetailService.js';
import * as breederEggGradingService from '../services/breederEggGradingService.js';
import * as breederVaccinationService from '../services/breederVaccinationService.js';
import * as breederDispatchService from '../services/breederDispatchService.js';
import * as breederReportService from '../services/breederReportService.js';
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

// --- Daily Shed Performance Entry ---

export async function listDailyLogFlockOptions(req, res, next) {
  try {
    const data = await breederDailyLogService.listFlockOptionsForDailyLog(req.params.companyId, {
      shedId: req.query.shedId || req.query.shed_id,
      branchId: req.branchId || req.query.branchId,
    });
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getDailyLogOpeningCounts(req, res, next) {
  try {
    const data = await breederDailyLogService.getOpeningBirdCounts(req.params.companyId, {
      shedId: req.query.shedId,
      flockId: req.query.flockId,
      logDate: req.query.logDate,
    });
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listDailyLogs(req, res, next) {
  try {
    const data = await breederDailyLogService.listDailyLogs(req.params.companyId, {
      ...req.query,
      branchId: req.branchId || req.query.branchId,
    });
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getDailyLog(req, res, next) {
  try {
    const data = await breederDailyLogService.getDailyLogById(
      req.params.companyId,
      req.params.id,
      req.branchId || null
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createDailyLog(req, res, next) {
  try {
    const data = await breederDailyLogService.createDailyLog(
      req.params.companyId,
      req.body,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Daily shed performance draft saved successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateDailyLog(req, res, next) {
  try {
    const data = await breederDailyLogService.updateDailyLog(
      req.params.companyId,
      req.params.id,
      req.body,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Daily shed performance draft updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function submitDailyLog(req, res, next) {
  try {
    const data = await breederDailyLogService.submitDailyLog(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Daily shed performance entry submitted for approval');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function approveDailyLog(req, res, next) {
  try {
    const data = await breederDailyLogService.approveDailyLog(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Daily shed performance entry approved successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteDailyLog(req, res, next) {
  try {
    const data = await breederDailyLogService.deleteDailyLog(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Daily shed performance draft deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Shed Daily Feed Detail ---

export async function listFeedMasterOptions(req, res, next) {
  try {
    const data = await breederFeedDetailService.listFeedMasterOptions(req.params.companyId, {
      branchId: req.branchId || req.query.branchId,
    });
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listFeedDetails(req, res, next) {
  try {
    const data = await breederFeedDetailService.listFeedDetails(req.params.companyId, {
      ...req.query,
      branchId: req.branchId || req.query.branchId,
    });
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getFeedDetail(req, res, next) {
  try {
    const data = await breederFeedDetailService.getFeedDetailById(
      req.params.companyId,
      req.params.id,
      req.branchId || null
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createFeedDetail(req, res, next) {
  try {
    const data = await breederFeedDetailService.createFeedDetail(
      req.params.companyId,
      req.body,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Shed daily feed detail draft saved successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createFeedDetailsBatch(req, res, next) {
  try {
    const data = await breederFeedDetailService.createFeedDetailsBatch(
      req.params.companyId,
      req.body,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, `${data.count} shed daily feed detail draft(s) saved successfully`, 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateFeedDetail(req, res, next) {
  try {
    const data = await breederFeedDetailService.updateFeedDetail(
      req.params.companyId,
      req.params.id,
      req.body,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Shed daily feed detail draft updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function submitFeedDetail(req, res, next) {
  try {
    const data = await breederFeedDetailService.submitFeedDetail(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Shed daily feed detail submitted for approval');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function approveFeedDetail(req, res, next) {
  try {
    const data = await breederFeedDetailService.approveFeedDetail(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Shed daily feed detail approved successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteFeedDetail(req, res, next) {
  try {
    const data = await breederFeedDetailService.deleteFeedDetail(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Shed daily feed detail draft deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Daily Egg Grading ---

export async function listEggGradingDailyLogOptions(req, res, next) {
  try {
    const data = await breederEggGradingService.listDailyLogOptionsForGrading(req.params.companyId, {
      branchId: req.branchId || req.query.branchId,
    });
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listEggGradings(req, res, next) {
  try {
    const data = await breederEggGradingService.listEggGradings(req.params.companyId, {
      ...req.query,
      branchId: req.branchId || req.query.branchId,
    });
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getEggGrading(req, res, next) {
  try {
    const data = await breederEggGradingService.getEggGradingById(
      req.params.companyId,
      req.params.id,
      req.branchId || null
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createEggGrading(req, res, next) {
  try {
    const data = await breederEggGradingService.createEggGrading(
      req.params.companyId,
      req.body,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Daily egg grading draft saved successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateEggGrading(req, res, next) {
  try {
    const data = await breederEggGradingService.updateEggGrading(
      req.params.companyId,
      req.params.id,
      req.body,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Daily egg grading draft updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function submitEggGrading(req, res, next) {
  try {
    const data = await breederEggGradingService.submitEggGrading(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Daily egg grading submitted for approval');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function approveEggGrading(req, res, next) {
  try {
    const data = await breederEggGradingService.approveEggGrading(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Daily egg grading approved successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteEggGrading(req, res, next) {
  try {
    const data = await breederEggGradingService.deleteEggGrading(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Daily egg grading draft deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Vaccination / Medicine Log ---

export async function listVaccinationFlockOptions(req, res, next) {
  try {
    const data = await breederVaccinationService.listFlockOptionsForVaccination(req.params.companyId, {
      branchId: req.branchId || req.query.branchId,
    });
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listVaccinationMedicineOptions(req, res, next) {
  try {
    const data = await breederVaccinationService.listMedicineOptionsForVaccination(req.params.companyId);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listVaccinationUnitOptions(req, res, next) {
  try {
    const data = await breederVaccinationService.listApprovedUnitsForVaccination(req.params.companyId);
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listVaccinationLogs(req, res, next) {
  try {
    const data = await breederVaccinationService.listVaccinationLogs(req.params.companyId, {
      ...req.query,
      branchId: req.branchId || req.query.branchId,
    });
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getVaccinationLog(req, res, next) {
  try {
    const data = await breederVaccinationService.getVaccinationLogById(
      req.params.companyId,
      req.params.id,
      req.branchId || null
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createVaccinationLog(req, res, next) {
  try {
    const data = await breederVaccinationService.createVaccinationLog(
      req.params.companyId,
      req.body,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Vaccination / medicine log draft saved successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateVaccinationLog(req, res, next) {
  try {
    const data = await breederVaccinationService.updateVaccinationLog(
      req.params.companyId,
      req.params.id,
      req.body,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Vaccination / medicine log draft updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function submitVaccinationLog(req, res, next) {
  try {
    const data = await breederVaccinationService.submitVaccinationLog(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Vaccination / medicine log submitted for approval');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function approveVaccinationLog(req, res, next) {
  try {
    const data = await breederVaccinationService.approveVaccinationLog(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Vaccination / medicine log approved successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteVaccinationLog(req, res, next) {
  try {
    const data = await breederVaccinationService.deleteVaccinationLog(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Vaccination / medicine log draft deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Hatching Egg Dispatch ---

export async function listDispatchMasterOptions(req, res, next) {
  try {
    const data = await breederDispatchService.listDispatchMasterOptions(req.params.companyId, {
      branchId: req.branchId || req.query.branchId,
    });
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function listDispatches(req, res, next) {
  try {
    const data = await breederDispatchService.listDispatches(req.params.companyId, {
      ...req.query,
      branchId: req.branchId || req.query.branchId,
    });
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function getDispatch(req, res, next) {
  try {
    const data = await breederDispatchService.getDispatchById(
      req.params.companyId,
      req.params.id,
      req.branchId || null
    );
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function createDispatch(req, res, next) {
  try {
    const data = await breederDispatchService.createDispatch(
      req.params.companyId,
      req.body,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Hatching egg dispatch draft saved successfully', 201);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function updateDispatch(req, res, next) {
  try {
    const data = await breederDispatchService.updateDispatch(
      req.params.companyId,
      req.params.id,
      req.body,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Hatching egg dispatch draft updated successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function submitDispatch(req, res, next) {
  try {
    const data = await breederDispatchService.submitDispatch(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Hatching egg dispatch submitted for approval');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function approveDispatch(req, res, next) {
  try {
    const data = await breederDispatchService.approveDispatch(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Hatching egg dispatch approved successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

export async function deleteDispatch(req, res, next) {
  try {
    const data = await breederDispatchService.deleteDispatch(
      req.params.companyId,
      req.params.id,
      req.user?._id,
      req.branchId || null
    );
    return successResponse(res, data, 'Hatching egg dispatch draft deleted successfully');
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}

// --- Breeder Consolidated Daily / Periodic Reports ---

export async function getConsolidatedBreederReport(req, res, next) {
  try {
    const data = await breederReportService.getConsolidatedBreederReport(req.params.companyId, {
      ...req.query,
      branchId: req.branchId || req.query.branchId,
    });
    return successResponse(res, data);
  } catch (err) {
    return handleControllerError(res, err, next);
  }
}
