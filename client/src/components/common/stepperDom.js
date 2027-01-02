/** DOM helpers of StepperForm: which step holds a field, its label, its value, and the message beside it. */

const CONTROLS = 'input, select, textarea';
const PICKER = 'button[aria-haspopup="listbox"]';
const SKIPPED_TYPES = ['hidden', 'submit', 'button', 'reset', 'image'];

export function stepNodes(form, id) {
  return form ? [...form.querySelectorAll(`[data-step="${CSS.escape(String(id))}"]`)] : [];
}

export function anchorFor(form, key, fieldIds) {
  if (!form) return null;
  const name = CSS.escape(key);
  const custom = typeof fieldIds === 'function' ? fieldIds(key) : fieldIds?.[key];
  return (
    form.querySelector(`[data-field="${name}"]`) ||
    form.querySelector(`[name="${name}"]`) ||
    (custom && form.querySelector(`#${CSS.escape(custom)}`)) ||
    form.querySelector(`#${name}`)
  );
}

/** "Branch Name *" and "TAN No. (Optional)" read as "Branch Name" and "TAN No." */
function cleanLabel(node) {
  const copy = node.cloneNode(true);
  copy.querySelectorAll('input, select, textarea, button, svg, option, [data-hint]').forEach((child) => child.remove());
  return copy.textContent.replace(/\s+/g, ' ').replace(/\((optional|auto[- ]filled|auto[- ]generated)\)/gi, '').replace(/[\s*:]+$/, '').trim();
}

export function labelOf(control, limit) {
  if (control.labels?.length) {
    const text = cleanLabel(control.labels[0]);
    if (text) return text;
  }
  if (control.closest('td')) return control.getAttribute('aria-label') || control.placeholder || '';
  for (let node = control.parentElement, depth = 0; node && node !== limit && depth < 4; node = node.parentElement, depth += 1) {
    const label = [...node.querySelectorAll('label')].find((item) => !item.control || item.control === control);
    if (label && cleanLabel(label)) return cleanLabel(label);
  }
  return control.getAttribute('aria-label') || control.placeholder || '';
}

function messageFor(control, label) {
  const { validity } = control;
  const name = label || 'This field';
  if (validity.valueMissing) return control.type === 'checkbox' ? `${name} must be ticked.` : `${name} is required.`;
  if (validity.typeMismatch && control.type === 'email') return 'Enter a valid email address.';
  if (validity.rangeUnderflow) return `${name} must be ${control.min} or more.`;
  if (validity.rangeOverflow) return `${name} must be ${control.max} or less.`;
  if (validity.badInput) return `Enter a valid value for ${name}.`;
  return control.validationMessage;
}

export function nativeErrors(nodes) {
  return nodes.flatMap((node) =>
    [...node.querySelectorAll(CONTROLS)]
      .filter((control) => control.willValidate && !control.validity.valid)
      .map((control) => ({ key: '', anchor: control, message: messageFor(control, labelOf(control, node)) }))
  );
}

/** Money fields that hold text which is not a usable amount; they mark themselves as invalid. */
export function amountErrors(nodes) {
  return nodes.flatMap((node) =>
    [...node.querySelectorAll('[data-amount-input][aria-invalid="true"]:not(:disabled):not([data-step-marked])')].map((control) => ({
      key: '',
      anchor: control,
      message: `Enter a valid amount for ${labelOf(control, node) || 'this field'}.`,
    }))
  );
}

/** The box that holds the whole field, so the message goes under it and not beside an icon or a unit. */
function hostOf(anchor) {
  if (!anchor.matches(`${CONTROLS}, button`)) return anchor;
  let host = anchor.parentElement;
  while (host?.parentElement && !host.hasAttribute('data-step') && !host.parentElement.hasAttribute('data-step')) {
    const style = getComputedStyle(host);
    const sideBySide = style.display.includes('flex') && !style.flexDirection.startsWith('column');
    if (!sideBySide && style.position !== 'relative' && host.tagName !== 'LABEL') break;
    host = host.parentElement;
  }
  return host;
}

export function showMessages(form, found) {
  clearMessages(form);
  found.forEach(({ key, anchor, message }, i) => {
    const line = document.createElement('div');
    line.className = 'form-error step-error';
    line.setAttribute('role', 'alert');
    line.id = `step-error-${i}-${Math.random().toString(36).slice(2, 7)}`;
    line.textContent = message;
    line.stepAnchor = anchor;
    line.stepKey = key;
    if (anchor.getAttribute('aria-invalid') !== 'true') {
      anchor.setAttribute('aria-invalid', 'true');
      anchor.dataset.stepMarked = 'true';
    }
    anchor.classList.add('step-invalid');
    hostOf(anchor).appendChild(line);
  });
}

function removeLine(line) {
  if (line.stepAnchor?.dataset.stepMarked) {
    line.stepAnchor.removeAttribute('aria-invalid');
    delete line.stepAnchor.dataset.stepMarked;
  }
  line.stepAnchor?.classList.remove('step-invalid');
  line.remove();
}

export function clearMessages(form) {
  form?.querySelectorAll('.step-error').forEach(removeLine);
}

export function clearMessagesAt(form, target) {
  form?.querySelectorAll('.step-error').forEach((line) => {
    if (line.parentElement.contains(target)) removeLine(line);
  });
}

/** Removes the messages whose rule is met by now. */
export function clearSettled(form, getErrors) {
  const lines = [...(form?.querySelectorAll('.step-error') || [])].filter((line) => line.stepKey);
  if (!lines.length) return;
  const errors = getErrors?.() || {};
  lines.forEach((line) => !errors[line.stepKey] && removeLine(line));
}

export function focusAnchor(anchor) {
  const target = anchor.matches(`${CONTROLS}, button`) ? anchor : anchor.querySelector(`${CONTROLS}, button`) || anchor;
  target.focus?.({ preventScroll: true });
  anchor.scrollIntoView?.({ block: 'center' });
}

function valueOf(control) {
  if (control.matches(PICKER)) return control.dataset.empty === 'true' ? '' : control.textContent.trim();
  if (control.type === 'checkbox') return control.checked ? 'Yes' : 'No';
  if (control.type === 'file') return [...control.files].map((file) => file.name).join(', ');
  if (control.tagName === 'SELECT') {
    return control.value === '' ? '' : [...control.selectedOptions].map((option) => option.textContent.trim()).join(', ');
  }
  const value = control.value.trim();
  if (!value || value === '—') return '';
  if (control.type === 'password') return '••••••';
  if (control.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split('-').reverse().join('-');
  return value;
}

/**
 * Labels and values of every step, as they stand in the form right now.
 * data-review-label + data-review-value on an element speak for everything inside it (a table, a fixed value).
 */
export function readReview(form, steps) {
  return steps.map((step) => {
    const items = [];
    stepNodes(form, step.id).forEach((node) => {
      const tables = new Set();
      node.querySelectorAll(`${CONTROLS}, ${PICKER}, [data-review-label]`).forEach((control) => {
        if (control.dataset.reviewLabel) {
          items.push({ label: control.dataset.reviewLabel, value: control.dataset.reviewValue || '' });
          return;
        }
        if (control.closest('[data-review-label]')) return;
        if (SKIPPED_TYPES.includes(control.type) && !control.matches(PICKER)) return;
        if (control.closest('[data-review-skip]')) return;
        if (control.type === 'checkbox' && !control.checked && control.closest('[data-review-checked]')) return;
        const table = control.closest('table');
        if (table) {
          if (tables.has(table)) return;
          tables.add(table);
          const rows = [...table.querySelectorAll('tbody tr')].filter((row) => row.querySelector(`${CONTROLS}, ${PICKER}`)).length;
          items.push({ label: table.getAttribute('aria-label') || 'Lines', value: `${rows} ${rows === 1 ? 'row' : 'rows'}` });
          return;
        }
        if (control.type === 'radio') {
          if (control.checked) items.push({ label: control.closest('[data-field-label]')?.dataset.fieldLabel || 'Selected', value: labelOf(control, node) });
          return;
        }
        const label = labelOf(control, node);
        if (label) items.push({ label, value: valueOf(control) });
      });
    });
    return { id: step.id, title: step.title, items: items.map((item, i) => ({ ...item, key: `${i}-${item.label}` })) };
  });
}
