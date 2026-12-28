import React from 'react';
import { BILL_ALLOCATION_METHODS, billAllocationLabel } from '../../utils/billAllocation.js';

/**
 * The one Bill Allocation dropdown of the ERP: Against Bill, Advance, On Account.
 * A record saved with an older name shows the matching option. `onChange` receives the chosen value.
 */
export default function BillAllocationMethodSelect({ value, onChange, placeholder = '', className = 'form-input', ...rest }) {
  return (
    <select
      aria-label="Bill Allocation Method"
      {...rest}
      className={className}
      value={billAllocationLabel(value)}
      onChange={(e) => onChange(e.target.value)}
    >
      {placeholder && <option value="">{placeholder}</option>}
      {BILL_ALLOCATION_METHODS.map((method) => (
        <option key={method} value={method}>
          {method}
        </option>
      ))}
    </select>
  );
}
