import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import Modal from "../components/common/Modal.jsx";
import SearchableSelect from "../components/common/SearchableSelect.jsx";
import { findOfficialStateName, findOfficialCityName, isCityInState } from "../data/indiaLocations.js";
import { getCountryOptions, getStateOptions, getDistrictOptions } from "../utils/geoMaster.js";
import {
  validateCompanyNameClient,
  validateCompanyAddressClient,
  validateStrictEmailClient,
  validateMobileClient,
  validateOptionalDigitsClient,
  validatePinCodeFormatClient,
  resolveCurrencyCandidatesBySymbol,
  validateCurrencySyncClient,
} from "../utils/companyValidation.js";
import { companiesApi } from "../api/companies.js";
import { groupsApi } from "../api/groups.js";
import { useAuth } from "../context/AuthContext.jsx";

const STEP_TITLES = ["Company Details", "Financial & Currency", "Contact Information", "Review & Create"];
const STEP_DESCRIPTIONS = [
  "Enter verified company identification, address, and PIN-validated location.",
  "Set financial year dates and synchronized base currency from Currency Master.",
  "Verify company email via OTP and provide validated contact numbers.",
  "Review all verified company details before final submission.",
];

const ISD_CODES = [
  { code: "+91", label: "+91 (India)" },
  { code: "+1", label: "+1 (US / Canada)" },
  { code: "+44", label: "+44 (UK)" },
  { code: "+971", label: "+971 (UAE)" },
  { code: "+966", label: "+966 (Saudi Arabia)" },
  { code: "+65", label: "+65 (Singapore)" },
  { code: "+61", label: "+61 (Australia)" },
  { code: "+64", label: "+64 (New Zealand)" },
  { code: "+49", label: "+49 (Germany)" },
  { code: "+33", label: "+33 (France)" },
  { code: "+41", label: "+41 (Switzerland)" },
  { code: "+81", label: "+81 (Japan)" },
  { code: "+86", label: "+86 (China)" },
];

const FALLBACK_INR = [
  {
    code: "INR",
    name: "Indian Rupee",
    symbol: "₹",
    decimalPrecision: 2,
    wordAfterDecimal: "Paise",
    status: "active",
    isDefault: true,
  },
];

function FieldError({ message }) {
  if (!message) return null;
  return (
    <div style={{ color: "#dc2626", fontSize: "0.74rem", marginTop: 4, fontWeight: 600 }}>
      {message}
    </div>
  );
}

export default function CompanyFormModal({ isOpen, onClose, company, onSuccess }) {
  const { isSuperAdmin, hasPermission } = useAuth();
  const isEditing = !!company;

  const initialForm = {
    name: "", mailingName: "", legalName: "", pan: "", gstRegistrationType: "Unregistered", gstin: "",
    fpoCode: "", registeredUnder: "", dateOfIncorporation: "", cinNumber: "", tanNumber: "",
    pfRegistrationCode: "", esicRegistrationCode: "", ptOrganizationNo: "", ptEmployerNo: "", logo: "",
    address: "", country: "India", state: "", city: "", pinCode: "", postOffice: "",
    financialYearFrom: "2026-04-01", booksBeginningFrom: "2026-04-01",
    currencyCode: "INR", currencySymbol: "₹", currencyFormalName: "Indian Rupee",
    suffixSymbolToAmount: false, addSpaceBetweenAmountAndSymbol: true, showAmountInMillions: false,
    decimalPlaces: 2, wordRepresentingAmountAfterDecimal: "Paise", decimalPlacesForAmountInWords: 2,
    mobileCountryCode: "+91", phone: "", mobile: "", fax: "", email: "", website: "", whatsapp: "", group: "",
    useSecurityControl: false, adminName: "", adminEmail: "", adminPassword: "",
    useTallyAuditFeatures: false, disallowEducationalMode: false,
  };

  const [form, setForm] = useState(initialForm);
  const [groups, setGroups] = useState([]);
  const [currencies, setCurrencies] = useState(FALLBACK_INR);
  const [currenciesLoading, setCurrenciesLoading] = useState(false);
  const [currencyError, setCurrencyError] = useState("");
  const [symbolCandidates, setSymbolCandidates] = useState([]);
  const [selectedSymbolOption, setSelectedSymbolOption] = useState("₹");

  // PIN Code Lookup & Confirmation state
  const [pinLookupLoading, setPinLookupLoading] = useState(false);
  const [pinLookupData, setPinLookupData] = useState(null);
  const [pinLookupError, setPinLookupError] = useState("");
  const [pinFallbackAllowed, setPinFallbackAllowed] = useState(false);
  const [pinFallbackNotice, setPinFallbackNotice] = useState("");
  const [locationConfirmed, setLocationConfirmed] = useState(false);

  // Email OTP state
  const [otpInput, setOtpInput] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [otpError, setOtpError] = useState("");
  const [otpSuccess, setOtpSuccess] = useState("");
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpExpiryCountdown, setOtpExpiryCountdown] = useState(0);
  const [emailVerified, setEmailVerified] = useState(false);
  const [emailVerificationToken, setEmailVerificationToken] = useState("");

  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(0);

  const stepContainerRef = useRef(null);
  const submitBtnRef = useRef(null);
  const lastLookedUpPinRef = useRef("");

  const countryOptions = useMemo(() => getCountryOptions(), []);
  const isIndia = String(form.country || "India").trim().toLowerCase() === "india";

  const availableStates = useMemo(() => {
    const opts = getStateOptions(form.country || "India");
    if (form.state && !opts.includes(form.state)) {
      return [form.state, ...opts].sort((a, b) => a.localeCompare(b));
    }
    return opts;
  }, [form.country, form.state]);

  const availableCities = useMemo(() => {
    const base = form.state ? getDistrictOptions(form.country || "India", form.state) : [];
    const merged = [...base];
    if (pinLookupData?.district && !merged.includes(pinLookupData.district)) {
      merged.unshift(pinLookupData.district);
    }
    if (form.city && !merged.includes(form.city)) {
      merged.unshift(form.city);
    }
    return Array.from(new Set(merged));
  }, [form.country, form.state, form.city, pinLookupData]);

  const postOfficeOptions = useMemo(() => {
    return (pinLookupData?.postOffices || []).map((po) => po.name);
  }, [pinLookupData]);

  const distinctCurrencySymbols = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const c of currencies) {
      if (c.status !== "active" || !c.symbol || seen.has(c.symbol)) continue;
      seen.add(c.symbol);
      list.push(c.symbol);
    }
    return list;
  }, [currencies]);

  // Countdown timers for OTP resend cooldown and 5-min OTP validity
  useEffect(() => {
    if (otpCooldown <= 0 && otpExpiryCountdown <= 0) return;
    const timer = setInterval(() => {
      setOtpCooldown((prev) => (prev > 0 ? prev - 1 : 0));
      setOtpExpiryCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [otpCooldown, otpExpiryCountdown]);

  // Load groups and Currency Master when modal opens
  useEffect(() => {
    if (!isOpen) return;

    if (isSuperAdmin || hasPermission("groups.manage") || hasPermission("companies.read")) {
      groupsApi.list().then((res) => setGroups(res.groups || [])).catch(() => {});
    } else {
      setGroups([]);
    }

    setCurrenciesLoading(true);
    setCurrencyError("");
    companiesApi
      .getCurrencies()
      .then((res) => {
        const list = res.currencies || [];
        if (list.length > 0) setCurrencies(list);
      })
      .catch((err) => {
        setCurrencyError(err.message || "Could not load Currency Master.");
      })
      .finally(() => setCurrenciesLoading(false));

    if (company) {
      const savedCountry = company.country || "India";
      const savedState = company.state
        ? (savedCountry.toLowerCase() === "india" ? findOfficialStateName(company.state) || company.state : company.state)
        : "";
      let savedCity = company.city || "";
      if (savedCountry.toLowerCase() === "india" && savedState && company.city && isCityInState(savedState, company.city)) {
        savedCity = findOfficialCityName(savedState, company.city);
      }

      setForm({
        name: company.name || "",
        mailingName: company.mailingName || company.name || "",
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
        address: company.address || "",
        country: savedCountry,
        state: savedState,
        city: savedCity,
        pinCode: company.pinCode || "",
        postOffice: company.postOffice || "",
        financialYearFrom: company.financialYearFrom ? new Date(company.financialYearFrom).toISOString().split("T")[0] : "2026-04-01",
        booksBeginningFrom: company.booksBeginningFrom ? new Date(company.booksBeginningFrom).toISOString().split("T")[0] : "2026-04-01",
        currencyCode: company.currencyCode || "INR",
        currencySymbol: company.currencySymbol || "₹",
        currencyFormalName: company.currencyFormalName || (company.currencyCode === "INR" || !company.currencyCode ? "Indian Rupee" : ""),
        suffixSymbolToAmount: company.suffixSymbolToAmount ?? false,
        addSpaceBetweenAmountAndSymbol: company.addSpaceBetweenAmountAndSymbol ?? true,
        showAmountInMillions: company.showAmountInMillions ?? false,
        decimalPlaces: company.decimalPlaces ?? 2,
        wordRepresentingAmountAfterDecimal: company.wordRepresentingAmountAfterDecimal || "Paise",
        decimalPlacesForAmountInWords: company.decimalPlacesForAmountInWords ?? 2,
        mobileCountryCode: company.mobileCountryCode || "+91",
        phone: company.phone || "",
        mobile: company.mobile || "",
        fax: company.fax || "",
        email: company.email || "",
        website: company.website || "",
        whatsapp: company.whatsapp || "",
        group: company.group?._id || company.group || "",
        useSecurityControl: company.useSecurityControl ?? false,
        adminName: company.adminName || "",
        adminEmail: "",
        adminPassword: "",
        useTallyAuditFeatures: company.useTallyAuditFeatures ?? false,
        disallowEducationalMode: company.disallowEducationalMode ?? false,
      });
      setSelectedSymbolOption(company.currencySymbol || "₹");
      setLocationConfirmed(Boolean(company.pinCode && savedState && savedCity));
      setEmailVerified(Boolean(company.emailVerified || company.email));
      setPinLookupData(
        company.postOffice
          ? {
              pinCode: company.pinCode || "",
              verified: true,
              state: savedState,
              district: savedCity,
              city: savedCity,
              postOffices: [{ name: company.postOffice, district: savedCity, state: savedState }],
            }
          : null
      );
      lastLookedUpPinRef.current = company.pinCode || "";
    } else {
      setForm(initialForm);
      setSelectedSymbolOption("₹");
      setLocationConfirmed(false);
      setPinLookupData(null);
      setEmailVerified(false);
      lastLookedUpPinRef.current = "";
    }

    setSymbolCandidates([]);
    setPinLookupError("");
    setPinFallbackAllowed(false);
    setPinFallbackNotice("");
    setPinLookupLoading(false);
    setOtpInput("");
    setOtpSent(false);
    setOtpError("");
    setOtpSuccess("");
    setOtpCooldown(0);
    setOtpExpiryCountdown(0);
    setEmailVerificationToken("");
    setFieldErrors({});
    setError("");
    setStep(0);
  }, [isOpen, company]);

  // Synchronize currencyFormalName with master if editing a company whose code is loaded
  useEffect(() => {
    if (!isOpen || currencies.length === 0) return;
    if (form.currencyCode) {
      const matched = currencies.find((c) => c.code === form.currencyCode);
      if (matched) {
        setSelectedSymbolOption(matched.symbol);
        if (form.currencyFormalName !== matched.name || form.currencySymbol !== matched.symbol) {
          setForm((prev) => ({
            ...prev,
            currencySymbol: matched.symbol,
            currencyFormalName: matched.name,
          }));
        }
      }
    }
  }, [currencies, isOpen]);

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

  const performPinLookup = useCallback(async (pinValue) => {
    const cleanPin = String(pinValue || "").trim();
    if (!/^[1-9]\d{5}$/.test(cleanPin)) return;
    setPinLookupLoading(true);
    setPinLookupError("");
    setPinFallbackAllowed(false);
    setPinFallbackNotice("");
    lastLookedUpPinRef.current = cleanPin;
    try {
      const res = await companiesApi.lookupPinCode(cleanPin);
      if (lastLookedUpPinRef.current !== cleanPin) return;
      const officialState = findOfficialStateName(res.state) || res.state || "";
      const postOffices = res.postOffices || [];
      const autoPo = postOffices.length === 1 ? postOffices[0].name : "";
      setPinLookupData(res);
      setPinFallbackAllowed(false);
      setPinFallbackNotice("");
      setForm((prev) => ({
        ...prev,
        state: officialState,
        city: res.district || res.city || "",
        postOffice: autoPo,
      }));
      setLocationConfirmed(postOffices.length === 1);
      setFieldErrors((prev) => ({ ...prev, pinCode: "", state: "", city: "", postOffice: "" }));
    } catch (err) {
      if (lastLookedUpPinRef.current !== cleanPin) return;
      setPinLookupData(null);
      setLocationConfirmed(false);
      const isServiceUnavailable =
        err?.status === 503 ||
        err?.status === 502 ||
        err?.status === 504 ||
        err?.status === 404 ||
        err?.status === 0 ||
        ["POSTAL_SERVICE_UNAVAILABLE", "NETWORK_ERROR", "NOT_FOUND"].includes(err?.code);

      if (isServiceUnavailable) {
        setPinFallbackAllowed(true);
        setPinLookupError("");
        setPinFallbackNotice(
          "PIN auto-fetch service is temporarily unavailable. You may select State and City/District manually below."
        );
      } else {
        setPinFallbackAllowed(false);
        setPinFallbackNotice("");
        setPinLookupError(err.message || "Invalid or unrecognized Indian PIN Code.");
      }
    } finally {
      if (lastLookedUpPinRef.current === cleanPin) {
        setPinLookupLoading(false);
      }
    }
  }, []);

  const handlePinChange = (e) => {
    const raw = e.target.value;
    if (isIndia) {
      if (raw && !/^\d+$/.test(raw)) {
        setFieldErrors((prev) => ({
          ...prev,
          pinCode: "PIN Code must contain numeric digits only.",
        }));
        return;
      }
      const digitsOnly = raw.slice(0, 6);
      lastLookedUpPinRef.current = "";
      setPinLookupData(null);
      setPinLookupError("");
      setPinFallbackAllowed(false);
      setPinFallbackNotice("");
      setLocationConfirmed(false);
      setForm((prev) => ({
        ...prev,
        pinCode: digitsOnly,
        state: digitsOnly.length === 6 ? prev.state : "",
        city: digitsOnly.length === 6 ? prev.city : "",
        postOffice: "",
      }));

      if (digitsOnly.length === 6) {
        if (!/^[1-9]\d{5}$/.test(digitsOnly)) {
          setFieldErrors((prev) => ({
            ...prev,
            pinCode: "Enter a valid 6-digit Indian PIN Code (cannot start with 0).",
          }));
        } else {
          setFieldErrors((prev) => ({ ...prev, pinCode: "" }));
          performPinLookup(digitsOnly);
        }
      } else {
        setFieldErrors((prev) => ({
          ...prev,
          pinCode: digitsOnly.length > 0 ? "Indian PIN Code must be 6 digits." : "",
        }));
      }
      return;
    }

    setForm((prev) => ({ ...prev, pinCode: raw }));
    setLocationConfirmed(true);
    setFieldErrors((prev) => ({ ...prev, pinCode: "" }));
  };

  const handleCountryChange = (newCountry) => {
    const nextIsIndia = String(newCountry || "India").trim().toLowerCase() === "india";
    lastLookedUpPinRef.current = "";
    setPinLookupData(null);
    setPinLookupError("");
    setPinFallbackAllowed(false);
    setPinFallbackNotice("");
    setLocationConfirmed(false);
    setForm((prev) => ({
      ...prev,
      country: newCountry,
      state: "",
      city: "",
      pinCode: "",
      postOffice: "",
      mobileCountryCode: nextIsIndia ? "+91" : prev.mobileCountryCode === "+91" ? "+1" : prev.mobileCountryCode,
    }));
    setFieldErrors((prev) => ({ ...prev, pinCode: "", state: "", city: "", postOffice: "" }));
  };

  const handleStateChange = (newState) => {
    setForm((prev) => ({
      ...prev,
      state: newState,
      city: "",
    }));
    setFieldErrors((prev) => ({ ...prev, state: "", city: "" }));
  };

  const handleCityChange = (newCity) => {
    setForm((prev) => ({
      ...prev,
      city: newCity,
    }));
    setFieldErrors((prev) => ({ ...prev, city: "" }));
  };

  const applyCurrencyMaster = (master) => {
    if (!master) return;
    setSelectedSymbolOption(master.symbol);
    setSymbolCandidates([]);
    setFieldErrors((prev) => ({ ...prev, currencyCode: "", currencySymbol: "" }));
    setForm((prev) => ({
      ...prev,
      currencyCode: master.code,
      currencySymbol: master.symbol,
      currencyFormalName: master.name,
      decimalPlaces: master.decimalPrecision ?? 2,
      decimalPlacesForAmountInWords: master.decimalPrecision ?? 2,
      wordRepresentingAmountAfterDecimal: master.wordAfterDecimal || "Cents",
    }));
  };

  const handleCurrencyNameSelect = (e) => {
    const selectedCode = e.target.value;
    const master = currencies.find((c) => c.code === selectedCode && c.status === "active");
    if (master) {
      applyCurrencyMaster(master);
    }
  };

  const handleCurrencySymbolSelect = (e) => {
    const sym = e.target.value;
    setSelectedSymbolOption(sym);
    const { uniqueMatch, candidates } = resolveCurrencyCandidatesBySymbol(currencies, sym);
    if (uniqueMatch) {
      applyCurrencyMaster(uniqueMatch);
      return;
    }
    if (candidates.length > 1) {
      const currentStillMatches = candidates.some((c) => c.code === form.currencyCode);
      setSymbolCandidates(candidates);
      if (!currentStillMatches) {
        setForm((prev) => ({
          ...prev,
          currencyCode: "",
          currencySymbol: sym,
          currencyFormalName: "",
        }));
        setFieldErrors((prev) => ({
          ...prev,
          currencyCode: `Multiple currencies use "${sym}". Please choose the specific currency below.`,
        }));
      }
    }
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    const nextVal = type === "checkbox" ? checked : value;

    if (name === "email") {
      const emailCheck = validateStrictEmailClient(value);
      // Editing email invalidates prior verification immediately
      setEmailVerified(false);
      setEmailVerificationToken("");
      setOtpSent(false);
      setOtpInput("");
      setOtpError("");
      setOtpSuccess("");
      setOtpExpiryCountdown(0);
      setFieldErrors((prev) => ({
        ...prev,
        email: value.trim() ? (emailCheck.valid ? "" : emailCheck.message) : "Email Address is required.",
      }));
    }

    if (name === "name") {
      const check = validateCompanyNameClient(value);
      setFieldErrors((prev) => ({ ...prev, name: check.valid ? "" : check.message }));
      if (error && check.valid) setError("");
    }

    if (name === "address") {
      const check = validateCompanyAddressClient(value);
      setFieldErrors((prev) => ({ ...prev, address: check.valid ? "" : check.message }));
    }

    setForm((prev) => {
      const updated = { ...prev, [name]: nextVal };
      if (name === "name" && (!prev.mailingName || prev.mailingName === prev.name)) {
        updated.mailingName = value;
      }
      return updated;
    });
  };

  const handleNumericFieldChange = (fieldName, label, { exactLen = null, maxLen = 15 } = {}) => (e) => {
    const raw = e.target.value;
    if (raw && !/^\d+$/.test(raw)) {
      setFieldErrors((prev) => ({
        ...prev,
        [fieldName]: `${label} must contain numeric digits only (no alphabets, spaces, or special characters).`,
      }));
      return;
    }
    const sliced = raw.slice(0, maxLen);
    setForm((prev) => ({ ...prev, [fieldName]: sliced }));

    if (fieldName === "mobile") {
      const check = validateMobileClient({
        country: form.country,
        mobileCountryCode: form.mobileCountryCode,
        mobile: sliced,
        required: true,
      });
      setFieldErrors((prev) => ({ ...prev, mobile: check.valid ? "" : check.message }));
    } else {
      const check = validateOptionalDigitsClient(sliced, label, { minLen: 6, maxLen, exactLen });
      setFieldErrors((prev) => ({ ...prev, [fieldName]: check.valid ? "" : check.message }));
    }
  };

  const handleSendOtp = async () => {
    const emailCheck = validateStrictEmailClient(form.email);
    if (!emailCheck.valid) {
      setFieldErrors((prev) => ({ ...prev, email: emailCheck.message }));
      setOtpError(emailCheck.message);
      return;
    }
    setOtpSending(true);
    setOtpError("");
    setOtpSuccess("");
    try {
      const res = await companiesApi.sendEmailOtp(emailCheck.normalized);
      setOtpSent(true);
      setEmailVerified(false);
      setEmailVerificationToken("");
      setOtpCooldown(res.resendCooldownSeconds || 60);
      setOtpExpiryCountdown(res.expiresInSeconds || 300);
      setOtpSuccess(`6-digit OTP sent to ${res.email}. Valid for 5 minutes.`);
    } catch (err) {
      setOtpError(err.message || "Failed to send verification OTP.");
      if (err.details?.retryAfterSeconds) {
        setOtpCooldown(err.details.retryAfterSeconds);
      }
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyOtp = async () => {
    const emailCheck = validateStrictEmailClient(form.email);
    if (!emailCheck.valid) {
      setOtpError(emailCheck.message);
      return;
    }
    const cleanOtp = String(otpInput || "").trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setOtpError("Enter the 6-digit numeric OTP sent to your email.");
      return;
    }
    setOtpVerifying(true);
    setOtpError("");
    try {
      const res = await companiesApi.verifyEmailOtp(emailCheck.normalized, cleanOtp);
      setEmailVerified(true);
      setEmailVerificationToken(res.verificationToken || "");
      setOtpExpiryCountdown(0);
      setOtpSuccess(`Email "${res.email}" verified successfully.`);
      setFieldErrors((prev) => ({ ...prev, email: "" }));
    } catch (err) {
      setEmailVerified(false);
      setEmailVerificationToken("");
      setOtpError(err.message || "OTP verification failed.");
    } finally {
      setOtpVerifying(false);
    }
  };

  const checkStepReady = (s) => {
    if (s === 0) {
      if (!validateCompanyNameClient(form.name).valid) return false;
      if (!validateCompanyAddressClient(form.address).valid) return false;
      if (!form.country?.trim() || !form.state?.trim() || !form.city?.trim()) return false;
      if (!validatePinCodeFormatClient({ country: form.country, pinCode: form.pinCode }).valid) return false;
      if (isIndia) {
        if (pinLookupLoading || pinLookupError) return false;
        if (!pinFallbackAllowed) {
          if (!pinLookupData?.verified) return false;
          if (postOfficeOptions.length > 1 && !form.postOffice) return false;
          if (!locationConfirmed) return false;
        }
      }
      if (form.pan && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(form.pan.trim().toUpperCase())) return false;
      if (form.tanNumber && !/^[A-Z]{4}[0-9]{5}[A-Z]{1}$/.test(form.tanNumber.trim().toUpperCase())) return false;
      const gstType = form.gstRegistrationType || "Unregistered";
      const cleanGst = form.gstin ? form.gstin.trim().toUpperCase() : "";
      if (["Regular", "Composition", "SEZ"].includes(gstType)) {
        if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGst)) return false;
      }
      if (cleanGst && form.pan && cleanGst.substring(2, 12) !== form.pan.trim().toUpperCase()) return false;
      return true;
    }
    if (s === 1) {
      if (!form.financialYearFrom || !form.booksBeginningFrom) return false;
      if (new Date(form.booksBeginningFrom) < new Date(form.financialYearFrom)) return false;
      if (!validateCurrencySyncClient({
        currencies,
        currencyCode: form.currencyCode,
        currencySymbol: form.currencySymbol,
        currencyFormalName: form.currencyFormalName,
      }).valid) return false;
      return true;
    }
    if (s === 2) {
      if (!validateMobileClient({
        country: form.country,
        mobileCountryCode: form.mobileCountryCode,
        mobile: form.mobile,
        required: !isEditing,
      }).valid) return false;
      if (!validateOptionalDigitsClient(form.phone, "Phone No.", { minLen: 6, maxLen: 15 }).valid) return false;
      if (!validateOptionalDigitsClient(form.fax, "Fax No.", { minLen: 6, maxLen: 15 }).valid) return false;
      if (!validateOptionalDigitsClient(form.whatsapp, "WhatsApp Number", { minLen: 7, maxLen: 15, exactLen: isIndia ? 10 : null }).valid) return false;
      if (!isEditing) {
        if (!validateStrictEmailClient(form.email).valid) return false;
        if (!emailVerified || !emailVerificationToken) return false;
      } else if (form.email?.trim() && !validateStrictEmailClient(form.email).valid) {
        return false;
      }
      if (!isEditing && isSuperAdmin) {
        const hasAnyAdminField = Boolean(form.adminName?.trim() || form.adminEmail?.trim() || form.adminPassword);
        if (hasAnyAdminField) {
          if (!form.adminName?.trim() || !validateStrictEmailClient(form.adminEmail).valid || !form.adminPassword || form.adminPassword.length < 8) {
            return false;
          }
        }
      }
      return true;
    }
    return checkStepReady(0) && checkStepReady(1) && checkStepReady(2);
  };

  const validateStep = (s) => {
    setError("");
    const nextFieldErrors = {};
    if (s === 0) {
      const nameCheck = validateCompanyNameClient(form.name);
      if (!nameCheck.valid) {
        nextFieldErrors.name = nameCheck.message;
        setFieldErrors((prev) => ({ ...prev, ...nextFieldErrors }));
        setError(nameCheck.message);
        setStep(0);
        return false;
      }
      const addrCheck = validateCompanyAddressClient(form.address);
      if (!addrCheck.valid) {
        nextFieldErrors.address = addrCheck.message;
        setFieldErrors((prev) => ({ ...prev, ...nextFieldErrors }));
        setError(addrCheck.message);
        setStep(0);
        return false;
      }
      const pinCheck = validatePinCodeFormatClient({ country: form.country, pinCode: form.pinCode });
      if (!pinCheck.valid) {
        nextFieldErrors.pinCode = pinCheck.message;
        setFieldErrors((prev) => ({ ...prev, ...nextFieldErrors }));
        setError(pinCheck.message);
        setStep(0);
        return false;
      }
      if (isIndia) {
        if (pinLookupError) {
          nextFieldErrors.pinCode = pinLookupError;
          setFieldErrors((prev) => ({ ...prev, ...nextFieldErrors }));
          setError(pinLookupError);
          setStep(0);
          return false;
        }
        if (!pinFallbackAllowed) {
          if (!pinLookupData?.verified) {
            const msg = "Please wait for PIN Code postal lookup to succeed before continuing.";
            nextFieldErrors.pinCode = msg;
            setFieldErrors((prev) => ({ ...prev, ...nextFieldErrors }));
            setError(msg);
            setStep(0);
            return false;
          }
          if (postOfficeOptions.length > 1 && !form.postOffice) {
            const msg = "Please select your Post Office / Area from the PIN lookup dropdown.";
            nextFieldErrors.postOffice = msg;
            setFieldErrors((prev) => ({ ...prev, ...nextFieldErrors }));
            setError(msg);
            setStep(0);
            return false;
          }
          if (!locationConfirmed) {
            const msg = "Please confirm the detected State, City, and Post Office location.";
            nextFieldErrors.locationConfirmed = msg;
            setFieldErrors((prev) => ({ ...prev, ...nextFieldErrors }));
            setError(msg);
            setStep(0);
            return false;
          }
        }
      }
      if (!form.state?.trim() || !form.city?.trim()) {
        setError("State and City are required.");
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
      if (!form.financialYearFrom || !form.booksBeginningFrom) {
        setError("Financial Year From and Books Beginning From are required.");
        return false;
      }
      if (new Date(form.booksBeginningFrom) < new Date(form.financialYearFrom)) {
        setError("Books beginning date cannot precede financial year start.");
        return false;
      }
      const currCheck = validateCurrencySyncClient({
        currencies,
        currencyCode: form.currencyCode,
        currencySymbol: form.currencySymbol,
        currencyFormalName: form.currencyFormalName,
      });
      if (!currCheck.valid) {
        setError(currCheck.message);
        setFieldErrors((prev) => ({ ...prev, currencyCode: currCheck.message }));
        return false;
      }
    }
    if (s === 2) {
      const mobileCheck = validateMobileClient({
        country: form.country,
        mobileCountryCode: form.mobileCountryCode,
        mobile: form.mobile,
        required: !isEditing,
      });
      if (!mobileCheck.valid) {
        setFieldErrors((prev) => ({ ...prev, mobile: mobileCheck.message }));
        setError(mobileCheck.message);
        return false;
      }
      const phoneCheck = validateOptionalDigitsClient(form.phone, "Phone No.", { minLen: 6, maxLen: 15 });
      if (!phoneCheck.valid) {
        setFieldErrors((prev) => ({ ...prev, phone: phoneCheck.message }));
        setError(phoneCheck.message);
        return false;
      }
      const faxCheck = validateOptionalDigitsClient(form.fax, "Fax No.", { minLen: 6, maxLen: 15 });
      if (!faxCheck.valid) {
        setFieldErrors((prev) => ({ ...prev, fax: faxCheck.message }));
        setError(faxCheck.message);
        return false;
      }
      const waCheck = validateOptionalDigitsClient(form.whatsapp, "WhatsApp Number", {
        minLen: 7,
        maxLen: 15,
        exactLen: isIndia ? 10 : null,
      });
      if (!waCheck.valid) {
        setFieldErrors((prev) => ({ ...prev, whatsapp: waCheck.message }));
        setError(waCheck.message);
        return false;
      }
      if (!isEditing || form.email?.trim()) {
        const emailCheck = validateStrictEmailClient(form.email);
        if (!emailCheck.valid) {
          setFieldErrors((prev) => ({ ...prev, email: emailCheck.message }));
          setError(emailCheck.message);
          return false;
        }
      }
      if (!isEditing && (!emailVerified || !emailVerificationToken)) {
        const msg = "Please verify your Email Address using the 6-digit OTP before proceeding.";
        setFieldErrors((prev) => ({ ...prev, email: msg }));
        setError(msg);
        return false;
      }
      if (!isEditing && isSuperAdmin) {
        const hasAnyAdminField = Boolean(form.adminName?.trim() || form.adminEmail?.trim() || form.adminPassword);
        if (hasAnyAdminField) {
          if (!form.adminName?.trim()) {
            setError("Initial Company Admin full name is required.");
            return false;
          }
          const adminEmailCheck = validateStrictEmailClient(form.adminEmail);
          if (!adminEmailCheck.valid) {
            setError("Please provide a valid email address for the initial Company Admin.");
            return false;
          }
          if (!form.adminPassword || form.adminPassword.length < 8) {
            setError("Initial Company Admin password must be at least 8 characters.");
            return false;
          }
        }
      }
    }
    return true;
  };

  const handlePrev = () => setStep((p) => Math.max(p - 1, 0));

  const handleNext = () => {
    if (validateStep(step)) {
      setStep((p) => Math.min(p + 1, 3));
    }
  };

  const handleSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (loading) return;
    setError("");

    if (!validateStep(0)) {
      setStep(0);
      return;
    }
    if (!validateStep(1)) {
      setStep(1);
      return;
    }
    if (!validateStep(2)) {
      setStep(2);
      return;
    }

    setLoading(true);
    try {
      if (!isEditing && !hasPermission("companies.create")) {
        setError("Access denied. You do not have permission to create companies.");
        return;
      }
      if (isEditing && !isSuperAdmin) {
        setError("Access denied. Only Super Admin can update existing company records.");
        return;
      }

      const payload = {
        ...form,
        name: form.name.trim(),
        mailingName: (form.mailingName || form.name).trim(),
        address: form.address.trim(),
        email: form.email ? form.email.trim().toLowerCase() : "",
        emailVerificationToken: emailVerificationToken || undefined,
        group: form.group || null,
      };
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
      const lower = msg.toLowerCase();
      if (lower.includes("email") || lower.includes("otp") || lower.includes("mobile") || lower.includes("phone")) {
        setStep(2);
      } else if (lower.includes("currency") || lower.includes("financial") || lower.includes("books")) {
        setStep(1);
      } else if (lower.includes("name") || lower.includes("company") || lower.includes("pin") || lower.includes("address")) {
        setStep(0);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleFormKeyDown = (e) => {
    if (e.key === "Enter") {
      if (
        e.target.closest(".searchable-select-dropdown") ||
        e.target.classList.contains("searchable-select-input") ||
        e.target.getAttribute("role") === "listbox"
      ) {
        return;
      }
      if (e.target.tagName === "BUTTON" && e.target.type === "button" && !e.target.classList.contains("form-input")) {
        return;
      }
      if (e.target.tagName === "TEXTAREA" && e.shiftKey) {
        return;
      }
      e.preventDefault();
      const container = stepContainerRef.current;
      if (!container) return;
      const focusables = Array.from(
        container.querySelectorAll(
          'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button.form-input:not([disabled])'
        )
      );
      const currentIndex = focusables.indexOf(e.target);
      if (currentIndex >= 0 && currentIndex < focusables.length - 1) {
        focusables[currentIndex + 1].focus();
      } else if (validateStep(step)) {
        if (step < 3) setStep((prev) => prev + 1);
        else handleSubmit(e);
      }
    }
  };

  const SH = ({ children }) => (
    <h4 style={{
      fontSize: "0.78rem", fontWeight: 700, color: "#1e40af", textTransform: "uppercase",
      letterSpacing: "0.06em", margin: "1rem 0 0.55rem", borderBottom: "1px solid #dbeafe", paddingBottom: "0.3rem",
    }}>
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

  const formatCountdown = (sec) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  };

  const currentStepReady = checkStepReady(step);
  const allStepsReady = checkStepReady(3);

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
              style={fieldErrors.name ? { borderColor: "#ef4444", backgroundColor: "#fef2f2" } : {}}
              autoFocus
            />
            <FieldError message={fieldErrors.name} />
          </div>
          <div className="form-group">
            <label className="form-label">Mailing Name</label>
            <input type="text" name="mailingName" className="form-input" placeholder="Defaults to company name" value={form.mailingName} onChange={handleChange} />
          </div>
        </div>
        <div className="form-group" style={{ marginTop: "0.5rem" }}>
          <label className="form-label required">Registered Address</label>
          <textarea
            name="address"
            rows="2"
            required
            className="form-textarea"
            placeholder="Building, street, area..."
            value={form.address}
            onChange={handleChange}
            style={fieldErrors.address ? { borderColor: "#ef4444", backgroundColor: "#fef2f2" } : {}}
          />
          <FieldError message={fieldErrors.address} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "0.75rem", marginTop: "0.5rem" }}>
          <div className="form-group">
            <label className="form-label required">Country</label>
            <SearchableSelect
              id="company-country-select"
              name="country"
              value={form.country}
              onChange={handleCountryChange}
              options={countryOptions}
              placeholder="Select Country"
              searchPlaceholder="Search country..."
            />
          </div>
          <div className="form-group">
            <label className="form-label required">PIN / Postal Code</label>
            <div style={{ display: "flex", gap: "0.35rem" }}>
              <input
                type="text"
                name="pinCode"
                inputMode={isIndia ? "numeric" : "text"}
                maxLength={isIndia ? 6 : 12}
                required
                className="form-input"
                placeholder={isIndia ? "6-digit PIN" : "Postal Code"}
                value={form.pinCode}
                onChange={handlePinChange}
                style={fieldErrors.pinCode || pinLookupError ? { borderColor: "#ef4444", backgroundColor: "#fef2f2" } : {}}
              />
              {isIndia && /^[1-9]\d{5}$/.test(form.pinCode) && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => performPinLookup(form.pinCode)}
                  disabled={pinLookupLoading}
                  title="Lookup Indian Postal PIN Code"
                  style={{ whiteSpace: "nowrap" }}
                >
                  {pinLookupLoading ? "..." : "Fetch"}
                </button>
              )}
            </div>
            {pinLookupLoading && (
              <div style={{ color: "#2563eb", fontSize: "0.73rem", marginTop: 4 }}>
                Fetching postal location...
              </div>
            )}
            {pinFallbackNotice && !pinLookupError && (
              <div style={{ color: "#b45309", fontSize: "0.73rem", marginTop: 4, fontWeight: 600 }}>
                ⚠ {pinFallbackNotice}
              </div>
            )}
            <FieldError message={fieldErrors.pinCode || pinLookupError} />
          </div>
          <div className="form-group">
            <label className="form-label required">State / Region</label>
            <SearchableSelect
              id="company-state-select"
              name="state"
              value={form.state}
              onChange={handleStateChange}
              options={availableStates}
              placeholder="Select State / UT"
              searchPlaceholder="Search state or UT..."
            />
            <FieldError message={fieldErrors.state} />
          </div>
          <div className="form-group">
            <label className="form-label required">City / District</label>
            <SearchableSelect
              id="company-city-select"
              name="city"
              value={form.city}
              onChange={handleCityChange}
              options={availableCities}
              disabled={!form.state}
              placeholder="Select City"
              disabledPlaceholder="Select state or PIN first"
              searchPlaceholder="Search city or town..."
            />
            <FieldError message={fieldErrors.city} />
          </div>
        </div>

        {isIndia && (pinLookupData?.verified || postOfficeOptions.length > 0) && (
          <div
            style={{
              marginTop: "0.65rem",
              padding: "0.65rem 0.85rem",
              backgroundColor: locationConfirmed ? "#f0fdf4" : "#eff6ff",
              border: `1px solid ${locationConfirmed ? "#86efac" : "#bfdbfe"}`,
              borderRadius: 6,
              display: "grid",
              gridTemplateColumns: postOfficeOptions.length > 1 ? "1fr 1fr" : "1fr",
              gap: "0.75rem",
              alignItems: "center",
            }}
          >
            {postOfficeOptions.length > 0 && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label required">Post Office / Area (PIN {pinLookupData.pinCode})</label>
                {postOfficeOptions.length > 1 ? (
                  <select
                    name="postOffice"
                    className="form-select"
                    value={form.postOffice}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((prev) => ({ ...prev, postOffice: val }));
                      setLocationConfirmed(Boolean(val));
                      setFieldErrors((prev) => ({ ...prev, postOffice: "", locationConfirmed: "" }));
                    }}
                  >
                    <option value="">-- Select Post Office / Area ({postOfficeOptions.length} found) --</option>
                    {postOfficeOptions.map((po) => (
                      <option key={po} value={po}>{po}</option>
                    ))}
                  </select>
                ) : (
                  <input type="text" className="form-input" readOnly value={form.postOffice || postOfficeOptions[0]} style={{ backgroundColor: "#f8fafc" }} />
                )}
                <FieldError message={fieldErrors.postOffice} />
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.82rem", fontWeight: 600, color: "#1e293b", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={locationConfirmed}
                  onChange={(e) => {
                    setLocationConfirmed(e.target.checked);
                    setFieldErrors((prev) => ({ ...prev, locationConfirmed: "" }));
                  }}
                />
                <span>
                  Confirm detected location: {[form.postOffice, form.city, form.state, form.pinCode].filter(Boolean).join(", ")}
                </span>
              </label>
              <FieldError message={fieldErrors.locationConfirmed} />
            </div>
          </div>
        )}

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
            <input type="text" name="legalName" className="form-input" placeholder="e.g. National Enterprises Private Limited" value={form.legalName} onChange={handleChange} />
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
              onChange={(e) => setForm((p) => ({ ...p, pan: e.target.value.toUpperCase().trim() }))}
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
                setForm((p) => ({ ...p, gstRegistrationType: val, gstin: val === "Unregistered" ? "" : p.gstin }));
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
        <SH>Base Currency Information (Synchronized with Currency Master)</SH>
        {currencyError && (
          <div style={{ fontSize: "0.78rem", color: "#b91c1c", marginBottom: "0.5rem" }}>{currencyError}</div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 0.8fr", gap: "0.75rem" }}>
          <div className="form-group">
            <label className="form-label required">Currency Name</label>
            <select
              name="currencyFormalName"
              className="form-select"
              value={form.currencyCode}
              disabled={currenciesLoading}
              onChange={handleCurrencyNameSelect}
            >
              {!form.currencyCode && (
                <option value="">-- Select Currency --</option>
              )}
              {currencies
                .filter((c) => c.status === "active")
                .map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.code})
                  </option>
                ))}
            </select>
            <FieldError message={fieldErrors.currencyCode} />
          </div>
          <div className="form-group">
            <label className="form-label required">Base Currency Symbol</label>
            <select
              name="currencySymbol"
              className="form-select"
              value={selectedSymbolOption}
              disabled={currenciesLoading}
              onChange={handleCurrencySymbolSelect}
            >
              {distinctCurrencySymbols.map((sym) => (
                <option key={sym} value={sym}>
                  {sym}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label required">Currency Code (ISO)</label>
            <input
              type="text"
              name="currencyCode"
              className="form-input"
              readOnly
              value={form.currencyCode || "—"}
              style={{ backgroundColor: "#f8fafc", fontWeight: 700, fontFamily: "monospace" }}
            />
          </div>
        </div>

        {symbolCandidates.length > 1 && (
          <div
            style={{
              marginTop: "0.6rem",
              padding: "0.65rem 0.85rem",
              backgroundColor: "#eff6ff",
              border: "1px solid #bfdbfe",
              borderRadius: 6,
            }}
          >
            <label className="form-label required" style={{ marginBottom: 4 }}>
              Multiple Currencies Share Symbol &quot;{selectedSymbolOption}&quot; — Choose Exact Currency:
            </label>
            <select
              className="form-select"
              value={form.currencyCode}
              onChange={(e) => {
                const chosen = symbolCandidates.find((c) => c.code === e.target.value);
                if (chosen) applyCurrencyMaster(chosen);
              }}
            >
              <option value="">-- Select Exact Currency for {selectedSymbolOption} --</option>
              {symbolCandidates.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.code}) — {c.symbol}
                </option>
              ))}
            </select>
          </div>
        )}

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
        <SH>Contact Details &amp; Email OTP Verification</SH>
        <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr", gap: "0.75rem" }}>
          <div className="form-group">
            <label className={`form-label ${!isEditing ? "required" : ""}`}>Mobile No.</label>
            <div style={{ display: "flex", gap: "0.35rem" }}>
              {isIndia ? (
                <input
                  type="text"
                  readOnly
                  value="+91"
                  aria-label="Country Dialing Code"
                  className="form-input"
                  style={{ width: "62px", backgroundColor: "#f1f5f9", fontWeight: 600, textAlign: "center", flexShrink: 0 }}
                />
              ) : (
                <select
                  name="mobileCountryCode"
                  aria-label="Country Dialing Code"
                  className="form-select"
                  value={form.mobileCountryCode}
                  onChange={(e) => setForm((prev) => ({ ...prev, mobileCountryCode: e.target.value }))}
                  style={{ width: "110px", flexShrink: 0 }}
                >
                  {ISD_CODES.map((c) => (
                    <option key={c.code} value={c.code}>{c.code}</option>
                  ))}
                </select>
              )}
              <input
                type="text"
                name="mobile"
                inputMode="numeric"
                maxLength={isIndia ? 10 : 15}
                required={!isEditing}
                className="form-input"
                placeholder={isIndia ? "10-digit mobile (e.g. 9876543210)" : "Numeric mobile digits"}
                value={form.mobile}
                onChange={handleNumericFieldChange("mobile", "Mobile Number", {
                  exactLen: isIndia ? 10 : null,
                  maxLen: isIndia ? 10 : 15,
                })}
                style={fieldErrors.mobile ? { borderColor: "#ef4444", backgroundColor: "#fef2f2" } : {}}
              />
            </div>
            <FieldError message={fieldErrors.mobile} />
          </div>
          <div className="form-group">
            <label className="form-label">Phone No. (Landline)</label>
            <input
              type="text"
              name="phone"
              inputMode="numeric"
              maxLength={15}
              className="form-input"
              placeholder="Digits only (e.g. 08022282982)"
              value={form.phone}
              onChange={handleNumericFieldChange("phone", "Phone No.", { maxLen: 15 })}
              style={fieldErrors.phone ? { borderColor: "#ef4444", backgroundColor: "#fef2f2" } : {}}
            />
            <FieldError message={fieldErrors.phone} />
          </div>
          <div className="form-group">
            <label className="form-label">Fax No.</label>
            <input
              type="text"
              name="fax"
              inputMode="numeric"
              maxLength={15}
              className="form-input"
              placeholder="Digits only"
              value={form.fax}
              onChange={handleNumericFieldChange("fax", "Fax No.", { maxLen: 15 })}
              style={fieldErrors.fax ? { borderColor: "#ef4444", backgroundColor: "#fef2f2" } : {}}
            />
            <FieldError message={fieldErrors.fax} />
          </div>
        </div>

        {/* Email & OTP Verification Section */}
        <div
          style={{
            marginTop: "0.75rem",
            padding: "0.75rem 0.9rem",
            borderRadius: 8,
            backgroundColor: emailVerified ? "#f0fdf4" : "#f8fafc",
            border: `1px solid ${emailVerified ? "#86efac" : "#e2e8f0"}`,
          }}
        >
          <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr", gap: "0.75rem", alignItems: "start" }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className={`form-label ${!isEditing ? "required" : ""}`}>
                E-mail Address
                {emailVerified && (
                  <span style={{ marginLeft: 8, fontSize: "0.72rem", fontWeight: 700, color: "#15803d" }}>
                    ✓ Verified
                  </span>
                )}
              </label>
              <div style={{ display: "flex", gap: "0.4rem" }}>
                <input
                  type="email"
                  name="email"
                  required={!isEditing}
                  className="form-input"
                  placeholder="company@gmail.com or info@company.in"
                  value={form.email}
                  onChange={handleChange}
                  style={fieldErrors.email ? { borderColor: "#ef4444", backgroundColor: "#fef2f2" } : {}}
                />
                {!isEditing && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={handleSendOtp}
                    disabled={otpSending || otpCooldown > 0 || emailVerified || !validateStrictEmailClient(form.email).valid}
                    style={{ whiteSpace: "nowrap" }}
                  >
                    {otpSending
                      ? "Sending..."
                      : emailVerified
                        ? "Verified"
                        : otpCooldown > 0
                          ? `Resend (${otpCooldown}s)`
                          : otpSent
                            ? "Resend OTP"
                            : "Verify Email"}
                  </button>
                )}
              </div>
              <FieldError message={fieldErrors.email} />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Website</label>
              <input type="text" name="website" className="form-input" placeholder="https://www.company.com" value={form.website} onChange={handleChange} />
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">WhatsApp Number</label>
              <input
                type="text"
                name="whatsapp"
                inputMode="numeric"
                maxLength={isIndia ? 10 : 15}
                className="form-input"
                placeholder={isIndia ? "10-digit WhatsApp" : "Numeric WhatsApp"}
                value={form.whatsapp}
                onChange={handleNumericFieldChange("whatsapp", "WhatsApp Number", {
                  exactLen: isIndia ? 10 : null,
                  maxLen: isIndia ? 10 : 15,
                })}
                style={fieldErrors.whatsapp ? { borderColor: "#ef4444", backgroundColor: "#fef2f2" } : {}}
              />
              <FieldError message={fieldErrors.whatsapp} />
            </div>
          </div>

          {!isEditing && otpSent && !emailVerified && (
            <div style={{ marginTop: "0.7rem", paddingTop: "0.65rem", borderTop: "1px dashed #cbd5e1", display: "flex", flexWrap: "wrap", gap: "0.6rem", alignItems: "center" }}>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="Enter 6-digit OTP"
                aria-label="Email Verification OTP"
                className="form-input"
                value={otpInput}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, "").slice(0, 6);
                  setOtpInput(val);
                  if (otpError) setOtpError("");
                }}
                style={{ width: "170px", letterSpacing: "0.2em", fontWeight: 700, textAlign: "center" }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleVerifyOtp}
                disabled={otpVerifying || otpInput.length !== 6}
              >
                {otpVerifying ? "Verifying..." : "Confirm OTP"}
              </button>
              {otpExpiryCountdown > 0 ? (
                <span style={{ fontSize: "0.75rem", color: "#475569" }}>
                  Expires in <strong>{formatCountdown(otpExpiryCountdown)}</strong>
                </span>
              ) : (
                <span style={{ fontSize: "0.75rem", color: "#dc2626", fontWeight: 600 }}>
                  OTP expired — click Resend OTP
                </span>
              )}
            </div>
          )}

          {otpSuccess && (
            <div style={{ marginTop: 6, fontSize: "0.76rem", color: "#15803d", fontWeight: 600 }}>
              {otpSuccess}
            </div>
          )}
          {otpError && (
            <div style={{ marginTop: 6, fontSize: "0.76rem", color: "#dc2626", fontWeight: 600 }}>
              {otpError}
            </div>
          )}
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
                <input type="text" name="adminName" className="form-input" placeholder="e.g. Rajesh Sharma" value={form.adminName} onChange={handleChange} />
              </div>
              <div className="form-group">
                <label className="form-label">Admin Email</label>
                <input type="email" name="adminEmail" className="form-input" placeholder="admin@company.com" value={form.adminEmail} onChange={handleChange} autoComplete="off" />
              </div>
              <div className="form-group">
                <label className="form-label">Admin Password</label>
                <input type="password" name="adminPassword" className="form-input" placeholder="Min 8 characters" value={form.adminPassword} onChange={handleChange} autoComplete="new-password" />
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
              ["Company Name", form.name], ["Mailing Name", form.mailingName || form.name],
              ["FPO Code", form.fpoCode], ["Registered Under", form.registeredUnder],
              ["Date of Incorporation", form.dateOfIncorporation], ["CIN / Registration No.", form.cinNumber],
              ["Legal Name", form.legalName],
              ["PAN Number", form.pan], ["TAN Number", form.tanNumber],
              ["GST Registration Type", form.gstRegistrationType],
              ["GSTIN", form.gstin],
              ["PF Registration Code", form.pfRegistrationCode], ["ESIC Registration Code", form.esicRegistrationCode],
              ["PT No. (Org / Employer)", [form.ptOrganizationNo, form.ptEmployerNo].filter(Boolean).join(" / ")],
              ["Registered Address", form.address],
              ["Country / State / City", [form.country, form.state, form.city].filter(Boolean).join(", ")],
              ["Post Office / Area", form.postOffice],
              ["PIN / Postal Code", form.pinCode], ["Financial Year From", form.financialYearFrom],
              ["Books Beginning From", form.booksBeginningFrom],
              ["Currency Name", form.currencyFormalName],
              ["Currency Code & Symbol", `${form.currencyCode} (${form.currencySymbol})`],
              ["Decimal Places", form.decimalPlaces],
              ["Word After Decimal", form.wordRepresentingAmountAfterDecimal],
              ["Suffix Symbol", form.suffixSymbolToAmount ? "Yes" : "No"],
              ["Add Space", form.addSpaceBetweenAmountAndSymbol ? "Yes" : "No"],
              ["Show in Millions", form.showAmountInMillions ? "Yes" : "No"],
              ["Mobile", form.mobile ? `${form.mobileCountryCode} ${form.mobile}` : ""],
              ["Phone", form.phone], ["Fax", form.fax],
              ["Email", form.email ? `${form.email}${emailVerified ? " (Verified)" : ""}` : ""],
              ["Website", form.website], ["WhatsApp", form.whatsapp],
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
                if (idx <= step) {
                  setStep(idx);
                } else if (validateStep(step)) {
                  if (idx === step + 1 || checkStepReady(idx - 1)) {
                    setStep(idx);
                  }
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
              title={`Step ${idx + 1}: ${title}`}
            >
              {step > idx ? "✓" : idx + 1}
            </div>
            <span
              onClick={() => {
                if (idx <= step || checkStepReady(idx - 1)) setStep(idx);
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

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setForm(initialForm);
                setSelectedSymbolOption("₹");
                setSymbolCandidates([]);
                setPinLookupData(null);
                setPinLookupError("");
                setPinFallbackAllowed(false);
                setPinFallbackNotice("");
                setLocationConfirmed(false);
                setEmailVerified(false);
                setEmailVerificationToken("");
                setOtpSent(false);
                setOtpInput("");
                setOtpError("");
                setOtpSuccess("");
                setFieldErrors({});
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
                disabled={loading || pinLookupLoading || !currentStepReady}
                style={{ minWidth: "90px" }}
                title={!currentStepReady ? "Complete all mandatory validations on this step to proceed" : "Proceed to next step"}
              >
                {"Next →"}
              </button>
            )}
            {step === 3 && (
              <button
                ref={submitBtnRef}
                type="submit"
                className="btn btn-primary"
                disabled={loading || !allStepsReady}
              >
                {loading ? <span className="loading-spinner" /> : isEditing ? "Save Changes" : "Create Company"}
              </button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
