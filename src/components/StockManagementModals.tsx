import React, { useState } from 'react';
import JsBarcode from 'jsbarcode';
import { History, Loader2, Save, Truck, X } from 'lucide-react';
import {
  Branch,
  DeviceGrade,
  DeviceStatus,
  LedgerEntry,
  PhoneDevice,
  StockTransfer,
  Transaction
} from '../types/models';
import { formatCurrency, formatDateTime } from '../services/gstAndMath';
import { formatStockStatusLabel, parseStockStatusInput } from '../data/standardStockSchema';
import { formatBrandModelLabel, formatMemorySize } from '../utils/stockDisplay';

export type LabelSizeKey = '50x25' | '38x25';
export type ImeiDisplayMode = 'full' | 'last5';

export interface LabelStickerConfig {
  size: LabelSizeKey;
  shopName: string;
  showShopName: boolean;
  showModel: boolean;
  showGrade: boolean;
  showPrice: boolean;
  showBarcode: boolean;
  showBattery: boolean;
  showColor?: boolean;
  showRamStorage?: boolean;
  showWarranty?: boolean;
  imeiDisplayMode?: ImeiDisplayMode;
  copiesPerDevice?: number;
}

export function printThermalStickerLabels(devices: PhoneDevice[], config: LabelStickerConfig) {
  const [wMm, hMm] = config.size === '38x25' ? [38, 25] : [50, 25];
  const isSmall = config.size === '38x25';
  const copies = Math.max(1, Math.min(50, Math.round(config.copiesPerDevice || 1)));
  const imeiMode: ImeiDisplayMode = config.imeiDisplayMode === 'last5' ? 'last5' : 'full';
  const esc = (s: unknown) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const stickersHtml = devices
    .flatMap((d) => {
      const fullImei = String(d.imei || d.IMEI1 || '').replace(/\s+/g, '');
      let barcodeSvg = '';
      if (config.showBarcode && fullImei) {
        try {
          const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          JsBarcode(svgEl, fullImei, {
            format: 'CODE128',
            width: isSmall ? 1 : 1.25,
            height: isSmall ? 20 : 23,
            displayValue: false,
            margin: 0
          });
          barcodeSvg = svgEl.outerHTML;
        } catch {
          barcodeSvg = '';
        }
      }

      const imeiHtml = fullImei
        ? imeiMode === 'last5'
          ? `<span class="imei-lead">•••••</span><span class="imei-tail">${esc(fullImei.slice(-5))}</span>`
          : `<span class="imei-lead">${esc(fullImei.slice(0, -5))}</span><span class="imei-tail">${esc(fullImei.slice(-5))}</span>`
        : '';

      const baseTitle = formatBrandModelLabel(d.brand || d.Brand, d.model || d.Model);
      const specParts: string[] = [];
      if (config.showRamStorage) {
        const mem = [formatMemorySize(d.ram || d.RAM), formatMemorySize(d.storage || d.Storage)]
          .filter(Boolean)
          .join('/');
        if (mem) specParts.push(mem);
      }
      if (config.showColor && (d.color || d.Color)) {
        specParts.push(String(d.color || d.Color).trim());
      }
      const modelText = [baseTitle, ...specParts].filter(Boolean).join(' · ');

      const metaParts: string[] = [];
      if (config.showGrade && (d.grade || d.Grade)) metaParts.push(esc(d.grade || d.Grade));
      if (config.showBattery && d.batteryHealthPercent != null) {
        metaParts.push(`Bat ${esc(d.batteryHealthPercent)}%`);
      }
      if (config.showWarranty && (d.companyWarranty || d.CompanyWarranty)) {
        metaParts.push(esc(String(d.companyWarranty || d.CompanyWarranty).trim()));
      }

      const singleHtml = `<div class="sticker">
        ${config.showShopName ? `<div class="shop">${esc(config.shopName || 'M K COMMUNICATION')}</div>` : ''}
        ${config.showModel ? `<div class="model">${esc(modelText)}</div>` : ''}
        ${metaParts.length > 0 || config.showPrice ? `<div class="row">
          <span class="meta">${metaParts.join(' • ')}</span>
          ${config.showPrice ? `<span class="price">${esc(formatCurrency(d.targetSellPrice || 0))}</span>` : ''}
        </div>` : ''}
        ${barcodeSvg ? `<div class="barcode">${barcodeSvg}</div>` : ''}
        ${config.showBarcode && imeiHtml ? `<div class="imei">${imeiHtml}</div>` : ''}
      </div>`;

      return Array.from({ length: copies }, () => singleHtml);
    })
    .join('\n');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>MobiCart Barcode Labels (${config.size} mm)</title>
  <style>
    @page { size: ${wMm}mm ${hMm}mm; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }
    .sticker {
      width: ${wMm}mm;
      height: ${hMm}mm;
      padding: ${isSmall ? '1.1mm 1.4mm' : '1.3mm 2mm'};
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    }
    .sticker:last-child { page-break-after: auto; break-after: auto; }
    .shop { font-size: ${isSmall ? '5pt' : '6pt'}; font-weight: 800; text-align: center; letter-spacing: 0.35px; text-transform: uppercase; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .model { font-size: ${isSmall ? '5.5pt' : '6.5pt'}; font-weight: 700; text-align: center; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 2px; line-height: 1.1; }
    .meta { font-size: ${isSmall ? '4.8pt' : '5.5pt'}; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .price { font-size: ${isSmall ? '6.2pt' : '7.2pt'}; font-weight: 900; white-space: nowrap; }
    .barcode { display: flex; justify-content: center; align-items: center; width: 100%; overflow: hidden; }
    .barcode svg { max-width: 100%; height: auto; display: block; }
    .imei { font-family: "Courier New", Courier, monospace; font-size: ${isSmall ? '5.4pt' : '6.4pt'}; text-align: center; letter-spacing: 0.35px; line-height: 1.1; margin-top: 0.3mm; }
    .imei-lead { font-weight: 500; }
    .imei-tail { font-weight: 900; letter-spacing: 0.5px; }
  </style>
</head>
<body>
  ${stickersHtml}
  <script>window.onload = function () { window.focus(); window.print(); };</script>
</body>
</html>`;

  const popup = window.open('', '_blank', 'width=640,height=600');
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
  } else {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => iframe.remove(), 2000);
      }, 250);
    }
  }
}

export const EditDeviceModal: React.FC<{
  device: PhoneDevice;
  branches: Branch[];
  isSeller: boolean;
  onSave: (updated: PhoneDevice) => Promise<void>;
  onClose: () => void;
}> = ({ device, branches, isSeller, onSave, onClose }) => {
  const [brand, setBrand] = useState(device.brand || '');
  const [model, setModel] = useState(device.model || '');
  const [ram, setRam] = useState(device.ram || '');
  const [storage, setStorage] = useState(device.storage || '');
  const [color, setColor] = useState(device.color || '');
  const [grade, setGrade] = useState(device.grade || DeviceGrade.A);
  const [statusLabel, setStatusLabel] = useState(formatStockStatusLabel(device.status, device.readyToSell));
  const [branchId, setBranchId] = useState(device.branchId || '');
  const [buyPrice, setBuyPrice] = useState(String(device.buyPrice || 0));
  const [sellPrice, setSellPrice] = useState(String(device.targetSellPrice || 0));
  const [wholesalePrice, setWholesalePrice] = useState(String(device.wholesalePrice || 0));
  const [minSellingPrice, setMinSellingPrice] = useState(String(device.minSellingPrice || 0));
  const [battery, setBattery] = useState(
    device.batteryHealthPercent != null ? String(device.batteryHealthPercent) : ''
  );
  const [warranty, setWarranty] = useState(device.companyWarranty || '');
  const [sellerName, setSellerName] = useState(device.customerName || '');
  const [sellerPhone, setSellerPhone] = useState(device.customerPhone || '');
  const [notes, setNotes] = useState(device.notes || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      const parsedStatus = parseStockStatusInput(statusLabel);
      const parsedBat = battery.trim() === '' ? null : Math.max(0, Math.min(100, Number(battery) || 0));
      await onSave({
        ...device,
        brand: brand.trim(),
        model: model.trim(),
        ram: ram.trim(),
        storage: storage.trim(),
        color: color.trim(),
        grade,
        status: parsedStatus.status,
        readyToSell: parsedStatus.readyToSell,
        branchId,
        buyPrice: isSeller ? device.buyPrice : Number(buyPrice) || 0,
        targetSellPrice: Number(sellPrice) || 0,
        wholesalePrice: Number(wholesalePrice) || 0,
        minSellingPrice: Number(minSellingPrice) || 0,
        batteryHealthPercent: parsedBat,
        companyWarranty: warranty.trim(),
        customerName: sellerName.trim(),
        customerPhone: sellerPhone.trim(),
        notes: notes.trim()
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="max-h-[92vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b pb-2.5">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">Edit Device</h3>
            <p className="font-mono text-[11px] text-slate-500">IMEI1: {device.imei}{device.imei2 ? ` • IMEI2: ${device.imei2}` : ''}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close"><X className="h-5 w-5" /></button>
        </div>

        <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div>
            <label className="mb-1 block font-bold text-slate-600">DefaultLocation</label>
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="w-full rounded-xl border px-3 py-2 font-semibold">
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-600">Brand</label>
            <input value={brand} onChange={(e) => setBrand(e.target.value)} className="w-full rounded-xl border px-3 py-2 font-semibold" />
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-600">Model</label>
            <input value={model} onChange={(e) => setModel(e.target.value)} className="w-full rounded-xl border px-3 py-2 font-semibold" />
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-600">RAM</label>
            <input value={ram} onChange={(e) => setRam(e.target.value)} className="w-full rounded-xl border px-3 py-2" />
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-600">Storage</label>
            <input value={storage} onChange={(e) => setStorage(e.target.value)} className="w-full rounded-xl border px-3 py-2" />
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-600">Color</label>
            <input value={color} onChange={(e) => setColor(e.target.value)} className="w-full rounded-xl border px-3 py-2" />
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-600">Grade</label>
            <select value={grade} onChange={(e) => setGrade(e.target.value)} className="w-full rounded-xl border px-3 py-2 font-semibold">
              {Object.values(DeviceGrade).map((g) => <option key={g}>{g}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-600">Status</label>
            <select value={statusLabel} onChange={(e) => setStatusLabel(e.target.value)} className="w-full rounded-xl border px-3 py-2 font-semibold">
              <option value="Ready to sell">Ready to sell</option>
              <option value="Under Repair">Under Repair</option>
              <option value="Reserved">Reserved</option>
              <option value="In Transit">In Transit</option>
              <option value="Sold">Sold</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-600">Battery Health %</label>
            <input type="number" min="0" max="100" value={battery} onChange={(e) => setBattery(e.target.value)} placeholder="Optional" className="w-full rounded-xl border px-3 py-2" />
          </div>
          {!isSeller && (
            <div>
              <label className="mb-1 block font-bold text-slate-600">Buying Price (₹)</label>
              <input type="number" value={buyPrice} onChange={(e) => setBuyPrice(e.target.value)} className="w-full rounded-xl border px-3 py-2 font-semibold" />
            </div>
          )}
          <div>
            <label className="mb-1 block font-bold text-slate-600">Selling Price (₹)</label>
            <input type="number" value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} className="w-full rounded-xl border px-3 py-2 font-semibold" />
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-600">Wholesale Price (₹)</label>
            <input type="number" value={wholesalePrice} onChange={(e) => setWholesalePrice(e.target.value)} className="w-full rounded-xl border px-3 py-2 font-semibold" />
          </div>
          {!isSeller && (
            <div>
              <label className="mb-1 block font-bold text-slate-600">Min Selling Price (₹)</label>
              <input type="number" value={minSellingPrice} onChange={(e) => setMinSellingPrice(e.target.value)} className="w-full rounded-xl border px-3 py-2" />
            </div>
          )}
          <div>
            <label className="mb-1 block font-bold text-slate-600">Company Warranty</label>
            <input value={warranty} onChange={(e) => setWarranty(e.target.value)} className="w-full rounded-xl border px-3 py-2" />
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-600">Seller Name</label>
            <input value={sellerName} onChange={(e) => setSellerName(e.target.value)} className="w-full rounded-xl border px-3 py-2" />
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-600">Seller Phone</label>
            <input value={sellerPhone} onChange={(e) => setSellerPhone(e.target.value)} className="w-full rounded-xl border px-3 py-2" />
          </div>
        </div>

        <div className="text-xs">
          <label className="mb-1 block font-bold text-slate-600">Notes</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="w-full rounded-xl border px-3 py-2" />
        </div>

        <div className="flex justify-end gap-2 border-t pt-3">
          <button type="button" onClick={onClose} className="rounded-xl border px-4 py-2 text-xs font-bold text-slate-700">
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="flex items-center gap-1.5 rounded-xl bg-[#171717] px-5 py-2 text-xs font-extrabold text-white disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const DeviceHistoryModal: React.FC<{
  device: PhoneDevice;
  transactions: Transaction[];
  stockTransfers: StockTransfer[];
  ledgerEntries: LedgerEntry[];
  branchName: (id: string) => string;
  onClose: () => void;
}> = ({ device, transactions, stockTransfers, ledgerEntries, branchName, onClose }) => {
  const devTxns = transactions
    .filter((t) => t.deviceId === device.id || (device.imei && (t.imei || '').includes(device.imei)))
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  const devTransfers = stockTransfers
    .filter((s) => s.deviceId === device.id || (device.imei && s.imei === device.imei))
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  const devLedgers = ledgerEntries
    .filter((l) => l.referenceId === device.id || (device.imei && l.imei === device.imei))
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b pb-2.5">
          <div>
            <h3 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <History className="h-4 w-4 text-[#171717]" /> Device History
            </h3>
            <p className="text-xs text-slate-500">
              {device.brand} {device.model} • IMEI <span className="font-mono">{device.imei}</span> • Current: {branchName(device.branchId)}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close"><X className="h-5 w-5" /></button>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <p className="mb-1.5 font-extrabold text-slate-800">Transactions ({devTxns.length})</p>
            {devTxns.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-3 text-slate-500">No transaction records found for this IMEI.</p>
            ) : (
              <div className="space-y-1.5">
                {devTxns.map((t) => (
                  <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-slate-50/70 p-2.5">
                    <div>
                      <p className="font-bold text-slate-900">{t.type} • {t.invoiceNumber}</p>
                      <p className="text-[11px] text-slate-500">
                        {t.partyName || '-'}{t.partyPhone ? ` (${t.partyPhone})` : ''} • {formatDateTime(t.timestamp)} • {branchName(t.branchId)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-extrabold text-[#171717]">{formatCurrency(t.amount)}</p>
                      <p className="text-[10px] font-semibold text-slate-500">{t.paymentMode} • {t.paymentStatus}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <p className="mb-1.5 flex items-center gap-1 font-extrabold text-slate-800">
              <Truck className="h-3.5 w-3.5 text-[#171717]" /> Stock Transfers ({devTransfers.length})
            </p>
            {devTransfers.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-3 text-slate-500">No branch transfers logged.</p>
            ) : (
              <div className="space-y-1.5">
                {devTransfers.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5">
                    <div>
                      <p className="font-bold">{s.fromBranchName} → {s.toBranchName}</p>
                      <p className="text-[11px] text-slate-500">{s.shiftNumber || s.id} • {s.carrierName || 'Direct'} {s.trackingCode ? `(${s.trackingCode})` : ''}</p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">{s.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {devLedgers.length > 0 && (
            <div>
              <p className="mb-1.5 font-extrabold text-slate-800">Ledger Entries ({devLedgers.length})</p>
              <div className="space-y-1.5">
                {devLedgers.map((l) => (
                  <div key={l.id} className="flex items-center justify-between rounded-xl border p-2.5">
                    <div>
                      <p className="font-bold">{l.partyName} — {l.entryType}</p>
                      <p className="text-[11px] text-slate-500">{l.description}</p>
                    </div>
                    <span className="font-extrabold">{formatCurrency(l.amount)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
