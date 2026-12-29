import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { inventoryMastersApi } from '../../../api/inventory.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import { useCompany } from '../../../context/CompanyContext.jsx';
import UomForm from './UomForm.jsx';
import UomList from './UomList.jsx';
import '../stockItems/stockItems.css';

const NEW_LIST_VIEW = { search: '', uomType: '', status: '', page: 1 };

/** Opens a unit through the address: ?uom=new, ?uom=<id> or ?uom=<id>&edit=1 */
export default function UomMasterPage() {
  const { selectedCompany } = useCompany();
  return selectedCompany?._id ? <UomMaster key={selectedCompany._id} companyId={selectedCompany._id} /> : null;
}

function UomMaster({ companyId }) {
  const [searchParams] = useSearchParams();
  const uomId = searchParams.get('uom') || '';
  // Kept here, so the filters are still there after a unit was opened and closed
  const [view, setView] = useState(NEW_LIST_VIEW);
  const [options, setOptions] = useState({ uomTypes: [], convertibleTypes: [] });

  useEffect(() => {
    inventoryMastersApi.getUomOptions(companyId).then(setOptions, () => {});
  }, [companyId]);

  // The same permissions the UOM API asks for
  const { hasPermission } = useAuth();
  const allowed = (...keys) => keys.some((key) => hasPermission(key));
  const rights = {
    canCreate: allowed('inventory_management.create', 'ledgers.create', 'companies.create'),
    canEdit: allowed('inventory_management.update', 'ledgers.update', 'companies.update'),
    canDelete: allowed('inventory_management.delete', 'ledgers.delete', 'companies.update'),
  };

  return (
    <div style={{ maxWidth: 1400, margin: '0 auto' }}>
      {uomId ? (
        <UomForm key={uomId} companyId={companyId} uomId={uomId} isEditing={searchParams.get('edit') === '1'} rights={rights} options={options} />
      ) : (
        <UomList companyId={companyId} rights={rights} uomTypes={options.uomTypes} view={view} onViewChange={setView} />
      )}
    </div>
  );
}
