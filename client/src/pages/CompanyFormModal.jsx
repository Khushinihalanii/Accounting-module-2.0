import React, { useState, useEffect, useMemo, useRef } from "react";
import Modal from "../components/common/Modal.jsx";
import SearchableSelect from "../components/common/SearchableSelect.jsx";
import {
  INDIAN_STATES,
  getCitiesForState,
  findOfficialStateName,
  findOfficialCityName,
  isCityInState,
} from "../data/indiaLocations.js";
import { companiesApi } from "../api/companies.js";
import { groupsApi } from "../api/groups.js";
import { useAuth } from "../context/AuthContext.jsx";

const STEP_TITLES = ["Company Details", "Financial & Currency", "Contact Information", "Review & Create"];
const STEP_DESCRIPTIONS = [
  "Enter basic company identification and mailing address.",
  "Set financial year dates and base currency configuration.",
  "Provide contact numbers, email, website and group association.",
  "Verify all entered information before creating the company.",
];

export default function CompanyFormModal({ isOpen, onClose, company, onSuccess }) {
  const { isSuperAdmin, hasPermission } = useAuth();
  const isEditing = !!company;

  const initialForm = {
    name: "", mailingName: "", legalName: "", pan: "", gstRegistrationType: "Unregistered", gstin: "",
    fpoCode: "", registeredUnder: "", dateOfIncorporation: "", cinNumber: "", tanNumber: "",
    pfRegistrationCode: "", esicRegistrationCode: "", ptOrganizationNo: "", ptEmployerNo: "", logo: "",
    address: "", country: "India", state: "", city: "", pinCode: "",
    financialYearFrom: "2026-04-01", booksBeginningFrom: "2026-04-01",
    currencyCode: "INR", currencySymbol: "₹", currencyFormalName: "Indian Rupees",
    suffixSymbolToAmount: false, addSpaceBetweenAmountAndSymbol: true, showAmountInMillions: false,
    decimalPlaces: 2, wordRepresentingAmountAfterDecimal: "Paise", decimalPlacesForAmountInWords: 2,
    phone: "", mobile: "", fax: "", email: "", website: "", whatsapp: "", group: "",
    useSecurityControl: false, adminName: "", adminEmail: "", adminPassword: "",
    useTallyAuditFeatures: false, disallowEducationalMode: false,
  };

  const [form, setForm] = useState(initialForm);
  const [groups, setGroups] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(0);

  const stepContainerRef = useRef(null);
  const submitBtnRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    if (isSuperAdmin || hasPermission('groups.manage') || hasPermission('companies.read')) {
      groupsApi.list().then((res) => setGroups(res.groups || [])).catch(() => {});
    } else {
      setGroups([]);
    }
    if (company) {
      const savedState = company.state
        ? findOfficialStateName(company.state) || company.state
        : "";
      let savedCity = "";
      if (savedState && company.city) {
        if (isCityInState(savedState, company.city)) {
          savedCity = findOfficialCityName(savedState, company.city);
        }
      }

      setForm({
        name: company.name || "", mailingName: company.mailingName || company.name || "",
        legalName: company.legalName || "",
        fpoCode: company.fpoCode || "",
        registeredUnder: company.registeredUnder || "",
        dateOfIncorporation: company.dateOfIncorporation ? new Date(company.dateOfIncorporation).toISOString().split("T")[0] : "",
        cinNumber: company.cinNumber || "",
        tanNumber: company.tanNumber || "",
        pfRegistrationCode: company.pfRegistrationCode || "",
        esicRegistrationCode: company.esicRegistrationCode || "",
        ptOrganizationNo: company.ptOrganizationNo || "",
        ptEmployerNo: company.ptEmployerNo || "",
        logo: company.logo || "",
        pan: company.pan || "",
        gstRegistrationType: company.gstRegistrationType || "Unregistered",
        gstin: company.gstin || "",
        address: company.address || "", country: company.country || "India",
        state: savedState, city: savedCity, pinCode: company.pinCode || "",
        financialYearFrom: company.financialYearFrom ? new Date(company.financialYearFrom).toISOString().split("T")[0] : "2026-04-01",
        booksBeginningFrom: company.booksBeginningFrom ? new Date(company.booksBeginningFrom).toISOString().split("T")[0] : "2026-04-01",
        currencyCode: company.currencyCode || "INR", currencySymbol: company.currencySymbol || "₹",
        currencyFormalName: company.currencyFormalName || "Indian Rupees",
        suffixSymbolToAmount: company.suffixSymbolToAmount ?? false,
        addSpaceBetweenAmountAndSymbol: company.addSpaceBetweenAmountAndSymbol ?? true,
        showAmountInMillions: company.showAmountInMillions ?? false,
        decimalPlaces: company.decimalPlaces ?? 2,
        wordRepresentingAmountAfterDecimal: company.wordRepresentingAmountAfterDecimal || "Paise",
        decimalPlacesForAmountInWords: company.decimalPlacesForAmountInWords ?? 2,
        phone: company.phone || "", mobile: company.mobile || "", fax: company.fax || "",
        email: company.email || "", website: company.website || "", whatsapp: company.whatsapp || "",
        group: company.group?._id || company.group || "",
        useSecurityControl: company.useSecurityControl ?? false, adminName: company.adminName || "", adminPassword: "",
        useTallyAuditFeatures: company.useTallyAuditFeatures ?? false,
        disallowEducationalMode: company.disallowEducationalMode ?? false,
      });
    } else {
      setForm(initialForm);
    }
    setError("");
    setStep(0);
  }, [isOpen, company]);

  // Auto-focus first input on modal open or step change
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      if (stepContainerRef.current) {
        if (step === 3) {
          if (submitBtnRef.current) submitBtnRef.current.focus();
        } else {
          const firstInput = stepContainerRef.current.querySelector(
            'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button.form-input:not([disabled])'
          );
          if (firstInput) firstInput.focus();
        }
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [step, isOpen]);

  const handleStateChange = (newState) => {
    setForm((prev) => ({
      ...prev,
      state: newState,
      city: "",
    }));
  };

  const handleCityChange = (newCity) => {
    setForm((prev) => ({
      ...prev,
      city: newCity,
    }));
  };

  const availableCities = useMemo(() => {
    return form.state ? getCitiesForState(form.state) : [];
  }, [form.state]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    if (error && name === "name" && value.trim()) {
      setError("");
    }
    setForm((prev) => {
      const updated = { ...prev, [name]: type === "checkbox" ? checked : value };
      if (name === "name" && (!prev.mailingName || prev.mailingName === prev.name)) updated.mailingName = value;
      return updated;
    });
  };

  const validateStep = (s) => {
    setError("");
    if (s === 0) {
      if (!form.name.trim()) {
        setError("Company Name is required.");
        setStep(0);
        return false;
      }
      if (form.pan && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(form.pan.trim().toUpperCase())) {
        setError("Invalid PAN format. Expected 10 alphanumeric characters (e.g. ABCDE1234F).");
        setStep(0);
        return false;
      }
      if (form.tanNumber && !/^[A-Z]{4}[0-9]{5}[A-Z]{1}$/.test(form.tanNumber.trim().toUpperCase())) {
        setError("Invalid TAN format. Expected 10 alphanumeric characters (e.g. ABCD12345E).");
        setStep(0);
        return false;
      }
      const gstType = form.gstRegistrationType || "Unregistered";
      const cleanGst = form.gstin ? form.gstin.trim().toUpperCase() : "";
      if (["Regular", "Composition", "SEZ"].includes(gstType)) {
        if (!cleanGst) {
          setError(`GSTIN is mandatory for '${gstType}' registration type.`);
          setStep(0);
          return false;
        }
        if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGst)) {
          setError("Invalid GSTIN format. Expected 15 characters (e.g. 27ABCDE1234F1Z5).");
          setStep(0);
          return false;
        }
      }
      if (cleanGst && form.pan && cleanGst.substring(2, 12) !== form.pan.trim().toUpperCase()) {
        setError(`PAN (${form.pan}) does not match the PAN embedded in GSTIN (${cleanGst.substring(2, 12)}).`);
        setStep(0);
        return false;
      }
    }
    if (s === 1) {
      if (!form.financialYearFrom) {
        setError("Financial Year From is required.");
        return false;
      }
      if (!form.booksBeginningFrom) {
        setError("Books Beginning From is required.");
        return false;
      }
      if (new Date(form.booksBeginningFrom) < new Date(form.financialYearFrom)) {
        setError("Books beginning date cannot precede financial year start.");
        return false;
      }
      if (!form.currencyCode.trim()) {
        setError("Currency Code is required.");
        return false;
      }
      if (!form.currencySymbol.trim()) {
        setError("Currency Symbol is required.");
        return false;
      }
    }
    if (s === 2 && !isEditing && isSuperAdmin) {
      const hasAnyAdminField = Boolean(
        form.adminName?.trim() || form.adminEmail?.trim() || form.adminPassword
      );
      if (hasAnyAdminField) {
        if (!form.adminName?.trim()) {
          setError("Initial Company Admin full name is required.");
          return false;
        }
        if (!form.adminEmail?.trim() || !/^\S+@\S+\.\S+$/.test(form.adminEmail.trim())) {
          setError("Please provide a valid email address for the initial Company Admin.");
          return false;
        }
        if (!form.adminPassword || form.adminPassword.length < 8) {
          setError("Initial Company Admin password must be at least 8 characters.");
          return false;
        }
      }
    }
    return true;
  };

  const handlePrev = () => setStep((p) => Math.max(p - 1, 0));

  const handleNext = () => {
    if (validateStep(step)) {
      setStep((p) => Math.min(p + 1, 3));
    } else {
      if (step === 0 && !form.name.trim()) {
        const nameInput = document.querySelector('input[name="name"]');
        if (nameInput) nameInput.focus();
      }
    }
  };

  const handleSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setError("");

    // If Company Name is missing, immediately reflect error on the 1st step!
    if (!form.name.trim()) {
      setError("Company Name is required.");
      setStep(0);
      const nameInput = document.querySelector('input[name="name"]');
      if (nameInput) nameInput.focus();
      return;
    }

    if (!validateStep(1)) {
      setStep(1);
      return;
    }

    setLoading(true);
    try {
      if (!isEditing && !hasPermission('companies.create')) {
        setError("Access denied. You do not have permission to create companies.");
        return;
      }
      if (isEditing && !isSuperAdmin) {
        setError("Access denied. Only Super Admin can update existing company records.");
        return;
      }
      if (!validateStep(2)) {
        setStep(2);
        return;
      }
      const payload = { ...form, group: form.group || null };
      if (!isEditing && form.adminEmail?.trim()) {
        payload.initialAdmin = {
          name: form.adminName.trim(),
          email: form.adminEmail.trim().toLowerCase(),
          password: form.adminPassword,
          mustChangePassword: true,
        };
      }
      delete payload.adminName;
      delete payload.adminEmail;
      delete payload.adminPassword;
      const result = isEditing ? await companiesApi.update(company._id, payload) : await companiesApi.create(payload);
      onSuccess(result.company);
      onClose();
    } catch (err) {
      const msg = err.response?.data?.error?.message || err.message || "Failed to save company.";
      setError(msg);
      // Reflect name/company errors on 1st step
      if (msg.toLowerCase().includes("name") || msg.toLowerCase().includes("company")) {
        setStep(0);
      }
    } finally {
      setLoading(false);
    }
  };

  // Keyboard Enter navigation: Moves from field to field and advances step when finishing a section
  const handleFormKeyDown = (e) => {
    if (e.key === "Enter") {
      // Don't interfere if user is searching inside an open SearchableSelect dropdown
      if (
        e.target.closest(".searchable-select-dropdown") ||
        e.target.classList.contains("searchable-select-input") ||
        e.target.getAttribute("role") === "listbox"
      ) {
        return;
      }

      // If user is explicitly on a secondary button (Reset, Cancel, Previous), let native click work
      if (e.target.tagName === "BUTTON" && e.target.type === "button" && !e.target.classList.contains("form-input")) {
        return;
      }

      // In textarea, Shift+Enter creates a new line; plain Enter moves to the next field
      if (e.target.tagName === "TEXTAREA" && e.shiftKey) {
        return;
      }

      e.preventDefault();

      // Check step 0 Company Name
      if (step === 0 && !form.name.trim()) {
        setError("Company Name is required.");
        setStep(0);
        const nameInput = document.querySelector('input[name="name"]');
        if (nameInput) nameInput.focus();
        return;
      }

      const container = stepContainerRef.current;
      if (!container) return;

      // Find all navigable focusables inside the current step
      const focusables = Array.from(
        container.querySelectorAll(
          'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button.form-input:not([disabled])'
        )
      );

      const currentIndex = focusables.indexOf(e.target);

      // If there is another field in the current step, move to it
      if (currentIndex >= 0 && currentIndex < focusables.length - 1) {
        focusables[currentIndex + 1].focus();
      } else {
        // Last field of the current step: validate and advance to next step, or submit if on review step
        if (validateStep(step)) {
          if (step < 3) {
            setStep((prev) => prev + 1);
          } else {
            handleSubmit(e);
          }
        }
      }
    }
  };

  const SH = ({ children }) => (
    <h4 style={{ fontSize: "0.78rem", fontWeight: 700, color: "#1e40af", textTransform: "uppercase",
      letterSpacing: "0.06em", margin: "1rem 0 0.55rem", borderBottom: "1px solid #dbeafe", paddingBottom: "0.3rem" }}>
      {children}
    </h4>
  );

  const CB = ({ name, label }) => (
    <div className="form-group">
      <label className="form-label">{label}</label>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
        <input type="checkbox" id={name} name={name} checked={form[name]} onChange={handleChange} style={{ width: 16, height: 16, cursor: "pointer" }} />
        <label htmlFor={name} style={{ fontSize: "0.85rem", color: "#374151", cursor: "pointer" }}>Yes</label>
      </div>
    </div>
  );

  const isNameInvalid = Boolean(error && !form.name.trim() && step === 0);

  const renderStep = () => {
    if (step === 0) return (
      <div>
        <SH>Primary Mailing Details</SH>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          <div className="form-group">
            <label className="form-label required">Company Name</label>
            <input
              type="text"
              name="name"
              className="form-input"
              required
              placeholder="e.g. National Enterprises"
              value={form.name}
              onChange={handleChange}
              style={
                isNameInvalid
                  ? { borderColor: "#ef4444", backgroundColor: "#fef2f2", boxShadow: "0 0 0 2px rgba(239, 68, 68, 0.2)" }
                  : {}
              }
              autoFocus
            />
            {isNameInvalid && (
              <div style={{ color: "#ef4444", fontSize: "0.75rem", marginTop: 4, fontWeight: 600, display: "flex", alignItems: "center", gap: 4 }}>
                ⚠ Company Name is required.
              </div>
            )}
          </div>
          <div className="form-group">
            <label className="form-label">Mailing Name</label>
            <input type="text" name="mailingName" className="form-input" placeholder="Defaults to company name" value={form.mailingName} onChange={handleChange} />
          </div>
        </div>
        <div className="form-group" style={{ marginTop: "0.5rem" }}>
          <label className="form-label">Registered Address</label>
          <textarea name="address" rows="2" className="form-textarea" placeholder="Building, street, area... (Press Enter for next field)" value={form.address} onChange={handleChange} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "0.75rem", marginTop: "0.5rem" }}>
          <div className="form-group">
            <label className="form-label">Country</label>
            <input type="text" name="country" className="form-input" value={form.country} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label className="form-label">State / Region</label>
            <SearchableSelect
              id="company-state-select"
              name="state"
              value={form.state}
              onChange={handleStateChange}
              options={INDIAN_STATES}
              placeholder="Select State / UT"
              searchPlaceholder="Search state or UT..."
            />
          </div>
          <div className="form-group">
            <label className="form-label">City</label>
            <SearchableSelect
              id="company-city-select"
              name="city"
              value={form.city}
              onChange={handleCityChange}
              options={availableCities}
              disabled={!form.state}
              placeholder="Select City"
              disabledPlaceholder="Select a state first"
              searchPlaceholder="Search city or town..."
            />
          </div>
          <div className="form-group">
            <label className="form-label">PIN / Postal Code</label>
            <input type="text" name="pinCode" className="form-input" placeholder="e.g. 560068" value={form.pinCode} onChange={handleChange} />
          </div>
        </div>

        <SH>FPO / Organization Master &amp; Statutory Registration</SH>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0.75rem" }}>
          <div className="form-group">
            <label className="form-label" htmlFor="company-fpoCode">FPO Code</label>
            <input
              id="company-fpoCode"
              type="text"
              name="fpoCode"
              className="form-input"
              placeholder="Auto-generated if blank (e.g. FPO-001)"
              value={form.fpoCode}
              onChange={(e) => setForm((p) => ({ ...p, fpoCode: e.target.value.toUpperCase() }))}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="company-registeredUnder">Registered Under</label>
            <input
              id="company-registeredUnder"
              type="text"
              name="registeredUnder"
              className="form-input"
              placeholder="e.g. Companies Act, 2013 (Producer Company)"
              value={form.registeredUnder}
              onChange={handleChange}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="company-dateOfIncorporation">Date of Incorporation</label>
            <input
              id="company-dateOfIncorporation"
              type="date"
              name="dateOfIncorporation"
              className="form-input"
              value={form.dateOfIncorporation}
              onChange={handleChange}
            />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0.75rem", marginTop: "0.5rem" }}>
          <div className="form-group">
            <label className="form-label" htmlFor="company-cinNumber">CIN / Registration No.</label>
            <input
              id="company-cinNumber"
              type="text"
              name="cinNumber"
              className="form-input"
              placeholder="e.g. U01100MP2023PTC012345"
              value={form.cinNumber}
              onChange={(e) => setForm((p) => ({ ...p, cinNumber: e.target.value.toUpperCase() }))}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="company-tanNumber">TAN No.</label>
            <input
              id="company-tanNumber"
              type="text"
              name="tanNumber"
              maxLength={10}
              className="form-input"
              placeholder="e.g. BPLA12345E"
              value={form.tanNumber}
              onChange={(e) => setForm((p) => ({ ...p, tanNumber: e.target.value.toUpperCase().trim() }))}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="company-pfRegistrationCode">PF Registration Code</label>
            <input
              id="company-pfRegistrationCode"
              type="text"
              name="pfRegistrationCode"
              className="form-input"
              placeholder="e.g. MPBPL0012345000"
              value={form.pfRegistrationCode}
              onChange={handleChange}
            />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0.75rem", marginTop: "0.5rem", marginBottom: "0.5rem" }}>
          <div className="form-group">
            <label className="form-label" htmlFor="company-esicRegistrationCode">ESIC Registration Code</label>
            <input
              id="company-esicRegistrationCode"
              type="text"
              name="esicRegistrationCode"
              className="form-input"
              placeholder="e.g. 18000123450000101"
              value={form.esicRegistrationCode}
              onChange={handleChange}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="company-ptOrganizationNo">PT No. (Organization)</label>
            <input
              id="company-ptOrganizationNo"
              type="text"
              name="ptOrganizationNo"
              className="form-input"
              placeholder="Organization PT No."
              value={form.ptOrganizationNo}
              onChange={handleChange}
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="company-ptEmployerNo">PT No. (Employer)</label>
            <input
              id="company-ptEmployerNo"
              type="text"
              name="ptEmployerNo"
              className="form-input"
              placeholder="Employer PT No."
              value={form.ptEmployerNo}
              onChange={handleChange}
            />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          <div className="form-group">
            <label className="form-label">Legal Name</label>
            <input
              type="text"
              name="legalName"
              className="form-input"
              placeholder="e.g. National Enterprises Private Limited"
              value={form.legalName}
              onChange={handleChange}
            />
            <div style={{ fontSize: "0.72rem", color: "#64748b", marginTop: 2 }}>
              Official registered business name as per legal records (optional).
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">PAN Number</label>
            <input
              type="text"
              name="pan"
              maxLength={10}
              className="form-input"
              placeholder="e.g. ABCDE1234F"
              value={form.pan}
              onChange={(e) => {
                const val = e.target.value.toUpperCase().trim();
                setForm((p) => ({ ...p, pan: val }));
              }}
            />
            <div style={{ fontSize: "0.72rem", color: "#64748b", marginTop: 2 }}>
              10-character Permanent Account Number.
            </div>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem", marginTop: "0.5rem" }}>
          <div className="form-group">
            <label className="form-label">GST Registration Type</label>
            <select
              name="gstRegistrationType"
              className="form-select"
              value={form.gstRegistrationType}
              onChange={(e) => {
                const val = e.target.value;
                setForm((p) => ({
                  ...p,
                  gstRegistrationType: val,
                  gstin: val === "Unregistered" ? "" : p.gstin,
                }));
              }}
            >
              <option value="Regular">Regular</option>
              <option value="Composition">Composition</option>
              <option value="Unregistered">Unregistered</option>
              <option value="SEZ">SEZ (Special Economic Zone)</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div className="form-group">
            <label className={`form-label ${["Regular", "Composition", "SEZ"].includes(form.gstRegistrationType) ? "required" : ""}`}>
              GSTIN {form.gstRegistrationType === "Unregistered" && "(Disabled for Unregistered)"}
            </label>
            <input
              type="text"
              name="gstin"
              maxLength={15}
              disabled={form.gstRegistrationType === "Unregistered"}
              className="form-input"
              placeholder={form.gstRegistrationType === "Unregistered" ? "Not applicable (Unregistered)" : "e.g. 27ABCDE1234F1Z5"}
              value={form.gstin}
              onChange={(e) => {
                const formatted = e.target.value.toUpperCase().trim();
                setForm((prev) => {
                  const updated = { ...prev, gstin: formatted };
                  if (formatted.length >= 12 && /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}/.test(formatted)) {
                    const extracted = formatted.substring(2, 12);
                    if (!prev.pan || prev.pan === prev.gstin?.substring(2, 12)) {
                      updated.pan = extracted;
                    }
                  }
                  return updated;
                });
              }}
              style={form.gstRegistrationType === "Unregistered" ? { backgroundColor: "#f1f5f9", cursor: "not-allowed" } : {}}
            />
            <div style={{ fontSize: "0.72rem", color: "#64748b", marginTop: 2 }}>
              15-character Goods and Services Tax Identification Number.
            </div>
          </div>
        </div>
      </div>
    );

    if (step === 1) return (
      <div>
        <SH>Books and Financial Year Details</SH>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          <div className="form-group">
            <label className="form-label required">Financial Year Begins From</label>
            <input type="date" name="financialYearFrom" className="form-input" required value={form.financialYearFrom} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label className="form-label required">Books Beginning From</label>
            <input type="date" name="booksBeginningFrom" className="form-input" required value={form.booksBeginningFrom} onChange={handleChange} />
          </div>
        </div>
        <SH>Base Currency Information</SH>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.75rem" }}>
          <div className="form-group">
            <label className="form-label required">Base Currency Symbol</label>
            <input type="text" name="currencySymbol" className="form-input" required placeholder="₹" value={form.currencySymbol} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label className="form-label required">Currency Code</label>
            <input type="text" name="currencyCode" className="form-input" required placeholder="INR" value={form.currencyCode} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label className="form-label">Formal Name</label>
            <input type="text" name="currencyFormalName" className="form-input" placeholder="Indian Rupees" value={form.currencyFormalName} onChange={handleChange} />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.75rem", marginTop: "0.5rem" }}>
          <div className="form-group">
            <label className="form-label">Number of Decimal Places</label>
            <input type="number" name="decimalPlaces" className="form-input" min="0" max="4" value={form.decimalPlaces} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label className="form-label">Word Representing Amount After Decimal</label>
            <input type="text" name="wordRepresentingAmountAfterDecimal" className="form-input" placeholder="Paise" value={form.wordRepresentingAmountAfterDecimal} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label className="form-label">Decimal Places for Amount in Words</label>
            <input type="number" name="decimalPlacesForAmountInWords" className="form-input" min="0" max="4" value={form.decimalPlacesForAmountInWords} onChange={handleChange} />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.75rem", marginTop: "0.75rem" }}>
          <CB name="suffixSymbolToAmount" label="Suffix Symbol to Amount?" />
          <CB name="addSpaceBetweenAmountAndSymbol" label="Add Space Between Amount and Symbol?" />
          <CB name="showAmountInMillions" label="Show Amount in Millions?" />
        </div>
      </div>
    );

    if (step === 2) return (
      <div>
        <SH>Contact Details</SH>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.75rem" }}>
          <div className="form-group">
            <label className="form-label">Phone No.</label>
            <input type="text" name="phone" className="form-input" placeholder="080-22282982" value={form.phone} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label className="form-label">Mobile No.</label>
            <input type="text" name="mobile" className="form-input" placeholder="+91 9925229528" value={form.mobile} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label className="form-label">Fax No.</label>
            <input type="text" name="fax" className="form-input" placeholder="080-33330003" value={form.fax} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label className="form-label">E-mail</label>
            <input type="email" name="email" className="form-input" placeholder="info@company.com" value={form.email} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label className="form-label">Website</label>
            <input type="text" name="website" className="form-input" placeholder="https://www.company.com" value={form.website} onChange={handleChange} />
          </div>
          <div className="form-group">
            <label className="form-label">WhatsApp Number</label>
            <input type="text" name="whatsapp" className="form-input" placeholder="+91..." value={form.whatsapp} onChange={handleChange} />
          </div>
        </div>
        <SH>Organization</SH>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
          <div className="form-group">
            <label className="form-label">Group Company</label>
            <select name="group" className="form-select" value={form.group} onChange={handleChange}>
              <option value="">(None - Independent)</option>
              {groups.map((g) => <option key={g._id} value={g._id}>{g.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="company-logo-input">FPO / Organization Logo (PNG, JPG, WEBP up to 1.5 MB)</label>
            <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
              {form.logo && (
                <img
                  src={form.logo}
                  alt="FPO logo preview"
                  style={{ width: 40, height: 40, objectFit: "contain", borderRadius: 6, border: "1px solid #e2e8f0", backgroundColor: "#fff" }}
                />
              )}
              <input
                id="company-logo-input"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="form-input"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
                    setError("FPO logo must be a PNG, JPG/JPEG, or WEBP image.");
                    return;
                  }
                  if (file.size > 1.5 * 1024 * 1024) {
                    setError("FPO logo file size must not exceed 1.5 MB.");
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => {
                    setError("");
                    setForm((p) => ({ ...p, logo: String(reader.result || "") }));
                  };
                  reader.readAsDataURL(file);
                }}
              />
              {form.logo && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setForm((p) => ({ ...p, logo: "" }))}
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>
        {!isEditing && isSuperAdmin && (
          <>
            <SH>Initial Company Admin Account (Auto-Creates Fixed Company Admin Role)</SH>
            <div style={{ fontSize: "0.76rem", color: "#475569", marginBottom: "0.55rem" }}>
              Every company receives its own isolated <strong>Company Admin</strong> role automatically. Optionally create the initial Company Admin user now, or assign one later in User Management.
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.75rem" }}>
              <div className="form-group">
                <label className="form-label">Admin Full Name</label>
                <input
                  type="text"
                  name="adminName"
                  className="form-input"
                  placeholder="e.g. Rajesh Sharma"
                  value={form.adminName}
                  onChange={handleChange}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Admin Email</label>
                <input
                  type="email"
                  name="adminEmail"
                  className="form-input"
                  placeholder="admin@company.com"
                  value={form.adminEmail}
                  onChange={handleChange}
                  autoComplete="off"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Admin Password</label>
                <input
                  type="password"
                  name="adminPassword"
                  className="form-input"
                  placeholder="Min 8 characters"
                  value={form.adminPassword}
                  onChange={handleChange}
                  autoComplete="new-password"
                />
              </div>
            </div>
          </>
        )}
      </div>
    );

    return (
      <div>
        <SH>Review - All Details</SH>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem", marginTop: "0.5rem" }}>
          <tbody>
            {[
              ["Company Name", form.name], ["Mailing Name", form.mailingName],
              ["FPO Code", form.fpoCode], ["Registered Under", form.registeredUnder],
              ["Date of Incorporation", form.dateOfIncorporation], ["CIN / Registration No.", form.cinNumber],
              ["Legal Name", form.legalName],
              ["PAN Number", form.pan], ["TAN Number", form.tanNumber],
              ["GST Registration Type", form.gstRegistrationType],
              ["GSTIN", form.gstin],
              ["PF Registration Code", form.pfRegistrationCode], ["ESIC Registration Code", form.esicRegistrationCode],
              ["PT No. (Org / Employer)", [form.ptOrganizationNo, form.ptEmployerNo].filter(Boolean).join(" / ")],
              ["Address", form.address],
              ["Country / State / City", [form.country, form.state, form.city].filter(Boolean).join(", ")],
              ["PIN Code", form.pinCode], ["Financial Year From", form.financialYearFrom],
              ["Books Beginning From", form.booksBeginningFrom],
              ["Currency Symbol", form.currencySymbol], ["Currency Code", form.currencyCode],
              ["Formal Name", form.currencyFormalName], ["Decimal Places", form.decimalPlaces],
              ["Word After Decimal", form.wordRepresentingAmountAfterDecimal],
              ["Suffix Symbol", form.suffixSymbolToAmount ? "Yes" : "No"],
              ["Add Space", form.addSpaceBetweenAmountAndSymbol ? "Yes" : "No"],
              ["Show in Millions", form.showAmountInMillions ? "Yes" : "No"],
              ["Phone", form.phone], ["Mobile", form.mobile], ["Fax", form.fax],
              ["Email", form.email], ["Website", form.website], ["WhatsApp", form.whatsapp],
              ["Initial Company Admin Name", form.adminName], ["Initial Company Admin Email", form.adminEmail],
            ].filter(([, v]) => v !== "" && v !== undefined && v !== null).map(([k, v]) => (
              <tr key={k} style={{ borderBottom: "1px solid #f1f5f9" }}>
                <td style={{ padding: "4px 8px", fontWeight: 600, color: "#374151", width: "40%" }}>{k}</td>
                <td style={{ padding: "4px 8px", color: "#1e293b" }}>{String(v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderStepper = () => (
    <div style={{ display: "flex", alignItems: "center", marginBottom: "1.25rem" }}>
      {STEP_TITLES.map((title, idx) => (
        <React.Fragment key={idx}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
            <div
              onClick={() => {
                if (idx > 0 && !form.name.trim()) {
                  setError("Company Name is required.");
                  setStep(0);
                } else {
                  setStep(idx);
                }
              }}
              style={{
                width: 32,
                height: 32,
                borderRadius: "50%",
                backgroundColor: step > idx ? "#10b981" : step === idx ? "#2563eb" : "#e5e7eb",
                color: "#fff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 700,
                fontSize: "0.8rem",
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
              title={`Go to Step ${idx + 1}: ${title}`}
            >
              {step > idx ? "✓" : idx + 1}
            </div>
            <span
              onClick={() => {
                if (idx > 0 && !form.name.trim()) {
                  setError("Company Name is required.");
                  setStep(0);
                } else {
                  setStep(idx);
                }
              }}
              style={{
                fontSize: "0.68rem",
                fontWeight: step === idx ? 700 : 400,
                color: step === idx ? "#2563eb" : "#6b7280",
                whiteSpace: "nowrap",
                cursor: "pointer",
              }}
            >
              {title}
            </span>
          </div>
          {idx < STEP_TITLES.length - 1 && (
            <div style={{ flex: 1, height: 2, margin: "0 6px", marginBottom: 18, backgroundColor: step > idx ? "#10b981" : "#e5e7eb" }} />
          )}
        </React.Fragment>
      ))}
    </div>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEditing ? `Super Admin Edit — ${company.name}` : "Create New Company"} maxWidth="780px">
      <form onSubmit={handleSubmit} onKeyDown={handleFormKeyDown}>
        <div className="modal-body">
          {isEditing && (
            <div
              style={{
                backgroundColor: "#fffbeb",
                border: "1px solid #fde68a",
                padding: "0.6rem 0.85rem",
                borderRadius: 6,
                color: "#92400e",
                fontSize: "0.8rem",
                marginBottom: "0.9rem",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.5rem",
              }}
            >
              <span>
                <strong>Controlled Super Admin Edit:</strong> Updates preserve Company ID <code>{company._id}</code> and are recorded in the Audit Log.
              </span>
            </div>
          )}
          {error && (
            <div
              style={{
                backgroundColor: "#fef2f2",
                border: "1px solid #fecaca",
                padding: "0.65rem 0.85rem",
                borderRadius: 6,
                color: "#b91c1c",
                fontSize: "0.84rem",
                marginBottom: "1rem",
                display: "flex",
                alignItems: "center",
                gap: "0.4rem",
              }}
            >
              <span>⚠</span>
              <span>{error}</span>
            </div>
          )}

          {renderStepper()}

          <div style={{ marginBottom: "0.75rem" }}>
            <h5 style={{ margin: 0, color: "#1e3a8a", fontSize: "0.95rem" }}>{STEP_TITLES[step]}</h5>
            <p style={{ margin: "0.2rem 0 0", fontSize: "0.82rem", color: "#6b7280" }}>{STEP_DESCRIPTIONS[step]}</p>
          </div>

          <div ref={stepContainerRef}>
            {renderStep()}
          </div>
        </div>

        <div
          className="modal-footer"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          {/* Helpful keyboard shortcut badge */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontSize: "0.78rem", color: "#64748b" }}>
            <span>💡 Press</span>
            <kbd
              style={{
                padding: "2px 6px",
                background: "#f1f5f9",
                border: "1px solid #cbd5e1",
                borderRadius: 4,
                fontWeight: 700,
                fontSize: "0.72rem",
                color: "#1e293b",
              }}
            >
              Enter ↵
            </kbd>
            <span>to move to next information</span>
          </div>

          {/* Action buttons (Next button completely removed as requested) */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setForm(initialForm);
                setStep(0);
                setError("");
              }}
              disabled={loading}
            >
              Reset
            </button>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
              Cancel
            </button>
            {step > 0 && (
              <button type="button" className="btn btn-secondary" onClick={handlePrev} disabled={loading}>
                {"← Previous"}
              </button>
            )}
            {step < 3 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleNext}
                disabled={loading}
                style={{ minWidth: "90px" }}
              >
                {"Next →"}
              </button>
            )}
            {step === 3 && (
              <button ref={submitBtnRef} type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? <span className="loading-spinner" /> : isEditing ? "Save Changes" : "Create Company"}
              </button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
