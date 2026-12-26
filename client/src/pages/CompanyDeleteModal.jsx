import React, { useState, useEffect, useRef } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import Modal, { ModalBody, ModalFooter } from '../components/common/Modal.jsx';
import { companiesApi } from '../api/companies.js';
import { notify } from '../utils/notificationStore.js';

export default function CompanyDeleteModal({ company, onClose, onDeleted }) {
  const [check, setCheck] = useState(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!company) return undefined;
    let cancelled = false;
    setCheck(null);
    setError('');
    companiesApi
      .getDeletionCheck(company._id)
      .then((res) => {
        if (!cancelled) setCheck(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not check the linked records of this company.');
      });
    return () => {
      cancelled = true;
    };
  }, [company]);

  if (!company) return null;

  const close = () => {
    if (!submittingRef.current) onClose();
  };

  const handleDelete = async () => {
    if (submittingRef.current || !check?.canDelete) return;
    submittingRef.current = true;
    setDeleting(true);
    setError('');
    let deleted = false;
    try {
      await companiesApi.remove(company._id);
      deleted = true;
    } catch (err) {
      // The error notification itself is shown by apiRequest
      setError(err.message || 'The company could not be deleted.');
      if (err.details?.dependencies) {
        setCheck({ canDelete: false, dependencies: err.details.dependencies, message: err.message });
      }
    } finally {
      submittingRef.current = false;
      setDeleting(false);
    }
    if (deleted) {
      notify.success(`Company "${company.name}" was deleted.`, { title: 'Company Deleted' });
      onClose();
      await onDeleted();
    }
  };

  const blocked = check && !check.canDelete;

  return (
    <Modal isOpen onClose={close} title={blocked ? 'Company Cannot Be Deleted' : 'Delete Company'} size="sm">
      <ModalBody>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
          <AlertTriangle size={22} color="#dc2626" style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ fontSize: '0.875rem', color: '#334155', minWidth: 0 }}>
            {!check && !error && (
              <p style={{ margin: 0 }}>
                Checking linked records of <strong>{company.name}</strong>...
              </p>
            )}
            {blocked && (
              <>
                <p style={{ margin: 0 }}>
                  <strong>{company.name}</strong> has linked records, so it cannot be deleted. No record was changed.
                </p>
                <ul style={{ margin: '0.6rem 0', paddingLeft: '1.1rem', maxHeight: '220px', overflowY: 'auto' }}>
                  {check.dependencies.map((item) => (
                    <li key={item.key}>
                      {item.label}: <strong>{item.count}</strong>
                    </li>
                  ))}
                </ul>
                <p style={{ margin: 0 }}>
                  {company.status === 'archived'
                    ? 'This company is already archived, so nobody can work in it.'
                    : 'Use Archive instead: it closes the company and keeps all of its records.'}
                </p>
              </>
            )}
            {check?.canDelete && (
              <>
                <p style={{ margin: 0 }}>
                  Are you sure you want to delete <strong>{company.name}</strong>?
                </p>
                {check.setupRecords?.length > 0 && (
                  <>
                    <p style={{ margin: '0.6rem 0 0' }}>
                      It has no transactions. These setup records will be hidden together with the company:
                    </p>
                    <ul style={{ margin: '0.4rem 0 0', paddingLeft: '1.1rem', maxHeight: '180px', overflowY: 'auto' }}>
                      {check.setupRecords.map((item) => (
                        <li key={item.key}>
                          {item.label}: <strong>{item.count}</strong>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <p style={{ margin: '0.6rem 0 0' }}>
                  The company will be removed from the company list and its Company Admin will no longer be able to work in
                  it. It cannot be brought back from this screen. The action is recorded in the audit log.
                </p>
              </>
            )}
            {error && !blocked && (
              <p role="alert" style={{ margin: '0.6rem 0 0', color: '#dc2626', fontWeight: 600 }}>
                {error}
              </p>
            )}
          </div>
        </div>
      </ModalBody>
      <ModalFooter>
        <button type="button" className="btn btn-secondary" onClick={close} disabled={deleting}>
          {blocked ? 'Close' : 'Cancel'}
        </button>
        {!blocked && (
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleDelete}
            disabled={deleting || !check?.canDelete}
          >
            <Trash2 size={15} /> {deleting ? 'Deleting...' : 'Delete Company'}
          </button>
        )}
      </ModalFooter>
    </Modal>
  );
}
