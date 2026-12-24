import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  MessageCircle,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  X
} from 'lucide-react';
import { Dealer, LedgerEntry, PhoneDevice, ShopConfig, Transaction } from '../types/models';
import { formatCurrency } from '../services/gstAndMath';
import {
  dispatchWhatsAppWithPdf,
  exportDealerBulkStockPdf,
  exportDealerBulkStockXlsx,
  exportSingleCustomerQuotePdf,
  maskImei,
  resolveWholesalePrice
} from '../services/exporters';
import { LightboxState, PhotoGallerySection } from './PhotoGalleryLightbox';

interface RecipientContact {
  id: string;
  name: string;
  phone: string;
  digits: string;
  kind: 'Customer' | 'Dealer' | 'Recent';
}

const RECENT_KEY = 'mobicart_recent_wa_recipients';

function normalizeIndianDigits(raw: string, countryCode = '91'): string {
  const d = raw.replace(/\D/g, '');
  if (!d) return '';
  if (d.length === 10) return `${countryCode}${d}`;
  if (d.startsWith('0') && d.length === 11) return `${countryCode}${d.slice(1)}`;
  return d;
}

function loadRecentRecipients(): RecipientContact[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as RecipientContact[]) : [];
  } catch {
    return [];
  }
}

function saveRecentRecipient(entry: RecipientContact) {
  try {
    const existing = loadRecentRecipients().filter((r) => r.digits !== entry.digits);
    const updated = [{ ...entry, kind: 'Recent' as const }, ...existing].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage errors
  }
}

export const WhatsAppRecipientModal: React.FC<{
  title: string;
  defaultCaption: string;
  dealers: Dealer[];
  transactions: Transaction[];
  devices: PhoneDevice[];
  ledgerEntries: LedgerEntry[];
  onConfirmSend: (recipientDigits: string, caption: string) => Promise<void>;
  onClose: () => void;
}> = ({
  title,
  defaultCaption,
  dealers,
  transactions,
  devices,
  ledgerEntries,
  onConfirmSend,
  onClose
}) => {
  const [mode, setMode] = useState<'directory' | 'manual'>('directory');
  const [search, setSearch] = useState('');
  const [countryCode, setCountryCode] = useState('91');
  const [manualPhone, setManualPhone] = useState('');
  const [selectedDigits, setSelectedDigits] = useState('');
  const [selectedName, setSelectedName] = useState('');
  const [caption, setCaption] = useState(defaultCaption);
  const [sending, setSending] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const recents = useMemo(() => loadRecentRecipients(), []);

  const directoryContacts = useMemo(() => {
    const map = new Map<string, RecipientContact>();

    const add = (name: string, phone: string, kind: 'Customer' | 'Dealer') => {
      const digits = normalizeIndianDigits(phone, '91');
      if (digits.length < 10) return;
      if (!map.has(digits)) {
        map.set(digits, {
          id: `${kind}_${digits}`,
          name: name.trim() || phone.trim(),
          phone: phone.trim(),
          digits,
          kind
        });
      }
    };

    dealers.forEach((d) => add(`${d.shopName}${d.contactPerson ? ` (${d.contactPerson})` : ''}`, d.phone, 'Dealer'));
    transactions.forEach((t) => {
      if (t.partyName && t.partyPhone) add(t.partyName, t.partyPhone, 'Customer');
    });
    ledgerEntries.forEach((l) => {
      if (l.partyName && l.partyPhone) {
        add(l.partyName, l.partyPhone, l.partyType === 'Dealer' ? 'Dealer' : 'Customer');
      }
    });
    devices.forEach((d) => {
      if (d.soldToCustomerName && d.soldToCustomerPhone) add(d.soldToCustomerName, d.soldToCustomerPhone, 'Customer');
    });

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [dealers, transactions, ledgerEntries, devices]);

  const filteredDirectory = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return directoryContacts;
    return directoryContacts.filter((c) => `${c.name} ${c.phone} ${c.kind}`.toLowerCase().includes(q));
  }, [directoryContacts, search]);

  const activeTargetDigits =
    mode === 'manual' ? normalizeIndianDigits(manualPhone, countryCode.replace(/\D/g, '') || '91') : selectedDigits;

  const handleSend = async () => {
    const clean = activeTargetDigits.replace(/\D/g, '');
    if (clean.length < 10 || clean.length > 15) {
      setValidationError('Select a contact or enter a valid 10–15 digit phone number.');
      return;
    }
    setValidationError(null);
    setSending(true);
    try {
      saveRecentRecipient({
        id: `REC_${clean}`,
        name: selectedName || `+${clean}`,
        phone: `+${clean}`,
        digits: clean,
        kind: 'Recent'
      });
      await onConfirmSend(clean, caption);
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/65 p-4">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b pb-2.5">
          <div>
            <h3 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <MessageCircle className="h-5 w-5 text-emerald-600" /> WhatsApp Recipient
            </h3>
            <p className="text-[11px] text-slate-500">{title}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Recent Quick-Pick Chips */}
        {recents.length > 0 && (
          <div className="space-y-1.5">
            <p className="flex items-center gap-1 text-[11px] font-extrabold text-slate-600">
              <Clock className="h-3.5 w-3.5" /> Recent Recipients
            </p>
            <div className="flex flex-wrap gap-1.5">
              {recents.map((r) => (
                <button
                  key={r.digits}
                  type="button"
                  onClick={() => {
                    setMode('directory');
                    setSelectedDigits(r.digits);
                    setSelectedName(r.name);
                  }}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                    selectedDigits === r.digits && mode === 'directory'
                      ? 'border-[#134E35] bg-emerald-50 text-[#134E35]'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {r.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Mode Toggle */}
        <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setMode('directory')}
            className={`flex-1 rounded-lg py-1.5 ${mode === 'directory' ? 'bg-white text-[#134E35] shadow-sm' : 'text-slate-600'}`}
          >
            Select Customer / Dealer ({directoryContacts.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className={`flex-1 rounded-lg py-1.5 ${mode === 'manual' ? 'bg-white text-[#134E35] shadow-sm' : 'text-slate-600'}`}
          >
            Manual Phone Entry
          </button>
        </div>

        {mode === 'directory' ? (
          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search customer or dealer name / phone..."
                className="w-full rounded-xl border py-2 pl-8 pr-3 text-xs"
              />
            </div>
            <div className="max-h-48 overflow-y-auto divide-y divide-[#D8D8D8] rounded-[18px] border border-[#DCDCDC] bg-[#EBEBEB]">
              {filteredDirectory.length === 0 ? (
                <p className="p-3 text-center text-xs text-[#646464]">
                  No contacts matched. Switch to &ldquo;Manual Phone Entry&rdquo; above.
                </p>
              ) : (
                filteredDirectory.map((c) => {
                  const chosen = selectedDigits === c.digits;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedDigits(c.digits);
                        setSelectedName(c.name);
                      }}
                      className={`flex min-h-0 w-full items-center justify-between px-3.5 py-2.5 text-left text-xs transition ${
                        chosen ? 'bg-[#DEDEDE]' : 'hover:bg-[#E2E2E2]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#171717]">{c.name}</p>
                        <p className="text-[11px] text-[#646464] mc-num">{c.phone}</p>
                      </div>
                      <span
                        className={`ml-2 shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                          c.kind === 'Dealer'
                            ? 'bg-[#ECE4CF] text-[#524014]'
                            : 'bg-[#DCE8E2] text-[#1A4A33]'
                        }`}
                      >
                        {c.kind}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <label className="block text-xs font-bold text-slate-700">Recipient WhatsApp Number</label>
            <div className="flex gap-2">
              <select
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-28 rounded-xl border bg-white px-2.5 py-2 text-xs font-bold"
              >
                <option value="91">+91 (IN)</option>
                <option value="971">+971 (AE)</option>
                <option value="1">+1 (US)</option>
                <option value="44">+44 (UK)</option>
                <option value="65">+65 (SG)</option>
              </select>
              <input
                value={manualPhone}
                onChange={(e) => {
                  setManualPhone(e.target.value.replace(/[^\d+\s-]/g, ''));
                  setSelectedName('');
                }}
                placeholder="10-digit mobile or E.164"
                className="flex-1 rounded-xl border bg-white px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Defaults to +{countryCode} for 10-digit local numbers; international E.164 digits supported.
            </p>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-bold text-slate-700">Editable WhatsApp Caption</label>
          <textarea
            rows={4}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            className="w-full rounded-xl border px-3 py-2 text-xs leading-relaxed"
          />
        </div>

        {validationError && <p className="text-xs font-bold text-rose-600">{validationError}</p>}

        <div className="flex items-center justify-between gap-2 border-t pt-3">
          <p className="text-[11px] text-slate-500">
            Target: <strong className="text-slate-800">{activeTargetDigits ? `+${activeTargetDigits}` : 'None selected'}</strong>
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-xl border px-4 py-2 text-xs font-bold">
              Cancel
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={handleSend}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" /> {sending ? 'Preparing PDF...' : 'Send via WhatsApp'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const SingleCustomerSharePreviewModal: React.FC<{
  device: PhoneDevice;
  shopConfig: ShopConfig;
  dealers: Dealer[];
  transactions: Transaction[];
  allDevices: PhoneDevice[];
  ledgerEntries: LedgerEntry[];
  onOpenLightbox: (lb: LightboxState) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}> = ({
  device,
  shopConfig,
  dealers,
  transactions,
  allDevices,
  ledgerEntries,
  onOpenLightbox,
  onToast,
  onClose
}) => {
  const [quoteOverride, setQuoteOverride] = useState(String(Math.round(device.targetSellPrice || 0)));
  const [includeHardwareBadge, setIncludeHardwareBadge] = useState(true);
  const [maskImeiFlag, setMaskImeiFlag] = useState(true);
  const [waOpen, setWaOpen] = useState(false);

  const effectivePrice = Number(quoteOverride) > 0 ? Number(quoteOverride) : device.targetSellPrice;
  const ageDays = device.purchasedAt > 0 ? Math.max(0, Math.floor((Date.now() - device.purchasedAt) / 86400000)) : 0;
  const accessories = [
    device.hasBox ? 'Box' : null,
    device.hasCharger ? 'Charger' : null,
    device.hasBill ? 'Bill' : null
  ]
    .filter(Boolean)
    .join(', ') || 'Phone Only';

  const buildCustomerCaption = () =>
    `*${shopConfig.shopName || 'M K COMMUNICATION'} — Device Quote*\n` +
    `Model: ${device.brand} ${device.model} (${device.ram}/${device.storage}, ${device.color})\n` +
    `Condition: ${device.grade} | Accessories: ${accessories}\n` +
    `IMEI: ${maskImeiFlag ? maskImei(device.imei) : device.imei}\n` +
    `Price: ${formatCurrency(effectivePrice)}\n` +
    `Please find the attached PDF specification quote.`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b pb-2.5">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">Share Preview — Customer Quote</h3>
            <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5" /> Purchase cost, profit, KYC &amp; internal notes hidden
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <PhotoGallerySection
          label="Device Intake Photographs (Customer-Safe)"
          urls={device.devicePhotoUrls}
          emptyMessage="No mobile intake photographs attached."
          onOpenLightbox={onOpenLightbox}
        />

        <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-slate-50 p-3.5 text-xs">
          <p><strong>Device:</strong> {device.brand} {device.model}</p>
          <p><strong>Specs:</strong> {device.ram} / {device.storage}</p>
          <p><strong>Grade / Color:</strong> {device.grade} • {device.color}</p>
          <p><strong>Stock Age:</strong> {ageDays} day(s)</p>
          <p><strong>Accessories:</strong> {accessories}</p>
          <p><strong>IMEI:</strong> {maskImeiFlag ? maskImei(device.imei) : device.imei}</p>
          <p className="col-span-2 text-sm font-extrabold text-[#134E35]">
            Quoted Selling Price: {formatCurrency(effectivePrice)}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">
              Quotation Price Override (₹) <span className="font-normal text-slate-400">(Does not alter inventory)</span>
            </label>
            <input
              type="number"
              min="0"
              value={quoteOverride}
              onChange={(e) => setQuoteOverride(e.target.value)}
              className="w-full rounded-xl border px-3 py-2 text-sm font-bold text-[#134E35]"
            />
          </div>
          <div className="flex flex-col justify-center gap-2 text-xs font-semibold">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeHardwareBadge}
                onChange={(e) => setIncludeHardwareBadge(e.target.checked)}
              />
              Show Hardware Check Badge
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={maskImeiFlag} onChange={(e) => setMaskImeiFlag(e.target.checked)} />
              Mask Middle IMEI Digits
            </label>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
          <button
            type="button"
            onClick={() => {
              exportSingleCustomerQuotePdf(device, shopConfig, {
                overridePrice: effectivePrice,
                includeHardwareBadge,
                maskImeiFlag,
                download: true
              });
              onToast('Customer PDF quote downloaded');
            }}
            className="flex items-center gap-1.5 rounded-xl border border-[#134E35] px-4 py-2 text-xs font-bold text-[#134E35]"
          >
            <FileText className="h-4 w-4" /> Download Quote PDF
          </button>
          <button
            type="button"
            onClick={() => setWaOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <MessageCircle className="h-4 w-4" /> Send via WhatsApp
          </button>
        </div>
      </div>

      {waOpen && (
        <WhatsAppRecipientModal
          title={`${device.brand} ${device.model} Customer PDF Quote`}
          defaultCaption={buildCustomerCaption()}
          dealers={dealers}
          transactions={transactions}
          devices={allDevices}
          ledgerEntries={ledgerEntries}
          onClose={() => setWaOpen(false)}
          onConfirmSend={async (digits, caption) => {
            const { blob, filename } = exportSingleCustomerQuotePdf(device, shopConfig, {
              overridePrice: effectivePrice,
              includeHardwareBadge,
              maskImeiFlag,
              download: false
            });
            const modeUsed = await dispatchWhatsAppWithPdf({
              pdfBlob: blob,
              filename,
              recipientDigits: digits,
              caption
            });
            onToast(
              modeUsed === 'web_share'
                ? 'Opened share sheet with Customer Quote PDF'
                : 'Downloaded Quote PDF & opened WhatsApp chat'
            );
          }}
        />
      )}
    </div>
  );
};

export const BulkDealerShareModal: React.FC<{
  devices: PhoneDevice[];
  shopConfig: ShopConfig;
  branchContact: string;
  dealers: Dealer[];
  transactions: Transaction[];
  allDevices: PhoneDevice[];
  ledgerEntries: LedgerEntry[];
  onToast: (msg: string) => void;
  onClose: () => void;
}> = ({
  devices,
  shopConfig,
  branchContact,
  dealers,
  transactions,
  allDevices,
  ledgerEntries,
  onToast,
  onClose
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const plus3Days = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);

  const [shareDate, setShareDate] = useState(todayStr);
  const [expiryDate, setExpiryDate] = useState(plus3Days);
  const [waOpen, setWaOpen] = useState(false);

  const totals = useMemo(() => {
    const wholesale = devices.reduce((a, d) => a + resolveWholesalePrice(d), 0);
    const retail = devices.reduce((a, d) => a + Math.round(d.targetSellPrice || 0), 0);
    return { wholesale, retail, margin: Math.max(0, retail - wholesale) };
  }, [devices]);

  const buildDealerCaption = () =>
    `*${shopConfig.shopName || 'M K COMMUNICATION'} — Dealer Stock Catalog (${devices.length} Units)*\n` +
    `Share Date: ${shareDate} | Valid Until: ${expiryDate}\n` +
    `Total Wholesale Lot: ${formatCurrency(totals.wholesale)}\n` +
    `Suggested Retail Value: ${formatCurrency(totals.retail)}\n` +
    `Estimated Dealer Margin: ${formatCurrency(totals.margin)}\n` +
    `Detailed IMEI-wise catalog & Stock Terms attached as PDF.`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b pb-2.5">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              Share Ready Stock — Dealer Distribution ({devices.length} Units)
            </h3>
            <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
              <UserCheck className="h-3.5 w-3.5" /> KYC proofs, seller details &amp; internal technician notes excluded
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Share Date</label>
            <input
              type="date"
              value={shareDate}
              onChange={(e) => setShareDate(e.target.value)}
              className="w-full rounded-xl border px-3 py-2 text-xs font-semibold"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Stock Offer Expiry Date</label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full rounded-xl border px-3 py-2 text-xs font-semibold"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5 rounded-xl bg-emerald-50/70 p-3 text-center text-xs">
          <div>
            <p className="text-[11px] text-slate-500">Total Wholesale</p>
            <p className="text-sm font-extrabold text-[#134E35] tabular-nums">{formatCurrency(totals.wholesale)}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Suggested Retail</p>
            <p className="text-sm font-extrabold text-slate-900 tabular-nums">{formatCurrency(totals.retail)}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Dealer Margin</p>
            <p className="text-sm font-extrabold text-emerald-700 tabular-nums">{formatCurrency(totals.margin)}</p>
          </div>
        </div>

        <div className="mc-table-shell">
          <div className="max-h-56 overflow-auto">
            <table className="mc-table mc-table--compact">
              <thead>
                <tr>
                  <th>IMEI</th>
                  <th>Model</th>
                  <th>Specs</th>
                  <th>Grade</th>
                  <th className="text-right">Wholesale</th>
                  <th className="text-right">Retail</th>
                  <th className="text-right">Margin</th>
                </tr>
              </thead>
              <tbody>
                {devices.map((d) => {
                  const ws = resolveWholesalePrice(d);
                  const rt = Math.round(d.targetSellPrice || 0);
                  return (
                    <tr key={d.id}>
                      <td className="font-mono text-[12px] text-[#525252] mc-num">{d.imei}</td>
                      <td className="font-medium text-[#171717]">{d.brand} {d.model}</td>
                      <td className="text-[#525252]">{d.storage}/{d.ram}</td>
                      <td className="text-[#525252]">{d.grade}</td>
                      <td className="text-right font-medium text-[#3F3F3F] mc-num">{formatCurrency(ws)}</td>
                      <td className="text-right font-medium text-[#171717] mc-num">{formatCurrency(rt)}</td>
                      <td className={`text-right font-semibold mc-num ${rt - ws >= 0 ? 'mc-profit' : 'mc-loss'}`}>
                        {formatCurrency(Math.max(0, rt - ws))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600 space-y-1">
          <p className="flex items-center gap-1 font-extrabold text-slate-800">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Included PDF Stock Terms Block
          </p>
          <p>• Offer valid {shareDate} to {expiryDate} • Grade A/B/C DOA warranty • 100% advance UPI/NEFT before dispatch • Branch Contact: {branchContact}</p>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
          <button
            type="button"
            onClick={() => {
              exportDealerBulkStockXlsx(devices, { shareDate, expiryDate });
              onToast('Dealer Excel catalog (.xlsx) downloaded');
            }}
            className="flex items-center gap-1.5 rounded-xl bg-[#134E35] px-3.5 py-2 text-xs font-bold text-white"
          >
            <FileSpreadsheet className="h-4 w-4" /> Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => {
              exportDealerBulkStockPdf(devices, shopConfig, { shareDate, expiryDate, branchContact, download: true });
              onToast('Dealer Distribution PDF downloaded');
            }}
            className="flex items-center gap-1.5 rounded-xl border border-[#134E35] px-3.5 py-2 text-xs font-bold text-[#134E35]"
          >
            <FileText className="h-4 w-4" /> Download Dealer PDF
          </button>
          <button
            type="button"
            onClick={() => setWaOpen(true)}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <MessageCircle className="h-4 w-4" /> Send via WhatsApp
          </button>
        </div>
      </div>

      {waOpen && (
        <WhatsAppRecipientModal
          title={`Dealer Stock Catalog (${devices.length} Units PDF)`}
          defaultCaption={buildDealerCaption()}
          dealers={dealers}
          transactions={transactions}
          devices={allDevices}
          ledgerEntries={ledgerEntries}
          onClose={() => setWaOpen(false)}
          onConfirmSend={async (digits, caption) => {
            const { blob, filename } = exportDealerBulkStockPdf(devices, shopConfig, {
              shareDate,
              expiryDate,
              branchContact,
              download: false
            });
            const modeUsed = await dispatchWhatsAppWithPdf({
              pdfBlob: blob,
              filename,
              recipientDigits: digits,
              caption
            });
            onToast(
              modeUsed === 'web_share'
                ? 'Opened share sheet with Dealer Stock PDF'
                : 'Downloaded Dealer PDF & opened WhatsApp chat'
            );
          }}
        />
      )}
    </div>
  );
};
