import { useAuth } from '../../../context/AuthContext.jsx';

/** Filters and page of the Item Master list when it is opened. */
export const NEW_LIST_VIEW = { search: '', category: '', itemGroup: '', status: '', page: 1 };

/** The same permissions the stock item API asks for. */
export function useStockItemRights() {
  const { hasPermission } = useAuth();
  return {
    canCreate: hasPermission('ledgers.create') || hasPermission('companies.create'),
    canEdit: hasPermission('ledgers.update') || hasPermission('companies.update'),
    canDelete: hasPermission('ledgers.delete') || hasPermission('companies.update'),
  };
}
