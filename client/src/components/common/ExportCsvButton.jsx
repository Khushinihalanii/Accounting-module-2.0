import React, { useRef, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { downloadCsvBlob } from '../../utils/urlSanitizer.js';
import { buildMasterCsv } from '../../utils/masterExport.js';
import { notify } from '../../utils/notificationStore.js';

/**
 * The Export CSV button of every master page.
 *
 * `load()` returns all records that match the page's current search and filters. The button stays clickable when the
 * list is empty and says so, instead of being greyed out without a reason.
 */
export default function ExportCsvButton({
  filename,
  columns,
  load,
  recordLabel = 'records',
  companyId,
  className = 'btn btn-secondary',
  style,
  iconSize = 16,
}) {
  const [exporting, setExporting] = useState(false);
  const busy = useRef(false);

  const handleExport = async () => {
    if (busy.current) return;
    if (companyId !== undefined && !companyId) {
      notify.warning('Please select a company before exporting.');
      return;
    }
    busy.current = true;
    setExporting(true);
    try {
      const records = await load();
      if (!records.length) {
        notify.info(`No ${recordLabel} to export for the current search and filters.`);
        return;
      }
      downloadCsvBlob(filename, buildMasterCsv(columns, records));
      notify.success(`${records.length} ${recordLabel} exported to ${filename}.`);
    } catch (err) {
      notify.error(`Export failed: ${err?.message || 'please check your connection and try again.'}`);
    } finally {
      busy.current = false;
      setExporting(false);
    }
  };

  return (
    <button
      type="button"
      className={className}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, ...style }}
      onClick={handleExport}
      disabled={exporting}
      aria-busy={exporting}
      title="Download all records matching the current search and filters"
    >
      {exporting ? <Loader2 size={iconSize} className="spin" /> : <Download size={iconSize} />}
      <span>{exporting ? 'Exporting…' : 'Export CSV'}</span>
    </button>
  );
}
