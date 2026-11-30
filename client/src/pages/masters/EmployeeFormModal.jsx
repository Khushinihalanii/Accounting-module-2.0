import React, { useState, useEffect } from 'react';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { employeesApi } from '../../api/employees.js';
import { branchesApi } from '../../api/branches.js';
import { useBranch } from '../../context/BranchContext.jsx';
import { AlertCircle, Save, Plus, UserCheck } from 'lucide-react';

export default function EmployeeFormModal({
  isOpen,
  onClose,
  companyId,
  employee = null,
  onSuccess,
}) {
  const isEditing = Boolean(employee?._id);
  const { selectedBranch } = useBranch();

  const [code, setCode] = useState('');
  const [loadingCode, setLoadingCode] = useState(false);
  const [branch, setBranch] = useState('');
  const [fullName, setFullName] = useState('');
  const [designation, setDesignation] = useState('');
  const [department, setDepartment] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [joiningDate, setJoiningDate] = useState('');
  const [pan, setPan] = useState('');
  const [status, setStatus] = useState('active');
  const [remarks, setRemarks] = useState('');

  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !companyId) return;
    branchesApi
      .listByCompany(companyId)
      .then((res) => setBranches(res.branches || []))
      .catch(() => setBranches([]));
  }, [isOpen, companyId]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (employee) {
      setCode(employee.code || '');
      setBranch(employee.branch?._id || employee.branch || '');
      setFullName(employee.fullName || '');
      setDesignation(employee.designation || '');
      setDepartment(employee.department || '');
      setEmail(employee.email || '');
      setMobile(employee.mobile || '');
      setJoiningDate(employee.joiningDate ? new Date(employee.joiningDate).toISOString().slice(0, 10) : '');
      setPan(employee.pan || '');
      setStatus(employee.status || 'active');
      setRemarks(employee.remarks || '');
    } else {
      setCode('');
      setBranch(selectedBranch?._id || '');
      setFullName('');
      setDesignation('');
      setDepartment('');
      setEmail('');
      setMobile('');
      setJoiningDate('');
      setPan('');
      setStatus('active');
      setRemarks('');
    }
  }, [isOpen, employee, selectedBranch?._id]);

  // Preview auto-generated unit-wise code ONLY in create mode
  useEffect(() => {
    if (!isOpen || isEditing || !companyId) return;
    let active = true;
    setLoadingCode(true);
    employeesApi
      .getNextCode(companyId, branch || null)
      .then((res) => {
        if (active) setCode(res.data?.nextCode || res.nextCode || '');
      })
      .catch(() => {
        if (active) setCode('');
      })
      .finally(() => {
        if (active) setLoadingCode(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, isEditing, companyId, branch]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!fullName.trim()) {
      setError('Employee full name is required.');
      return;
    }

    setLoading(true);
    const payload = {
      branch: branch || null,
      fullName: fullName.trim(),
      designation: designation.trim(),
      department: department.trim(),
      email: email.trim().toLowerCase(),
      mobile: mobile.trim(),
      joiningDate: joiningDate || null,
      pan: pan.trim().toUpperCase(),
      status,
      remarks: remarks.trim(),
    };

    try {
      if (isEditing) {
        await employeesApi.update(companyId, employee._id, payload);
      } else {
        await employeesApi.create(companyId, payload);
      }
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save employee.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <UserCheck size={18} color="#2563eb" />
          <span>{isEditing ? `Edit Employee — ${employee?.fullName}` : 'Add Employee Master'}</span>
        </div>
      }
      maxWidth="680px"
    >
      <form onSubmit={handleSubmit}>
        <div className="modal-body" style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {error && (
            <div style={{ padding: '0.7rem 0.9rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, color: '#b91c1c', fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
            <AutoCodeField
              label="Employee Code"
              value={code}
              loading={loadingCode}
              isEditing={isEditing}
              hint={
                isEditing
                  ? 'Employee code is permanently locked and never regenerated on edit.'
                  : 'Unit-wise auto-generated code (e.g. JAM-EMP-001). Never reuses deleted numbers.'
              }
            />

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>
                Unit / Branch / Plant
              </label>
              <select
                className="form-select"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                disabled={loading}
              >
                <option value="">Central / Head Office (EMP-XXX)</option>
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
              <span className="form-hint">
                {isEditing
                  ? 'Unit reassignment preserves the original employee code.'
                  : 'Determines the unit prefix (e.g. JAM-EMP-001).'}
              </span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label required" style={{ fontWeight: 600 }}>Full Name</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Rajesh Kumar Sharma"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Designation</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Farm Supervisor, Plant Operator"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Department</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Hatchery, Feed Mill"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Mobile</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. 9876543210"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Email</label>
              <input
                type="email"
                className="form-input"
                placeholder="name@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Joining Date</label>
              <input
                type="date"
                className="form-input"
                value={joiningDate}
                onChange={(e) => setJoiningDate(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>PAN</label>
              <input
                type="text"
                className="form-input"
                placeholder="ABCDE1234F"
                maxLength={10}
                value={pan}
                onChange={(e) => setPan(e.target.value.toUpperCase())}
                style={{ textTransform: 'uppercase' }}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={{ fontWeight: 600 }}>Status</label>
              <select className="form-select" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" style={{ fontWeight: 600 }}>Remarks</label>
            <textarea
              className="form-input"
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Optional notes..."
            />
          </div>
        </div>

        <div className="modal-footer" style={{ padding: '0.9rem 1.5rem', backgroundColor: '#f8fafc' }}>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={loading} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {isEditing ? <Save size={15} /> : <Plus size={15} />}
            <span>{loading ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Employee'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}
