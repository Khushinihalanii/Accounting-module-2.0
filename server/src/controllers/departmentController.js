import * as departmentService from '../services/departmentService.js';
import { previewNextCode } from '../services/codeGeneratorService.js';
import Department from '../models/Department.js';

export async function listDepartments(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const result = await departmentService.listDepartments(companyId, req.query);
    res.json({ success: true, data: result.departments, stats: result.stats, total: result.total });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function getDepartmentById(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const dept = await departmentService.getDepartmentById(companyId, req.params.id);
    res.json({ success: true, data: dept });
  } catch (err) {
    res.status(404).json({ success: false, error: { message: err.message } });
  }
}

export async function getNextDepartmentCode(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const { code } = await previewNextCode({
      companyId,
      entityType: 'Department',
      entityPrefix: 'DEPT',
      padLength: 4,
      model: Department,
      companyField: 'companyId',
      codeField: 'departmentCode',
    });
    res.json({ success: true, data: { nextCode: code } });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function createDepartment(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const dept = await departmentService.createDepartment(companyId, req.body, req.user?._id);
    res.status(201).json({ success: true, data: dept, message: 'Department created successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function updateDepartment(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const dept = await departmentService.updateDepartment(companyId, req.params.id, req.body, req.user?._id);
    res.json({ success: true, data: dept, message: 'Department updated successfully.' });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function toggleDepartmentStatus(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const dept = await departmentService.toggleDepartmentStatus(
      companyId,
      req.params.id,
      req.body.status,
      req.user?._id
    );
    res.json({ success: true, data: dept, message: `Status updated to ${dept.status}.` });
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}

export async function deleteDepartment(req, res) {
  try {
    const companyId = req.companyId || req.params.companyId;
    const result = await departmentService.deleteDepartment(companyId, req.params.id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: { message: err.message } });
  }
}
