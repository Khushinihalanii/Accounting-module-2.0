import React, { useState, useEffect } from 'react';
import {
  Boxes,
  ShoppingCart,
  Store,
  Factory,
  UsersRound,
  BarChart3,
  FileBarChart2,
  Briefcase,
  ChevronDown,
  ChevronRight,
  Clock,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSystemSettings } from '../../context/SystemSettingsContext.jsx';
import { useSidebarAccordion } from '../../hooks/useSidebarAccordion.js';
import './EnterpriseModulesMenu.css';

const PLANNED_ENTERPRISE_MODULES = [
  {
    id: 'inventory_management',
    label: 'Inventory Management',
    icon: Boxes,
    description: 'Stock items, warehouses, batches, stock transfers, and real-time valuation.',
  },
  {
    id: 'purchasing',
    label: 'Purchasing',
    icon: ShoppingCart,
    description: 'Purchase requisitions, RFQs, purchase orders, GRN, and supplier procurement workflows.',
  },
  {
    id: 'sales_distribution',
    label: 'Sales And Distribution',
    icon: Store,
    description: 'Quotations, sales orders, dispatch notes, delivery challans, and distribution.',
  },
  {
    id: 'production_management',
    label: 'Production Management',
    icon: Factory,
    description: 'Bill of Materials (BOM), work orders, production scheduling, and shop-floor tracking.',
  },
  {
    id: 'hr_payroll',
    label: 'HR And Payroll',
    icon: UsersRound,
    description: 'Employee directory, attendance, leave management, payroll processing, and statutory filings.',
  },
  {
    id: 'mis',
    label: 'MIS',
    icon: BarChart3,
    description: 'Management Information System executive analytics and business intelligence.',
    children: [
      {
        id: 'mis_reports',
        label: 'MIS Reports',
        icon: FileBarChart2,
        description: 'Executive MIS intelligence, variance analytics, and management pack reports.',
      },
    ],
  },
  {
    id: 'crm',
    label: 'CRM',
    icon: Briefcase,
    description: 'Customer relationship pipeline, lead stages, and opportunity tracking.',
  },
];

export default function EnterpriseModulesMenu({ accordion = null }) {
  const { isSuperAdmin, hasPermission } = useAuth();
  const { settings, isModuleVisible } = useSystemSettings();
  const localAccordion = useSidebarAccordion();
  const { isOpen, toggle } = accordion || localAccordion;

  const [activeComingSoonModule, setActiveComingSoonModule] = useState(null);

  useEffect(() => {
    if (!activeComingSoonModule) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActiveComingSoonModule(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeComingSoonModule]);

  if (settings?.modules?.showComingSoonModules === false && !isSuperAdmin) {
    return null;
  }

  const canShowModule = (mod) => {
    if (!isSuperAdmin && settings?.modules?.showComingSoonModules === false) {
      return false;
    }
    const visibleByPolicy = isModuleVisible(mod.id);
    if (!visibleByPolicy) return false;
    if (mod.id === 'crm') {
      return isSuperAdmin && hasPermission('crm.read');
    }
    if (isSuperAdmin) {
      return false;
    }
    return (
      hasPermission(`${mod.id}.read`) ||
      hasPermission(`${mod.id}.manage`)
    );
  };

  const hasVisibleDescendant = (mod) => {
    if (canShowModule(mod)) return true;
    if (Array.isArray(mod.children)) {
      return mod.children.some((child) => hasVisibleDescendant(child));
    }
    return false;
  };

  const visibleModules = PLANNED_ENTERPRISE_MODULES.filter((mod) => hasVisibleDescendant(mod));

  if (visibleModules.length === 0) {
    return null;
  }

  const showBadges = settings?.layout?.showModuleBadges !== false;

  // Recursive renderer ensuring any nested planned module starts collapsed and toggles cleanly
  const renderModuleNode = (mod, depth = 0) => {
    const Icon = mod.icon;
    const visibleChildren = Array.isArray(mod.children)
      ? mod.children.filter((c) => hasVisibleDescendant(c))
      : [];
    const hasChildren = visibleChildren.length > 0;
    const expanded = hasChildren && isOpen(mod.id);

    if (hasChildren) {
      return (
        <div key={mod.id} className="enterprise-module-group">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => toggle(mod.id)}
            className={`nav-item enterprise-nav-btn ${depth > 0 ? 'enterprise-submenu-item' : ''}`}
            title={`${mod.label} (Coming Soon)`}
          >
            <span className="enterprise-nav-label-wrap">
              <Icon size={depth > 0 ? 15 : 16} />
              <span>{mod.label}</span>
            </span>
            <span className="enterprise-nav-right">
              {showBadges && <span className="enterprise-soon-pill">Soon</span>}
              {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </span>
          </button>

          {expanded && (
            <div className="enterprise-submenu">
              {visibleChildren.map((child) => renderModuleNode(child, depth + 1))}
            </div>
          )}
        </div>
      );
    }

    return (
      <button
        key={mod.id}
        type="button"
        onClick={() => setActiveComingSoonModule(mod)}
        className={`nav-item enterprise-nav-btn ${activeComingSoonModule?.id === mod.id ? 'active' : ''} ${depth > 0 ? 'enterprise-submenu-item' : ''}`}
        title={`${mod.label} (Coming Soon)`}
      >
        <span className="enterprise-nav-label-wrap">
          <Icon size={depth > 0 ? 15 : 16} />
          <span>{mod.label}</span>
        </span>
        {showBadges && <span className="enterprise-soon-pill">Soon</span>}
      </button>
    );
  };

  return (
    <>
      <div className="enterprise-modules-wrapper" aria-label="Enterprise ERP Modules">
        {visibleModules.map((mod) => renderModuleNode(mod, 0))}
      </div>

      {activeComingSoonModule && (
        <div
          className="enterprise-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="enterprise-coming-soon-title"
          onClick={() => setActiveComingSoonModule(null)}
        >
          <div
            className="enterprise-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="enterprise-modal-header">
              <div className="enterprise-modal-badge">
                <Clock size={14} />
                <span>Upcoming ERP Module</span>
              </div>
              <button
                type="button"
                className="enterprise-modal-close"
                onClick={() => setActiveComingSoonModule(null)}
                aria-label="Close Coming Soon popup"
              >
                <X size={16} />
              </button>
            </div>

            <div className="enterprise-modal-body">
              <div className="enterprise-modal-icon-ring">
                <Sparkles size={26} />
              </div>
              <h3 id="enterprise-coming-soon-title" className="enterprise-modal-title">
                {activeComingSoonModule.label}
              </h3>
              <p className="enterprise-modal-subtitle">
                This module is currently under development and will be available soon.
              </p>
              {activeComingSoonModule.description && (
                <p className="enterprise-modal-desc">
                  {activeComingSoonModule.description}
                </p>
              )}
            </div>

            <div className="enterprise-modal-footer">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setActiveComingSoonModule(null)}
                style={{ minWidth: '110px' }}
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
