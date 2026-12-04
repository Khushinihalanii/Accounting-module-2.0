import React, { useState, useEffect } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { departmentsApi } from '../../api/departments.js';
import { costCentresApi } from '../../api/costCentres.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { Building, Target, AlertCircle } from 'lucide-react';

export default function DepartmentModal({
  isOpen,
  onClose,
  companyId,
  branches = [],
  existingDepartments = [],
  department = null,
  onSuccess,
}) {
  const isEditing = Boolean(department?._id);

  const [formData, setFormData] = useState({
    departmentCode: '',
    departmentName: '',
    departmentHead: '',
    parentDepartmentId: '',
    costCentreId: '',
    branchId: '',
    status: 'Active',
    description: '',
  });

  const [costCentres, setCostCentres] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useSyncNotification(error, 'error', 'Department Validation');

  // Fetch Cost Centres for dropdown
  useEffect(() => {
    if (!companyId) return;
    costCentresApi.list(companyId)
      .then((res) => {
        const list = res?.data || res || [];
        setCostCentres(Array.isArray(list) ? list : []);
      })
      .catch((err) => console.warn('Could not load cost centres:', err));
  }, [companyId]);

  useEffect(() => {
    if (department) {
      setFormData({
        departmentCode: department.departmentCode || '',
        departmentName: department.departmentName || '',
        departmentHead: department.departmentHead || '',
        parentDepartmentId: department.parentDepartmentId?._id || department.parentDepartmentId || '',
        costCentreId: department.costCentreId?._id || department.costCentreId || '',
        branchId: department.branchId?._id || department.branchId || '',
        status: department.status || 'Active',
        description: department.description || '',
      });
    } else if (isOpen && companyId) {
      departmentsApi.getNextCode(companyId)
        .then((res) => {
          if (res?.success && res.data?.nextCode) {
            setFormData((prev) => ({ ...prev, departmentCode: res.data.nextCode }));
          }
        })
        .catch((err) => console.warn('Could not allocate next department code:', err));
    }
  }, [department, isOpen, companyId]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.departmentName.trim()) {
      setError('Department name is required.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const payload = {
        ...formData,
        parentDepartmentId: formData.parentDepartmentId || null,
        costCentreId: formData.costCentreId || null,
        branchId: formData.branchId || null,
      };

      let res;
      if (isEditing) {
        res = await departmentsApi.update(companyId, department._id, payload);
      } else {
        res = await departmentsApi.create(companyId, payload);
      }

      if (res?.success) {
        onSuccess(res.data);
      } else {
        setError(res?.error?.message || 'Failed to save department.');
      }
    } catch (err) {
      setError(err?.message || 'Network error saving department.');
    } finally {
      setLoading(false);
    }
  };

  const eligibleParents = existingDepartments.filter(
    (d) => !department || d._id !== department._id
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Department: ${department.departmentCode}` : 'Create Department'}
      maxWidth="650px"
    >
      <form onSubmit={handleSubmit} style={{ padding: '0.5rem 0' }}>
        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#fef2f2',
              color: '#dc2626',
              borderRadius: 8,
              marginBottom: '1rem',
              fontSize: '0.875rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '1rem', marginBottom: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Department Code
            </label>
            <input
              type="text"
              name="departmentCode"
              value={formData.departmentCode}
              onChange={handleChange}
              readOnly={isEditing}
              placeholder="e.g. DEPT-0001"
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                backgroundColor: isEditing ? '#f8fafc' : '#fff',
                fontFamily: 'monospace',
                fontWeight: 600,
              }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Department Name <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="text"
              name="departmentName"
              value={formData.departmentName}
              onChange={handleChange}
              placeholder="e.g. Accounts & Finance, Sales & Marketing, HR, Operations"
              required
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
              }}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Department Head (HOD)
            </label>
            <input
              type="text"
              name="departmentHead"
              value={formData.departmentHead}
              onChange={handleChange}
              placeholder="e.g. Rajesh Sharma, VP Finance"
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Parent Department / Division
            </label>
            <select
              name="parentDepartmentId"
              value={formData.parentDepartmentId}
              onChange={handleChange}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
            >
              <option value="">None (Top-Level Department)</option>
              {eligibleParents.map((p) => (
                <option key={p._id} value={p._id}>{p.departmentName} ({p.departmentCode})</option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem', marginBottom: '1rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Associated Cost Centre
            </label>
            <select
              name="costCentreId"
              value={formData.costCentreId}
              onChange={handleChange}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
            >
              <option value="">None / Direct</option>
              {costCentres.map((cc) => (
                <option key={cc._id} value={cc._id}>{cc.name} ({cc.code || 'CC'})</option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Branch
            </label>
            <select
              name="branchId"
              value={formData.branchId}
              onChange={handleChange}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
            >
              <option value="">All Branches</option>
              {branches.map((b) => (
                <option key={b._id} value={b._id}>{b.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              Status
            </label>
            <select
              name="status"
              value={formData.status}
              onChange={handleChange}
              style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
            >
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
              <option value="Suspended">Suspended</option>
            </select>
          </div>
        </div>

        <div style={{ marginBottom: '1.25rem' }}>
          <label style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
            Description / Divisional Scope
          </label>
          <textarea
            name="description"
            rows="2"
            value={formData.description}
            onChange={handleChange}
            placeholder="Functional responsibilities, operational boundaries..."
            style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px solid #cbd5e1' }}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', borderTop: '1px solid #e2e8f0', paddingTop: '1rem' }}>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              backgroundColor: '#fff',
              color: '#475569',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            style={{
              padding: '0.5rem 1.25rem',
              borderRadius: 6,
              border: 'none',
              backgroundColor: '#2563eb',
              color: '#fff',
              fontWeight: 600,
              cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? 'Saving...' : isEditing ? 'Update Department' : 'Save Department'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
