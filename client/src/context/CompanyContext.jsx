import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { companiesApi } from '../api/companies.js';
import { useAuth } from './AuthContext.jsx';

const CompanyContext = createContext(null);

export function CompanyProvider({ children }) {
  const { isAuthenticated, user } = useAuth();
  const [companies, setCompanies] = useState([]);
  const [selectedCompany, setSelectedCompany] = useState(null);
  const [loading, setLoading] = useState(false);

  const refreshCompanies = useCallback(async () => {
    if (!isAuthenticated) {
      setCompanies([]);
      setSelectedCompany(null);
      return;
    }

    try {
      setLoading(true);
      const res = await companiesApi.list({ limit: 100 });
      const activeList = res.companies || [];
      setCompanies(activeList);

      // Restore active company or select first available
      const savedCompanyId = localStorage.getItem('fids_active_company_id');
      const matched = activeList.find((c) => c._id === savedCompanyId);

      if (matched) {
        setSelectedCompany(matched);
      } else if (activeList.length > 0) {
        setSelectedCompany(activeList[0]);
        localStorage.setItem('fids_active_company_id', activeList[0]._id);
      } else {
        setSelectedCompany(null);
        localStorage.removeItem('fids_active_company_id');
      }
    } catch (err) {
      console.warn('[CompanyContext] Failed to load accessible companies:', err.message);
      setCompanies([]);
      setSelectedCompany(null);
      localStorage.removeItem('fids_active_company_id');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    refreshCompanies();
  }, [refreshCompanies, user]);

  const selectCompany = (companyOrId) => {
    if (!companyOrId) {
      setSelectedCompany(null);
      localStorage.removeItem('fids_active_company_id');
      return;
    }

    const companyObj =
      typeof companyOrId === 'string'
        ? companies.find((c) => c._id === companyOrId)
        : companyOrId;

    if (companyObj) {
      setSelectedCompany(companyObj);
      localStorage.setItem('fids_active_company_id', companyObj._id);
    }
  };

  return (
    <CompanyContext.Provider
      value={{
        companies,
        selectedCompany,
        setSelectedCompany: selectCompany,
        refreshCompanies,
        loading,
      }}
    >
      {children}
    </CompanyContext.Provider>
  );
}

export function useCompany() {
  const context = useContext(CompanyContext);
  if (!context) {
    throw new Error('useCompany must be used within a CompanyProvider');
  }
  return context;
}
