/**
 * Client-side Role Templates configuration for FIDS Accounting ERP.
 * Default business role templates have been removed by RBAC policy; Company Admins define
 * custom roles explicitly per company.
 */

export const ROLE_TEMPLATES = [];

export function getTemplatePermissions() {
  return [];
}

export function detectTemplateKey() {
  return 'custom';
}
