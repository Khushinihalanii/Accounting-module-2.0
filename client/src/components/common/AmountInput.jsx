import React, { useEffect, useRef, useState } from 'react';
import { amountProblem, cleanAmount } from '../../utils/voucherBalancing.js';

/**
 * Money field that accepts "1,250.75". The parent only ever receives a plain number string,
 * or '' while the text is not a valid amount; the reason is shown under the field.
 */
export default function AmountInput({ value, onChange, disabled, style, ...props }) {
  const incoming = String(value ?? '');
  const [text, setText] = useState(incoming);
  const [editing, setEditing] = useState(false);
  const lastSentRef = useRef(incoming);

  useEffect(() => {
    if (incoming !== lastSentRef.current) {
      lastSentRef.current = incoming;
      setText(incoming);
    }
  }, [incoming]);

  const problem = disabled ? '' : amountProblem(text);
  const showProblem = Boolean(problem) && (!editing || /[^\d.,\s₹]/.test(text));

  const handleChange = (e) => {
    const next = e.target.value;
    setText(next);
    lastSentRef.current = amountProblem(next) ? '' : cleanAmount(next);
    onChange(lastSentRef.current);
  };

  return (
    <div style={{ width: '100%' }}>
      <input
        {...props}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        data-amount-input
        disabled={disabled}
        value={disabled ? incoming : text}
        onChange={handleChange}
        onFocus={() => setEditing(true)}
        onBlur={() => setEditing(false)}
        aria-invalid={Boolean(problem)}
        style={{ ...style, ...(showProblem ? { borderColor: '#dc2626', background: '#fef2f2' } : {}) }}
      />
      {showProblem && (
        <div role="alert" style={{ color: '#b91c1c', fontSize: '0.7rem', marginTop: '0.15rem', textAlign: 'left' }}>
          {problem}
        </div>
      )}
    </div>
  );
}
