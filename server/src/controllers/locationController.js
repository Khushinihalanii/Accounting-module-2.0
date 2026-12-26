import * as locationService from '../services/locationService.js';
import { previewNextCode } from '../services/codeGeneratorService.js';
import Location from '../models/Location.js';

export async function listLocations(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const result = await locationService.listLocations(companyId, req.query);
    res.json({ success: true, data: result.locations, stats: result.stats, total: result.total });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function getLocationById(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const loc = await locationService.getLocationById(companyId, req.params.id);
    res.json({ success: true, data: loc });
  } catch (err) {
    res.status(404).json({ success: false, error: { message: err.message } });
  }
}

export async function getNextLocationCode(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const { code } = await previewNextCode({
      companyId,
      entityType: 'Location',
      entityPrefix: 'LOC',
      padLength: 4,
      model: Location,
      companyField: 'companyId',
      codeField: 'locationCode',
    });
    res.json({ success: true, data: { nextCode: code } });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function createLocation(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const loc = await locationService.createLocation(companyId, req.body, req.user?._id);
    res.status(201).json({ success: true, data: loc, message: 'Location created successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function updateLocation(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const loc = await locationService.updateLocation(companyId, req.params.id, req.body, req.user?._id);
    res.json({ success: true, data: loc, message: 'Location updated successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function toggleLocationStatus(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const loc = await locationService.toggleLocationStatus(
      companyId,
      req.params.id,
      req.body.status,
      req.user?._id
    );
    res.json({ success: true, data: loc, message: `Status updated to ${loc.status}.` });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function deleteLocation(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const result = await locationService.deleteLocation(companyId, req.params.id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}
