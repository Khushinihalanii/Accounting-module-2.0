import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Lock, Mail, ShieldAlert, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useSystemSettings } from '../context/SystemSettingsContext.jsx';

export default function LoginPage() {
  const { login, setupRequired, connectionError } = useAuth();
  const { settings } = useSystemSettings();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const displayedError = error || connectionError?.message || '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await login({ email, password });
      navigate('/');
    } catch (err) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#0f172a',
        padding: '1.5rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '420px',
          backgroundColor: '#ffffff',
          borderRadius: '16px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2), 0 8px 10px -6px rgba(0, 0, 0, 0.2)',
          padding: '2.25rem',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          {settings?.branding?.logoUrl ? (
            <img
              src={settings.branding.logoUrl}
              alt={settings.branding.erpName || 'ERP'}
              style={{
                height: '52px',
                maxWidth: '180px',
                objectFit: 'contain',
                marginBottom: '0.85rem',
              }}
            />
          ) : (
            <div
              style={{
                display: 'inline-flex',
                padding: '0.65rem 1rem',
                backgroundColor: settings?.theme?.primaryColor || '#2563eb',
                color: 'white',
                fontWeight: 800,
                fontSize: '1.25rem',
                borderRadius: '8px',
                letterSpacing: '0.05em',
                marginBottom: '1rem',
              }}
            >
              {settings?.branding?.erpName || 'FIDS'}
            </div>
          )}
          <h2 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.35rem' }}>
            {settings?.branding?.erpSubtitle || 'Accounting ERP'}
          </h2>
          <p style={{ fontSize: '0.85rem', color: '#64748b' }}>
            Sign in to access your enterprise accounts
          </p>
        </div>

        {setupRequired && (
          <div
            style={{
              padding: '0.85rem',
              backgroundColor: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: '8px',
              marginBottom: '1.25rem',
              fontSize: '0.85rem',
              color: '#b45309',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <span>Initial setup required: No Super Admin account detected.</span>
            <Link
              to="/setup"
              style={{
                color: '#2563eb',
                fontWeight: 600,
                textDecoration: 'underline',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
              }}
            >
              Initialize Super Admin <ArrowRight size={14} />
            </Link>
          </div>
        )}

        {displayedError && (
          <div
            style={{
              padding: '0.85rem',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '8px',
              marginBottom: '1.25rem',
              fontSize: '0.85rem',
              color: '#b91c1c',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <ShieldAlert size={16} style={{ flexShrink: 0 }} />
            <span>{displayedError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label required">Email Address or Username</label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                required
                className="form-input"
                style={{ paddingLeft: '2.5rem' }}
                placeholder="admin or admin@fids.local"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Mail
                size={16}
                color="#94a3b8"
                style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: '1.5rem' }}>
            <label className="form-label required">Password</label>
            <div style={{ position: 'relative' }}>
              <input
                type="password"
                required
                className="form-input"
                style={{ paddingLeft: '2.5rem' }}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Lock
                size={16}
                color="#94a3b8"
                style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary"
            style={{ width: '100%', padding: '0.75rem', fontSize: '0.95rem' }}
          >
            {loading ? <span className="loading-spinner" /> : 'Sign In to Dashboard'}
          </button>
        </form>
      </div>
    </div>
  );
}
