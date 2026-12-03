import React from 'react';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import { CompanyProvider } from './context/CompanyContext.jsx';
import { BranchProvider } from './context/BranchContext.jsx';
import { NotificationProvider } from './context/NotificationContext.jsx';
import { SystemSettingsProvider } from './context/SystemSettingsContext.jsx';
import ErrorBoundary from './components/common/ErrorBoundary.jsx';
import AppRoutes from './routes/AppRoutes.jsx';
import './styles/index.css';

export default function App() {
  return (
    <ErrorBoundary title="FIDS ERP Application Shell Error">
      <NotificationProvider>
        <BrowserRouter>
          <AuthProvider>
            <CompanyProvider>
              <SystemSettingsProvider>
                <BranchProvider>
                  <AppRoutes />
                </BranchProvider>
              </SystemSettingsProvider>
            </CompanyProvider>
          </AuthProvider>
        </BrowserRouter>
      </NotificationProvider>
    </ErrorBoundary>
  );
}
