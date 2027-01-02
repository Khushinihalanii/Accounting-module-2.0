import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Pencil } from 'lucide-react';
import {
  amountErrors,
  anchorFor,
  clearMessages,
  clearMessagesAt,
  clearSettled,
  focusAnchor,
  nativeErrors,
  readReview,
  showMessages,
  stepNodes,
} from './stepperDom.js';
import './stepperForm.css';

/**
 * The common multi-step form of the ERP.
 *
 *   <StepperForm steps={[{ id, title, subtitle }]} onSubmit={handleSubmit} getErrors={() => ({ field: 'message' })}>
 *     <div className="modal-body">
 *       <FormStep id="basic">…fields…</FormStep>
 *       <FormStep id="review"><FormReview /></FormStep>
 *     </div>
 *     <div className="modal-footer">
 *       <button type="button">Cancel</button>
 *       <StepperActions><button type="submit">Save</button></StepperActions>
 *     </div>
 *   </StepperForm>
 *
 * It only changes how a form is walked through. Every step stays mounted, so nothing typed is lost and the
 * form keeps its own state, payload and save handler. `onSubmit` runs on the last step only, after all steps pass.
 *
 * - `getErrors` returns the form's own rules. An error belongs to the step that holds its field, found by
 *   data-field, name, id, or the id given in `fieldIds` (an object, or a function of the key).
 * - `onErrors` is for forms that already show messages beside their fields; otherwise the message is added here.
 * - `native={false}` is for forms that never used the browser's own checks (required, min, pattern …).
 * - `plain` shows all fields at once without steps, for the read-only view of a form.
 * - `errors` are the field errors that came back from the server: the form opens the step that holds the first one.
 */
const StepperContext = createContext(null);

export default function StepperForm({
  steps,
  onSubmit,
  getErrors,
  onErrors,
  errors,
  fieldIds,
  native = true,
  plain = false,
  formRef: outerRef,
  children,
  className = '',
  ...rest
}) {
  const ownRef = useRef(null);
  const formRef = outerRef || ownRef;
  const [stepId, setStepId] = useState(steps[0].id);
  const pendingRef = useRef(null);
  const movedRef = useRef(false);
  const submittedRef = useRef(false);

  const index = Math.max(0, steps.findIndex((step) => step.id === stepId));
  const current = steps[index];
  const isLast = index === steps.length - 1;

  const errorsOf = (id) => {
    const form = formRef.current;
    const nodes = stepNodes(form, id);
    const found = [];
    Object.entries(getErrors?.() || {}).forEach(([key, message]) => {
      const anchor = message && anchorFor(form, key, fieldIds);
      if (anchor && nodes.some((node) => node.contains(anchor))) found.push({ key, message, anchor });
    });
    [...amountErrors(nodes), ...(native ? nativeErrors(nodes) : [])].forEach((item) => {
      if (!found.some((other) => other.anchor === item.anchor || other.anchor.contains(item.anchor))) found.push(item);
    });
    return found;
  };

  const report = (found) => {
    const own = found.filter((item) => item.key);
    onErrors?.(Object.fromEntries(own.map((item) => [item.key, item.message])));
    showMessages(formRef.current, onErrors ? found.filter((item) => !item.key) : found);
    focusAnchor(found[0].anchor);
  };

  const goTo = (id, found = null) => {
    clearMessages(formRef.current);
    if (!found) onErrors?.({});
    pendingRef.current = found;
    movedRef.current = true;
    submittedRef.current = false;
    if (id === current.id) {
      if (found) report(found);
      pendingRef.current = null;
      return;
    }
    setStepId(id);
  };

  // Forward moves pass through every step in between; going back is always free
  const moveTo = (targetIndex) => {
    if (targetIndex < 0 || targetIndex >= steps.length) return false;
    for (let i = index; i < targetIndex; i += 1) {
      const found = errorsOf(steps[i].id);
      if (found.length) {
        goTo(steps[i].id, found);
        return false;
      }
    }
    goTo(steps[targetIndex].id);
    return true;
  };

  useLayoutEffect(() => {
    if (!movedRef.current) return;
    movedRef.current = false;
    const node = stepNodes(formRef.current, stepId)[0];
    node?.scrollIntoView?.({ block: 'nearest' });
    formRef.current?.querySelector('.stepper-item.active')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    for (let parent = node?.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (parent.scrollHeight > parent.clientHeight && !parent.contains(formRef.current)) parent.scrollTop = 0;
    }
    if (pendingRef.current) report(pendingRef.current);
    else node?.focus?.({ preventScroll: true });
    pendingRef.current = null;
    // Only a change of step matters here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepId]);

  // A dropdown that is not a browser control sends no input event, so settled messages are also cleared here
  useEffect(() => clearSettled(formRef.current, getErrors));

  // A rejected save may name a field that sits in an earlier step
  useEffect(() => {
    if (!submittedRef.current || !errors) return;
    const keys = Object.keys(errors).filter((key) => errors[key]);
    if (!keys.length) return;
    submittedRef.current = false;
    const anchors = keys.map((key) => anchorFor(formRef.current, key, fieldIds)).filter(Boolean);
    const target = steps.find((step) =>
      stepNodes(formRef.current, step.id).some((node) => anchors.some((anchor) => node.contains(anchor)))
    );
    if (target && target.id !== stepId) {
      movedRef.current = true;
      setStepId(target.id);
    }
  }, [errors, fieldIds, formRef, stepId, steps]);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (plain) {
      onSubmit(event);
      return;
    }
    if (!isLast) {
      moveTo(index + 1);
      return;
    }
    for (const step of steps) {
      const found = errorsOf(step.id);
      if (found.length) {
        goTo(step.id, found);
        return;
      }
    }
    submittedRef.current = true;
    onSubmit(event);
  };

  const clearAt = (event) => clearMessagesAt(formRef.current, event.target);

  return (
    <StepperContext.Provider value={{ steps, index, current, isLast, moveTo, formRef, plain }}>
      <form
        {...rest}
        ref={formRef}
        className={`stepper-form ${className}`.trim()}
        noValidate
        onSubmit={handleSubmit}
        onInput={clearAt}
        onChange={clearAt}
      >
        {!plain && <StepperBar />}
        {children}
      </form>
    </StepperContext.Provider>
  );
}

function StepperBar() {
  const { steps, index, moveTo } = useContext(StepperContext);
  return (
    <nav className={`stepper-bar${steps.length > 5 ? ' many' : steps.length > 3 ? ' some' : ''}`} aria-label="Form steps">
      <div className="stepper-count">
        Step {index + 1} of {steps.length}
        <span>: {steps[index].title}</span>
      </div>
      <ol className="stepper-list">
        {steps.map((step, i) => {
          const state = i === index ? 'active' : i < index ? 'done' : 'todo';
          return (
            <li key={step.id} className={`stepper-item ${state}`}>
              <button type="button" onClick={() => moveTo(i)} aria-current={i === index ? 'step' : undefined}>
                <span className="stepper-dot">{state === 'done' ? <Check size={12} /> : i + 1}</span>
                <span className="stepper-text">
                  <strong>{step.title}</strong>
                  {step.subtitle && <small>{step.subtitle}</small>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** The fields of one step. The same id may be used more than once when the fields are not next to each other. */
export function FormStep({ id, children, className = '', style }) {
  const { current, plain } = useContext(StepperContext);
  const active = plain || current.id === id;
  return (
    <div
      data-step={id}
      tabIndex={-1}
      className={`form-step ${className}`.trim()}
      style={active ? style : { ...style, display: 'none' }}
      aria-hidden={active ? undefined : true}
    >
      {children}
    </div>
  );
}

/** Previous and Next; the form's own save button (children) replaces Next on the last step. */
export function StepperActions({ children, disabled = false }) {
  const { index, isLast, moveTo, plain } = useContext(StepperContext);
  if (plain) return children;
  return (
    <>
      {index > 0 && (
        <button key="previous" type="button" className="btn btn-secondary" disabled={disabled} onClick={() => moveTo(index - 1)}>
          <ChevronLeft size={15} /> Previous
        </button>
      )}
      {isLast ? (
        <React.Fragment key="save">{children}</React.Fragment>
      ) : (
        <button key="next" type="button" className="btn btn-primary" disabled={disabled} onClick={() => moveTo(index + 1)}>
          Next <ChevronRight size={15} />
        </button>
      )}
    </>
  );
}

/** Shows what was entered in the earlier steps, read from the fields themselves. Hidden values stay hidden. */
export function FormReview({ note = 'Check the details below. Use Edit or Previous to change anything before saving.' }) {
  const { steps, current, isLast, moveTo, formRef, plain } = useContext(StepperContext);
  const [groups, setGroups] = useState([]);

  useLayoutEffect(() => {
    if (isLast) setGroups(readReview(formRef.current, steps.filter((step) => step.id !== current.id)));
  }, [isLast, steps, current.id, formRef]);

  if (plain) return null;
  return (
    <div className="stepper-review">
      {note && <p className="stepper-review-note">{note}</p>}
      {groups.map((group) => (
        <section key={group.id} className="stepper-review-group">
          <header>
            <h4>{group.title}</h4>
            <button
              type="button"
              className="btn btn-secondary"
              aria-label={`Edit ${group.title}`}
              onClick={() => moveTo(steps.findIndex((step) => step.id === group.id))}
            >
              <Pencil size={12} /> Edit
            </button>
          </header>
          {group.items.length ? (
            <dl>
              {group.items.map((item) => (
                <div key={item.key}>
                  <dt>{item.label}</dt>
                  <dd className={item.value ? '' : 'empty'}>{item.value || 'Not entered'}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="stepper-review-note">Nothing entered in this step.</p>
          )}
        </section>
      ))}
    </div>
  );
}
