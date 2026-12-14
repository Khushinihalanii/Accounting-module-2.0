import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ShieldCheck, Key, User, Mail, Lock, ArrowLeft } from 'lucide-react';
import { authApi } from '../api/auth.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function SetupAdminPage() {
  const navigate = useNavigate();
  const { setSetupRequired } = useAuth();

  const [form, setForm] = useState({
    name: 'Super Administrator',
    email: 'Admin@fids.local',
    password: '',
    confirmPassword: '',
    setupKey: '',
  });

  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setLoading(true);

    try {
      await authApi.setupAdmin({
        name: form.name,
        email: form.email,
        password: form.password,
        setupKey: form.setupKey,
      });

      setSuccess(true);
      setSetupRequired(false);
      setTimeout(() => {
        navigate('/login');
      }, 2000);
    } catch (err) {
      setError(err.message || 'Setup failed. Please verify your Super Admin setup key.');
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
          maxWidth: '480px',
          backgroundColor: '#ffffff',
          borderRadius: '16px',
          padding: '2.25rem',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <div
            style={{
              display: 'inline-flex',
              padding: '0.65rem',
              backgroundColor: '#eff6ff',
              color: '#2563eb',
              borderRadius: '50%',
              marginBottom: '0.75rem',
            }}
          >
            <ShieldCheck size={32} />
          </div>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' }}>
            Initialize Super Admin
          </h2>
          <p style={{ fontSize: '0.825rem', color: '#64748b', marginTop: '0.25rem' }}>
            One-time administrative bootstrap protected by the server setup key
          </p>
        </div>

        {error && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '8px',
              marginBottom: '1.25rem',
              fontSize: '0.85rem',
              color: '#b91c1c',
            }}
          >
            {error}
          </div>
        )}

        {success && (
          <div
            style={{
              padding: '0.75rem 1rem',
              backgroundColor: '#ecfdf5',
              border: '1px solid #a7f3d0',
              borderRadius: '8px',
              marginBottom: '1.25rem',
              fontSize: '0.85rem',
              color: '#047857',
            }}
          >
            Super Admin initialized successfully! Redirecting to login...
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label required">Administrator Name</label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                required
                className="form-input"
                style={{ paddingLeft: '2.5rem' }}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
              <User size={16} color="#94a3b8" style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }} />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label required">Administrator Email</label>
            <div style={{ position: 'relative' }}>
              <input
                type="email"
                required
                readOnly
                className="form-input"
                style={{ paddingLeft: '2.5rem', backgroundColor: '#f8fafc', cursor: 'not-allowed' }}
                value={form.email}
              />
              <Mail size={16} color="#94a3b8" style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }} />
            </div>
            <p className="form-hint">Fixed single canonical Super Admin account: Admin@fids.local</p>
          </div>

          <div className="form-group">
            <label className="form-label required">Master Password</label>
            <div style={{ position: 'relative' }}>
              <input
                type="password"
                required
                className="form-input"
                style={{ paddingLeft: '2.5rem' }}
                placeholder="Minimum 8 characters"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
              <Lock size={16} color="#94a3b8" style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }} />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label required">Confirm Password</label>
            <div style={{ position: 'relative' }}>
              <input
                type="password"
                required
                className="form-input"
                style={{ paddingLeft: '2.5rem' }}
                value={form.confirmPassword}
                onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
              />
              <Lock size={16} color="#94a3b8" style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }} />
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: '1.5rem' }}>
            <label className="form-label required">Super Admin Setup Secret Key</label>
            <div style={{ position: 'relative' }}>
              <input
                type="password"
                required
                className="form-input"
                style={{ paddingLeft: '2.5rem' }}
                placeholder="Configured in server .env"
                value={form.setupKey}
                onChange={(e) => setForm({ ...form, setupKey: e.target.value })}
              />
              <Key size={16} color="#94a3b8" style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }} />
            </div>
            <p className="form-hint">Matches SUPER_ADMIN_SETUP_KEY from server environment.</p>
          </div>

          <button
            type="submit"
            disabled={loading || success}
            className="btn btn-primary"
            style={{ width: '100%', padding: '0.75rem' }}
          >
            {loading ? <span className="loading-spinner" /> : 'Complete Super Admin Setup'}
          </button>

          <div style={{ textAlign: 'center', marginTop: '1rem' }}>
            <Link
              to="/login"
              style={{
                fontSize: '0.825rem',
                color: '#64748b',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                textDecoration: 'none',
              }}
            >
              <ArrowLeft size={14} /> Back to Sign In
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
