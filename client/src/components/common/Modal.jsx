import React, { useEffect } from 'react';
import { X } from 'lucide-react';

const MODAL_SIZE_MAX_WIDTH = {
  sm: '460px',
  md: '650px',
  lg: '860px',
  xl: '1040px',
};

export function ModalBody({ children, className = '', style = {} }) {
  return (
    <div className={`modal-body ${className}`.trim()} style={style}>
      {children}
    </div>
  );
}

export function ModalFooter({ children, className = '', style = {} }) {
  return (
    <div className={`modal-footer ${className}`.trim()} style={style}>
      {children}
    </div>
  );
}

export default function Modal({
  isOpen,
  onClose,
  title,
  children,
  size,
  maxWidth,
  width,
  height,
  style = {},
  className = '',
}) {
  useEffect(() => {
    if (!isOpen) return;

    const currentCount = Number(document.body.dataset.modalOpenCount || 0);
    const nextCount = currentCount + 1;
    document.body.dataset.modalOpenCount = String(nextCount);
    document.body.classList.add('modal-open');

    const originalOverflow = document.body.style.overflow;
    if (currentCount === 0) {
      document.body.dataset.prevBodyOverflow = originalOverflow;
    }
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      const activeCount = Math.max(0, Number(document.body.dataset.modalOpenCount || 1) - 1);
      if (activeCount === 0) {
        delete document.body.dataset.modalOpenCount;
        document.body.classList.remove('modal-open');
        document.body.style.overflow = document.body.dataset.prevBodyOverflow || '';
        delete document.body.dataset.prevBodyOverflow;
      } else {
        document.body.dataset.modalOpenCount = String(activeCount);
      }
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const resolvedMaxWidth = maxWidth || (size && MODAL_SIZE_MAX_WIDTH[size]) || '650px';
  const responsiveMaxWidth = `min(${resolvedMaxWidth}, calc(100vw - 2rem))`;

  const combinedStyle = {
    maxWidth: responsiveMaxWidth,
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
    ...style,
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className={`modal-content ${className}`.trim()}
        style={combinedStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-title" style={{ flex: 1, marginRight: '1rem' }}>
            {title}
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            style={{
              padding: '0.4rem',
              border: 'none',
              background: 'transparent',
              color: '#64748b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '6px',
            }}
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
