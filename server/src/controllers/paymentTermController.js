import * as paymentTermService from '../services/paymentTermService.js';
import { previewNextCode } from '../services/codeGeneratorService.js';
import PaymentTerm from '../models/PaymentTerm.js';

export async function listPaymentTerms(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const result = await paymentTermService.listPaymentTerms(companyId, req.query);
    res.json({ success: true, data: result.paymentTerms, stats: result.stats, total: result.total });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function getPaymentTermById(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const term = await paymentTermService.getPaymentTermById(companyId, req.params.id);
    res.json({ success: true, data: term });
  } catch (err) {
    res.status(404).json({ success: false, error: { message: err.message } });
  }
}

export async function getNextTermCode(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const { code } = await previewNextCode({
      companyId,
      entityType: 'PaymentTerm',
      entityPrefix: 'TERM',
      padLength: 4,
      model: PaymentTerm,
      companyField: 'companyId',
      codeField: 'termCode',
    });
    res.json({ success: true, data: { nextCode: code } });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function createPaymentTerm(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const term = await paymentTermService.createPaymentTerm(companyId, req.body, req.user?._id);
    res.status(201).json({ success: true, data: term, message: 'Payment term created successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function updatePaymentTerm(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const term = await paymentTermService.updatePaymentTerm(companyId, req.params.id, req.body, req.user?._id);
    res.json({ success: true, data: term, message: 'Payment term updated successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function togglePaymentTermStatus(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const term = await paymentTermService.togglePaymentTermStatus(
      companyId,
      req.params.id,
      req.body.status,
      req.user?._id
    );
    res.json({ success: true, data: term, message: `Status updated to ${term.status}.` });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function deletePaymentTerm(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const result = await paymentTermService.deletePaymentTerm(companyId, req.params.id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}
