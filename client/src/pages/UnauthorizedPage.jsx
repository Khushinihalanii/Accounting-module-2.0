import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ShieldAlert, ArrowLeft, Lock, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function UnauthorizedPage({
  reason = 'You do not have permission to access this module or page.',
  requiredPermission = null,
}) {
  const { user, isSuperAdmin, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const isBreederPath = location.pathname.startsWith('/breeder');

  const roleName =
    user?.roles?.[0]?.name ||
    user?.role?.name ||
    (isSuperAdmin ? 'Super Admin' : user?.isCompanyAdmin ? 'Company Admin' : 'User');

  return (
    <div
      className="content-scrollable"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: 'calc(100vh - 140px)',
        padding: '2rem 1rem',
      }}
    >
      <div
        className="card"
        style={{
          maxWidth: '540px',
          width: '100%',
          padding: '2.25rem 2rem',
          textAlign: 'center',
          borderTop: '4px solid #dc2626',
          backgroundColor: '#ffffff',
        }}
      >
        <div
          style={{
            width: '56px',
            height: '56px',
            borderRadius: '14px',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#dc2626',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1.25rem',
          }}
        >
          <ShieldAlert size={28} />
        </div>

        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '0.2rem 0.65rem',
            borderRadius: '999px',
            backgroundColor: '#fef2f2',
            color: '#b91c1c',
            fontSize: '0.72rem',
            fontWeight: 700,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            marginBottom: '0.75rem',
          }}
        >
          <Lock size={12} />
          Access Restricted (403)
        </div>

        <h1
          style={{
            fontSize: '1.35rem',
            fontWeight: 700,
            color: '#0f172a',
            marginBottom: '0.5rem',
          }}
        >
          Unauthorized Access
        </h1>

        <p
          style={{
            fontSize: '0.9rem',
            color: '#475569',
            lineHeight: 1.55,
            marginBottom: '1.25rem',
          }}
        >
          {reason}
        </p>

        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            padding: '0.85rem 1rem',
            textAlign: 'left',
            fontSize: '0.8rem',
            color: '#475569',
            marginBottom: '1.5rem',
            display: 'grid',
            gap: '0.35rem',
          }}
        >
          <div>
            <strong style={{ color: '#0f172a' }}>Signed-in Role:</strong> {roleName}
          </div>
          <div>
            <strong style={{ color: '#0f172a' }}>Requested Route:</strong>{' '}
            <code style={{ color: '#1e293b', backgroundColor: '#e2e8f0', padding: '0.1rem 0.35rem', borderRadius: '4px' }}>
              {location.pathname}
            </code>
          </div>
          {requiredPermission && (
            <div>
              <strong style={{ color: '#0f172a' }}>Required Permission:</strong>{' '}
              <code style={{ color: '#1e293b', backgroundColor: '#e2e8f0', padding: '0.1rem 0.35rem', borderRadius: '4px' }}>
                {Array.isArray(requiredPermission) ? requiredPermission.join(' or ') : requiredPermission}
              </code>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {isBreederPath ? (
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/breeder/login', { replace: true });
              }}
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', backgroundColor: '#059669', borderColor: '#059669' }}
            >
              <LogOut size={16} />
              Sign In with Supervisor Account
            </button>
          ) : (
            <Link
              to="/"
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <ArrowLeft size={16} />
              Return to Dashboard
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
