import React, { useEffect, useState } from 'react';
import { Upload, Download, FileSpreadsheet, AlertCircle, CheckCircle2, Sparkles } from 'lucide-react';
import api from '../services/api';
import StatusBadge from '../components/StatusBadge';
import { formatDate, formatDateTime, formatINR } from '../utils/format';

const ORDER_TEMPLATE = `order_id,order_date,customer_name,customer_reference,expected_amount,payment_status,payment_method
ORD001,2026-12-01,Aarav Mehta,CUST-AARAV-01,500.00,PENDING,UPI
ORD002,2026-12-01,Priya Sharma,CUST-PRIYA-02,1200.00,PENDING,UPI`;

const TXN_TEMPLATE = `transaction_id,transaction_date,reference_id,amount,transaction_type,payment_status,payer_reference,payment_method
TXN001,2026-12-01T10:12:00Z,ORD001,500.00,CREDIT,SUCCESS,aarav.mehta@okaxis,UPI
TXN002,2026-12-01T14:25:00Z,ORD002,1200.00,CREDIT,SUCCESS,priya.s@okicici,UPI`;

export default function ImportCenterPage() {
  const [importType, setImportType] = useState('ORDERS');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [columnMap, setColumnMap] = useState({});
  const [isSimulated, setIsSimulated] = useState(false);
  const [batches, setBatches] = useState([]);
  const [ordersList, setOrdersList] = useState([]);
  const [txnsList, setTxnsList] = useState([]);
  const [activeTab, setActiveTab] = useState('BATCHES');
  const [lastBatch, setLastBatch] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [dragOver, setDragOver] = useState(false);

  const loadBatches = async () => {
    try {
      const [bRes, oRes, tRes] = await Promise.all([
        api.get('/imports/batches'),
        api.get('/orders', { params: { limit: 100 } }),
        api.get('/transactions', { params: { limit: 100 } }),
      ]);
      setBatches(bRes.data.batches || []);
      setOrdersList(oRes.data.orders || []);
      setTxnsList(tRes.data.transactions || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadBatches();
  }, []);

  const downloadTemplate = (type) => {
    const content = type === 'ORDERS' ? ORDER_TEMPLATE : TXN_TEMPLATE;
    const blob = new Blob([content], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = type === 'ORDERS' ? 'paisaproof-orders-template.csv' : 'paisaproof-transactions-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const runPreview = async (selectedFile, targetType = importType, mapOverride = columnMap) => {
    if (!selectedFile) return;
    setError('');
    setLoadingPreview(true);
    setLastBatch(null);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('columnMap', JSON.stringify(mapOverride));
      const endpoint = targetType === 'ORDERS' ? '/orders/import/preview' : '/transactions/import/preview';
      const { data } = await api.post(endpoint, formData);
      setPreview(data);

      // Initialize default column mapping where headers match
      if (Object.keys(mapOverride).length === 0 && data.expectedHeaders) {
        const autoMap = {};
        for (const expected of data.expectedHeaders) {
          const match = data.headers.find((h) => h.toLowerCase() === expected.toLowerCase());
          if (match) autoMap[expected] = match;
        }
        setColumnMap(autoMap);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to parse CSV file.');
      setPreview(null);
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleFileSelected = (selectedFile) => {
    if (!selectedFile) return;
    setFile(selectedFile);
    setColumnMap({});
    runPreview(selectedFile, importType, {});
  };

  const handleConfirmImport = async () => {
    if (!file) return;
    setImporting(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('columnMap', JSON.stringify(columnMap));
      formData.append('isSimulated', String(isSimulated));
      const endpoint = importType === 'ORDERS' ? '/orders/import' : '/transactions/import';
      const { data } = await api.post(endpoint, formData);
      setLastBatch(data.batch);
      setFile(null);
      setPreview(null);
      await loadBatches();
    } catch (err) {
      setError(err.response?.data?.error || 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const handleLoadDemoDataset = async () => {
    setError('');
    setImporting(true);
    try {
      await api.post('/settings/load-demo-data');
      await loadBatches();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load simulated demo dataset.');
    } finally {
      setImporting(false);
    }
  };

  const downloadErrorReport = async (batchId) => {
    const res = await api.get(`/imports/batches/${batchId}/errors`, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `import-errors-${batchId.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Data Import Center</h1>
          <p className="text-sm text-slate-600">
            Upload Business Order CSVs and UPI/Bank Transaction CSVs with strict validation and duplicate protection.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadTemplate('ORDERS')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Orders CSV Template
          </button>
          <button
            type="button"
            onClick={() => downloadTemplate('TRANSACTIONS')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Transactions CSV Template
          </button>
          <button
            type="button"
            onClick={handleLoadDemoDataset}
            disabled={importing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-navy-900 hover:bg-navy-800 text-white text-xs font-semibold"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Load 10-Row Simulated Demo
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
          {error}
        </div>
      )}

      {lastBatch && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" aria-hidden="true" />
            <span>
              Imported <strong>{lastBatch.importedRows}</strong> of <strong>{lastBatch.totalRows}</strong> rows from{' '}
              <code>{lastBatch.fileName}</code> ({lastBatch.skippedRows} duplicates prevented, {lastBatch.invalidRows} invalid rows flagged).
            </span>
          </div>
          {(lastBatch.invalidRows > 0 || lastBatch.skippedRows > 0) && (
            <button
              type="button"
              onClick={() => downloadErrorReport(lastBatch.id)}
              className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              Download Error Report CSV
            </button>
          )}
        </div>
      )}

      {/* Upload Box */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <fieldset className="flex items-center gap-3">
            <legend className="visually-hidden">Select CSV import type</legend>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border cursor-pointer text-sm font-medium bg-slate-50 border-slate-200">
              <input
                type="radio"
                name="importType"
                value="ORDERS"
                checked={importType === 'ORDERS'}
                onChange={() => {
                  setImportType('ORDERS');
                  setPreview(null);
                  setFile(null);
                }}
              />
              Business Orders CSV
            </label>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border cursor-pointer text-sm font-medium bg-slate-50 border-slate-200">
              <input
                type="radio"
                name="importType"
                value="TRANSACTIONS"
                checked={importType === 'TRANSACTIONS'}
                onChange={() => {
                  setImportType('TRANSACTIONS');
                  setPreview(null);
                  setFile(null);
                }}
              />
              UPI / Bank Transactions CSV
            </label>
          </fieldset>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
            <input
              type="checkbox"
              checked={isSimulated}
              onChange={(e) => setIsSimulated(e.target.checked)}
            />
            Flag uploaded batch as simulated test data
          </label>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFileSelected(e.dataTransfer.files?.[0]);
          }}
          className={`border-2 border-dashed rounded-xl p-8 text-center transition ${
            dragOver ? 'border-blue-500 bg-blue-50/60' : 'border-slate-300 bg-slate-50/50'
          }`}
        >
          <Upload className="w-8 h-8 mx-auto text-blue-600 mb-2" aria-hidden="true" />
          <p className="text-sm font-semibold text-slate-800">
            Drag and drop your {importType === 'ORDERS' ? 'Orders' : 'Transactions'} CSV here
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Invalid rows are never silently discarded — you can inspect and download an error report.
          </p>
          <label className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer">
            <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
            Choose CSV File
            <input
              type="file"
              accept=".csv,text/csv"
              className="visually-hidden"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
            />
          </label>
        </div>

        {loadingPreview && <p className="text-sm text-slate-600">Validating CSV rows...</p>}

        {preview && (
          <div className="space-y-5 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">CSV Preview & Column Mapping</h2>
                <p className="text-xs text-slate-600">
                  File: <strong>{preview.fileName}</strong> • {preview.totalRows} rows •{' '}
                  <span className="text-emerald-700 font-semibold">{preview.validCount} valid</span> •{' '}
                  <span className="text-rose-700 font-semibold">{preview.invalidCount} invalid</span>
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => runPreview(file, importType, columnMap)}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Re-validate Mapping
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={importing || preview.validCount === 0}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {importing ? 'Importing...' : `Import ${preview.validCount} Valid Rows`}
                </button>
              </div>
            </div>

            {/* Column Mapping Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
              {preview.expectedHeaders.map((expected) => (
                <div key={expected}>
                  <label
                    htmlFor={`map-${expected}`}
                    className="block text-[11px] font-semibold text-slate-600 mb-1"
                  >
                    {expected}
                  </label>
                  <select
                    id={`map-${expected}`}
                    value={columnMap[expected] || ''}
                    onChange={(e) =>
                      setColumnMap((prev) => ({ ...prev, [expected]: e.target.value }))
                    }
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">-- Select column --</option>
                    {preview.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            {preview.invalidRows?.length > 0 && (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200">
                <div className="flex items-center gap-2 text-sm font-bold text-rose-800 mb-2">
                  <AlertCircle className="w-4 h-4" aria-hidden="true" />
                  Detected {preview.invalidRows.length} Invalid Row(s)
                </div>
                <ul className="space-y-1 text-xs text-rose-700 max-h-40 overflow-y-auto">
                  {preview.invalidRows.map((r) => (
                    <li key={r.rowNumber}>
                      <strong>Row {r.rowNumber}:</strong> {r.errors.join(', ')}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="table-wrapper border border-slate-200 rounded-xl" tabIndex={0} role="region" aria-label="CSV preview rows">
              <table className="text-xs text-left">
                <caption className="visually-hidden">First 10 rows of uploaded CSV</caption>
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    {preview.headers.map((h) => (
                      <th key={h} scope="col" className="px-3 py-2 font-semibold border-b border-slate-200">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.previewRows.map((row, idx) => (
                    <tr key={idx}>
                      {preview.headers.map((h) => (
                        <td key={h} className="px-3 py-2 whitespace-nowrap text-slate-700">
                          {row[h] || '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Import History & Imported Records Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-slate-900">Imported Data & Batch History</h2>
          <div className="flex gap-2" role="tablist" aria-label="Imported data views">
            {[
              { id: 'BATCHES', label: `Import Batches (${batches.length})` },
              { id: 'ORDERS', label: `Orders (${ordersList.length})` },
              { id: 'TRANSACTIONS', label: `Transactions (${txnsList.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  activeTab === tab.id ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {activeTab === 'BATCHES' && (
          <div className="table-wrapper border border-slate-200 rounded-xl" tabIndex={0} role="region" aria-labelledby="batches-cap">
            <table className="text-sm text-left">
              <caption id="batches-cap" className="visually-hidden">
                History of CSV import batches
              </caption>
              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">File</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Type</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Imported / Total</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Duplicates Skipped</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Invalid</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Date</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Error Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {b.fileName}
                      {b.isSimulated && (
                        <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-blue-50 text-blue-700 border border-blue-200">
                          SIMULATED
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={b.type} />
                    </td>
                    <td className="px-4 py-3">
                      {b.importedRows} / {b.totalRows}
                    </td>
                    <td className="px-4 py-3">{b.skippedRows}</td>
                    <td className="px-4 py-3 text-rose-600 font-semibold">{b.invalidRows}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{formatDateTime(b.createdAt)}</td>
                    <td className="px-4 py-3">
                      {b.invalidRows > 0 || b.skippedRows > 0 ? (
                        <button
                          type="button"
                          onClick={() => downloadErrorReport(b.id)}
                          className="text-xs font-semibold text-blue-600 hover:underline"
                        >
                          Download CSV
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Clean</span>
                      )}
                    </td>
                  </tr>
                ))}
                {batches.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-sm text-slate-500">
                      No CSV imports recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'ORDERS' && (
          <div className="table-wrapper border border-slate-200 rounded-xl" tabIndex={0} role="region" aria-labelledby="orders-cap">
            <table className="text-sm text-left">
              <caption id="orders-cap" className="visually-hidden">Imported business orders</caption>
              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Order ID</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Date</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Customer</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Reference</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Expected Amount</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Method</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ordersList.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-xs">{o.orderCode}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{formatDate(o.orderDate)}</td>
                    <td className="px-4 py-3 font-medium">{o.customerName}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{o.customerReference || '—'}</td>
                    <td className="px-4 py-3 font-semibold">{formatINR(o.expectedAmount)}</td>
                    <td className="px-4 py-3 text-xs">{o.paymentMethod}</td>
                    <td className="px-4 py-3"><StatusBadge value={o.paymentStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activeTab === 'TRANSACTIONS' && (
          <div className="table-wrapper border border-slate-200 rounded-xl" tabIndex={0} role="region" aria-labelledby="txns-cap">
            <table className="text-sm text-left">
              <caption id="txns-cap" className="visually-hidden">Imported payment transactions</caption>
              <thead className="bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Txn ID</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Timestamp</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Reference ID</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Payer Ref</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Amount</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Method</th>
                  <th scope="col" className="px-4 py-3 border-b border-slate-200">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {txnsList.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3 font-mono font-semibold text-xs">{t.transactionCode}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{formatDateTime(t.transactionDate)}</td>
                    <td className="px-4 py-3 font-mono text-xs">{t.referenceId || '—'}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{t.payerReference || '—'}</td>
                    <td className="px-4 py-3 font-semibold">{formatINR(t.amount)}</td>
                    <td className="px-4 py-3 text-xs">{t.paymentMethod}</td>
                    <td className="px-4 py-3"><StatusBadge value={t.paymentStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
