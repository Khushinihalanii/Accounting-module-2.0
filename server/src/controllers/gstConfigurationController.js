import * as gstConfigurationService from '../services/gstConfigurationService.js';

export async function listGstConfigurations(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const result = await gstConfigurationService.listGstConfigurations(companyId, req.query);
    res.json({
      success: true,
      data: {
        gstConfigurations: result.gstConfigurations,
        stats: result.stats,
        total: result.total,
      },
      stats: result.stats,
      total: result.total,
    });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function getGstConfigurationById(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const config = await gstConfigurationService.getGstConfigurationById(companyId, req.params.id);
    res.json({ success: true, data: config });
  } catch (err) {
    res.status(404).json({ success: false, error: { message: err.message } });
  }
}

export async function getNextTaxCode(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const code = await gstConfigurationService.allocateNextTaxCode(companyId);
    res.json({ success: true, data: { nextCode: code } });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function createGstConfiguration(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const config = await gstConfigurationService.createGstConfiguration(companyId, req.body, req.user?._id);
    res.status(201).json({ success: true, data: config, message: 'GST configuration created successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function updateGstConfiguration(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const config = await gstConfigurationService.updateGstConfiguration(companyId, req.params.id, req.body, req.user?._id);
    res.json({ success: true, data: config, message: 'GST configuration updated successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function toggleGstConfigurationStatus(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const config = await gstConfigurationService.toggleGstConfigurationStatus(
      companyId,
      req.params.id,
      req.body.status,
      req.user?._id
    );
    res.json({ success: true, data: config, message: `Status updated to ${config.status}.` });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function deleteGstConfiguration(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const result = await gstConfigurationService.deleteGstConfiguration(companyId, req.params.id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}
