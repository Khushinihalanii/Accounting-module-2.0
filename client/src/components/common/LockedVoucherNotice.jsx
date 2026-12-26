import React from 'react';
import { useNavigate } from 'react-router-dom';

/** Shown when a posted or cancelled voucher is open on an entry page, where it cannot be changed. */
export default function LockedVoucherNotice({ status, voucherId, label, canCorrect }) {
  const navigate = useNavigate();
  if (status !== 'posted' && status !== 'cancelled') return null;

  return (
    <div
      role="status"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.6rem',
        padding: '0.65rem 0.9rem',
        marginBottom: '0.5rem',
        borderRadius: '6px',
        border: '1px solid #fde68a',
        background: '#fffbeb',
        color: '#92400e',
        fontSize: '0.83rem',
      }}
    >
      <span>
        <strong>{label}</strong>{' '}
        {status === 'cancelled'
          ? 'is cancelled and can only be viewed.'
          : canCorrect
            ? 'is posted, so it cannot be edited here. Use Correct: it reverses this voucher and posts a new one.'
            : 'is posted and can only be changed by a user who may correct posted vouchers.'}
      </span>
      {status === 'posted' && canCorrect && (
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => navigate(`/vouchers/accounting?correct=${voucherId}`)}
          style={{ fontSize: '0.8rem', padding: '0.35rem 0.8rem' }}
        >
          Correct this voucher
        </button>
      )}
    </div>
  );
}
