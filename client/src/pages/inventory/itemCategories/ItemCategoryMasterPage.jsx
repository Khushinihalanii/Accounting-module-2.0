import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext.jsx';
import { useCompany } from '../../../context/CompanyContext.jsx';
import ItemCategoryForm from './ItemCategoryForm.jsx';
import ItemCategoryList from './ItemCategoryList.jsx';
import '../stockItems/stockItems.css';

const NEW_LIST_VIEW = { search: '', parent: '', status: '', page: 1 };

/** Opens a category through the address: ?category=new, ?category=<id> or ?category=<id>&edit=1 */
export default function ItemCategoryMasterPage() {
  const { selectedCompany } = useCompany();
  return selectedCompany?._id ? <ItemCategoryMaster key={selectedCompany._id} companyId={selectedCompany._id} /> : null;
}

function ItemCategoryMaster({ companyId }) {
  const [searchParams] = useSearchParams();
  const categoryId = searchParams.get('category') || '';
  // Kept here, so the filters are still there after a category was opened and closed
  const [view, setView] = useState(NEW_LIST_VIEW);

  // The same permissions the category API asks for
  const { hasPermission } = useAuth();
  const allowed = (...keys) => keys.some((key) => hasPermission(key));
  const rights = {
    canCreate: allowed('inventory_management.create', 'ledgers.create', 'companies.create'),
    canEdit: allowed('inventory_management.update', 'ledgers.update', 'companies.update'),
    canDelete: allowed('inventory_management.delete', 'ledgers.delete', 'companies.update'),
  };

  return (
    <div style={{ maxWidth: 1400, margin: '0 auto' }}>
      {categoryId ? (
        <ItemCategoryForm key={categoryId} companyId={companyId} categoryId={categoryId} isEditing={searchParams.get('edit') === '1'} rights={rights} />
      ) : (
        <ItemCategoryList companyId={companyId} rights={rights} view={view} onViewChange={setView} />
      )}
    </div>
  );
}
