import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { AlertTriangle, CheckCircle2, FileText, QrCode, Search, Share2, ShoppingBag } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { DeviceStatus, PaymentMode, PhoneDevice, Transaction } from '../types/models';
import { computeGstBreakdown, formatCurrency } from '../services/gstAndMath';
import { exportSaleInvoicePdf, shareWhatsAppText } from '../services/exporters';
import { BarcodeScannerModal } from '../components/BarcodeWidgets';

export const PosSellPage: React.FC<{ initialSaleChannel?: 'Customer' | 'Dealer' }> = ({
  initialSaleChannel = 'Customer'
}) => {
  const {
    devices,
    dealers,
    overrideRequests,
    shopConfig,
    isSeller,
    isAdmin,
    branchName,
    sellPhonePos,
    sellDealerLotPos,
    requestPriceOverride,
    reviewOverrideRequest,
    showToast
  } = useMobiCart();

  const [saleChannel, setSaleChannel] = useState<'Customer' | 'Dealer'>(initialSaleChannel);
  const isDealerLot = saleChannel === 'Dealer';

  const sellable = useMemo(
    () => devices.filter((d) => d.status === DeviceStatus.IN_STOCK || d.status === DeviceStatus.RESERVED),
    [devices]
  );

  const [selectedId, setSelectedId] = useState(sellable[0]?.id || '');
  const selectedDevice = sellable.find((d) => d.id === selectedId) || sellable[0];
  const [lotIds, setLotIds] = useState<string[]>(() => (sellable[0] && initialSaleChannel === 'Dealer' ? [sellable[0].id] : []));
  const [lotUnitPrices, setLotUnitPrices] = useState<Record<string, string>>({});
  const [lotSearch, setLotSearch] = useState('');

  const selectedLotDevices = useMemo(
    () => sellable.filter((d) => lotIds.includes(d.id)),
    [sellable, lotIds]
  );
  const defaultLotPrice = (d: PhoneDevice) =>
    d.wholesalePrice && d.wholesalePrice > 0 ? d.wholesalePrice : d.targetSellPrice || d.minSellingPrice || 0;
  const lotPriceOf = (d: PhoneDevice) =>
    lotUnitPrices[d.id] !== undefined ? Number(lotUnitPrices[d.id]) || 0 : defaultLotPrice(d);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerGstin, setCustomerGstin] = useState('');
  const [wholesaleDealerId, setWholesaleDealerId] = useState('');
  const [sellingPrice, setSellingPrice] = useState(selectedDevice ? String(selectedDevice.targetSellPrice) : '');
  const [discount, setDiscount] = useState('0');
  const [warrantyDays, setWarrantyDays] = useState(String(shopConfig.defaultWarrantyDays || 7));
  const [paymentMode, setPaymentMode] = useState<string>(PaymentMode.UPI);
  const [cashAmt, setCashAmt] = useState('');
  const [upiAmt, setUpiAmt] = useState('');
  const [cardAmt, setCardAmt] = useState('');
  const [advancePaid, setAdvancePaid] = useState('');
  const [advanceMode, setAdvanceMode] = useState<'Cash' | 'UPI' | 'Card'>('Cash');
  const [gstTreatment, setGstTreatment] = useState<'normal' | 'margin_scheme'>(selectedDevice?.gstTreatment || 'margin_scheme');
  const [sellingDate, setSellingDate] = useState(new Date().toISOString().slice(0, 10));

  const [overrideReason, setOverrideReason] = useState('');
  const [overrideCodeInput, setOverrideCodeInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [completedTxn, setCompletedTxn] = useState<Transaction | null>(null);
  const [completedDevice, setCompletedDevice] = useState<PhoneDevice | undefined>(undefined);

  const sp = isDealerLot
    ? selectedLotDevices.reduce((sum, d) => sum + lotPriceOf(d), 0)
    : Number(sellingPrice) || 0;
  const disc = Number(discount) || 0;
  const netPayable = Math.max(0, sp - disc);
  const mrpSavings = isDealerLot
    ? selectedLotDevices.reduce((sum, d) => sum + (d.mrp && d.mrp > lotPriceOf(d) ? d.mrp - lotPriceOf(d) : 0), 0)
    : selectedDevice?.mrp && selectedDevice.mrp > netPayable
      ? selectedDevice.mrp - netPayable
      : 0;

  const activeOverride = overrideRequests.find(
    (o) =>
      o.deviceId === selectedDevice?.id &&
      (o.status === 'approved' || o.status === 'counter_offer' || o.status === 'pending' || o.status === 'declined')
  );

  const effectiveFloor =
    activeOverride?.status === 'approved'
      ? activeOverride.requestedPrice
      : activeOverride?.status === 'counter_offer'
        ? activeOverride.counterOfferPrice || selectedDevice?.minSellingPrice || 0
        : selectedDevice?.minSellingPrice || 0;

  const lotBelowMinDevices = useMemo(() => {
    if (!isDealerLot || !isSeller || selectedLotDevices.length === 0 || sp <= 0) return [];
    return selectedLotDevices.filter((d) => {
      const uPrice = lotPriceOf(d);
      const uNet = Math.max(0, uPrice - disc * (uPrice / sp));
      return d.minSellingPrice > 0 && uNet < d.minSellingPrice;
    });
  }, [isDealerLot, isSeller, selectedLotDevices, sp, disc, lotUnitPrices]);

  const belowMin = isDealerLot
    ? lotBelowMinDevices.length > 0
    : Boolean(selectedDevice && isSeller && selectedDevice.minSellingPrice > 0 && netPayable < effectiveFloor);
  const pendingAdminOverrides = overrideRequests.filter((o) => o.status === 'pending');

  const lotCostBasis = isDealerLot
    ? selectedLotDevices.reduce((sum, d) => sum + (d.buyPrice || 0) + (d.repairCost || 0), 0)
    : (selectedDevice?.buyPrice || 0) + (selectedDevice?.repairCost || 0);

  const gstPreview = computeGstBreakdown({
    sellingAmount: netPayable,
    costBasis: lotCostBasis,
    treatment: gstTreatment
  });

  const handleCheckout = async () => {
    if (isDealerLot) {
      if (selectedLotDevices.length === 0 || !customerName || netPayable <= 0) {
        showToast('Select at least one phone, enter dealer name, and set valid unit prices.');
        return;
      }
      if (belowMin) {
        const bad = lotBelowMinDevices[0];
        showToast(`${bad.brand} ${bad.model} is below Admin Minimum (${formatCurrency(bad.minSellingPrice)}).`);
        return;
      }
    } else {
      if (!selectedDevice || !customerName || netPayable <= 0) {
        showToast('Select device, enter customer name and selling price.');
        return;
      }
      if (belowMin && !overrideCodeInput) {
        showToast('Price below Admin Minimum! Request approval or enter OVR code.');
        return;
      }
    }

    const adv = paymentMode === PaymentMode.DUE ? Math.max(0, Number(advancePaid) || 0) : 0;
    const paid =
      paymentMode === PaymentMode.SPLIT
        ? (Number(cashAmt) || 0) + (Number(upiAmt) || 0) + (Number(cardAmt) || 0)
        : paymentMode === PaymentMode.DUE
          ? adv
          : netPayable;
    const c =
      paymentMode === PaymentMode.CASH
        ? netPayable
        : paymentMode === PaymentMode.SPLIT
          ? Number(cashAmt) || 0
          : paymentMode === PaymentMode.DUE && advanceMode === 'Cash'
            ? adv
            : 0;
    const u =
      paymentMode === PaymentMode.UPI
        ? netPayable
        : paymentMode === PaymentMode.SPLIT
          ? Number(upiAmt) || 0
          : paymentMode === PaymentMode.DUE && advanceMode === 'UPI'
            ? adv
            : 0;
    const cd =
      paymentMode === PaymentMode.CARD
        ? netPayable
        : paymentMode === PaymentMode.SPLIT
          ? Number(cardAmt) || 0
          : paymentMode === PaymentMode.DUE && advanceMode === 'Card'
            ? adv
            : 0;

    try {
      const txn = isDealerLot
        ? await sellDealerLotPos({
            items: selectedLotDevices.map((d) => ({ device: d, sellingPrice: lotPriceOf(d) })),
            customerName,
            customerPhone,
            customerGstin,
            dealerId: wholesaleDealerId || undefined,
            discount: disc,
            paidAmount: paid,
            cashAmount: c,
            upiAmount: u,
            cardAmount: cd,
            paymentMode,
            warrantyDays: Number(warrantyDays) || 7,
            gstTreatment,
            sellingDate: new Date(sellingDate).getTime()
          })
        : await sellPhonePos({
            device: selectedDevice!,
            customerName,
            customerPhone,
            customerGstin,
            dealerId: wholesaleDealerId || undefined,
            sellingPrice: sp,
            discount: disc,
            paidAmount: paid,
            cashAmount: c,
            upiAmount: u,
            cardAmount: cd,
            paymentMode,
            warrantyDays: Number(warrantyDays) || 7,
            gstTreatment,
            overrideCodeUsed: overrideCodeInput || activeOverride?.overrideCode || '',
            overrideRequestId: activeOverride?.id,
            sellingDate: new Date(sellingDate).getTime()
          });
      setCompletedTxn(txn);
      setCompletedDevice(isDealerLot ? selectedLotDevices[0] : selectedDevice);
      if (isDealerLot) {
        setLotIds([]);
        setLotUnitPrices({});
      }
      setDiscount('0');
      setCashAmt('');
      setUpiAmt('');
      setCardAmt('');
      setAdvancePaid('');
      setCustomerName('');
      setCustomerPhone('');
      setOverrideCodeInput('');
      showToast(`Invoice ${txn.invoiceNumber} completed!`);
    } catch (err) {
      showToast((err as Error).message);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      {scannerOpen && (
        <BarcodeScannerModal
          onDetected={(code) => {
            const match = sellable.find((d) => d.imei === code);
            if (match) {
              setSelectedId(match.id);
              if (isDealerLot) {
                const already = lotIds.includes(match.id);
                if (!already) {
                  setLotIds((prev) => [...prev, match.id]);
                  if (lotUnitPrices[match.id] === undefined) {
                    setLotUnitPrices((prev) => ({ ...prev, [match.id]: String(defaultLotPrice(match)) }));
                  }
                }
                showToast(
                  already
                    ? `${match.brand} ${match.model} is already in B2B lot`
                    : `Added ${match.brand} ${match.model} to B2B lot`
                );
              } else {
                setSellingPrice(String(match.targetSellPrice));
              }
            } else {
              showToast(`IMEI ${code} not found in active stock`);
            }
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}

      {/* Admin Live Override Queue */}
      {isAdmin && pendingAdminOverrides.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50 p-4">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-rose-900">
            <AlertTriangle className="h-4 w-4" /> Real-Time POS Price Override Requests ({pendingAdminOverrides.length})
          </h2>
          {pendingAdminOverrides.map((req) => {
            const propMargin = req.requestedPrice - req.costPrice;
            const belowCost = propMargin < 0;
            return (
              <div key={req.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3 text-xs shadow-sm">
                <div>
                  <p className="font-extrabold">{req.requestNumber} • {req.deviceTitle} ({req.sellerName})</p>
                  <p className={belowCost ? 'font-bold text-rose-600' : 'text-slate-600'}>
                    Cost: {formatCurrency(req.costPrice)} | Min: {formatCurrency(req.minSellingPrice)} | Requested: {formatCurrency(req.requestedPrice)} (Proposed Margin: {formatCurrency(propMargin)})
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button onClick={() => reviewOverrideRequest(req, 'approved')} className="rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white">Approve</button>
                  <button
                    onClick={() => reviewOverrideRequest(req, 'counter_offer', Math.round((req.requestedPrice + req.minSellingPrice) / 2))}
                    className="rounded-lg bg-amber-500 px-3 py-1.5 font-bold text-white"
                  >
                    Counter
                  </button>
                  <button onClick={() => reviewOverrideRequest(req, 'declined', undefined, 'Margin too low')} className="rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white">Decline</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {completedTxn && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-extrabold text-[#134E35]">
                <CheckCircle2 className="h-5 w-5" /> {completedTxn.itemCount > 1 ? 'B2B Lot Sale Complete' : 'Sale Complete'} • {completedTxn.invoiceNumber}
              </p>
              <p className="text-xs text-slate-600">{completedTxn.itemTitle} • {formatCurrency(completedTxn.amount)} • {completedTxn.paymentMode}</p>
              {completedTxn.itemCount > 1 && completedTxn.imei && (
                <p className="mt-0.5 text-[11px] text-slate-500">IMEIs: {completedTxn.imei.split(',').join(', ')}</p>
              )}
            </div>
            <div className="flex gap-2">
              <button onClick={() => exportSaleInvoicePdf(completedTxn, completedDevice || selectedDevice, shopConfig, false)} className="flex items-center gap-1 rounded-xl bg-[#134E35] px-3 py-1.5 text-xs font-bold text-white">
                <FileText className="h-3.5 w-3.5" /> A4 Invoice PDF
              </button>
              <button onClick={() => exportSaleInvoicePdf(completedTxn, completedDevice || selectedDevice, shopConfig, true)} className="rounded-xl border border-emerald-700 px-3 py-1.5 text-xs font-bold text-[#134E35]">
                80mm Thermal
              </button>
              <button
                onClick={() => shareWhatsAppText(`Invoice ${completedTxn.invoiceNumber}\n${shopConfig.shopName}\nItem: ${completedTxn.itemTitle}\nIMEI(s): ${completedTxn.imei}\nTotal: ${formatCurrency(completedTxn.amount)}\nWarranty: ${completedTxn.warrantyDays} days`)}
                className="flex items-center gap-1 rounded-xl bg-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-950"
              >
                <Share2 className="h-3.5 w-3.5" /> WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
            <ShoppingBag className="h-5 w-5 text-[#134E35]" /> {isDealerLot ? 'Sell to Dealer (B2B Lot)' : 'Sell to Customer (POS)'}
          </h1>
          <div className="flex rounded-xl bg-white p-1 text-xs font-bold shadow-sm">
            <button onClick={() => setSaleChannel('Customer')} className={`rounded-lg px-2.5 py-1 ${!isDealerLot ? 'bg-indigo-600 text-white' : 'text-slate-600'}`}>Customer</button>
            <button
              onClick={() => {
                setSaleChannel('Dealer');
                if (lotIds.length === 0 && selectedDevice) {
                  setLotIds([selectedDevice.id]);
                  if (lotUnitPrices[selectedDevice.id] === undefined) {
                    setLotUnitPrices((prev) => ({ ...prev, [selectedDevice.id]: String(defaultLotPrice(selectedDevice)) }));
                  }
                }
              }}
              className={`rounded-lg px-2.5 py-1 ${isDealerLot ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
            >
              Dealer B2B
            </button>
          </div>
        </div>
        <button onClick={() => setScannerOpen(true)} className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#134E35] shadow-sm">
          <QrCode className="h-4 w-4" /> {isDealerLot ? 'Scan IMEI to Add' : 'Scan IMEI'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            {isDealerLot ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-slate-700">
                    Select Mobiles for B2B Lot ({selectedLotDevices.length} selected)
                  </label>
                  <div className="flex flex-wrap gap-1.5 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => {
                        const ready = sellable.filter((d) => d.readyToSell || d.diagnosticPassed);
                        setLotIds(ready.map((d) => d.id));
                        setLotUnitPrices((prev) => {
                          const next = { ...prev };
                          ready.forEach((d) => {
                            if (next[d.id] === undefined) next[d.id] = String(defaultLotPrice(d));
                          });
                          return next;
                        });
                      }}
                      className="rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-700 hover:bg-emerald-100"
                    >
                      Ready Only
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLotIds(sellable.map((d) => d.id));
                        setLotUnitPrices((prev) => {
                          const next = { ...prev };
                          sellable.forEach((d) => {
                            if (next[d.id] === undefined) next[d.id] = String(defaultLotPrice(d));
                          });
                          return next;
                        });
                      }}
                      className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-700 hover:bg-slate-200"
                    >
                      Select All ({sellable.length})
                    </button>
                    {lotIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setLotIds([])}
                        className="rounded-lg bg-rose-50 px-2.5 py-1 text-rose-700 hover:bg-rose-100"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    value={lotSearch}
                    onChange={(e) => setLotSearch(e.target.value)}
                    placeholder="Search brand, model, IMEI or grade..."
                    className="w-full rounded-xl border py-2 pl-9 pr-3 text-sm"
                  />
                </div>

                <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                  {sellable
                    .filter((d) => {
                      const q = lotSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        `${d.brand} ${d.model} ${d.storage}`.toLowerCase().includes(q) ||
                        d.imei.toLowerCase().includes(q) ||
                        (d.grade || '').toLowerCase().includes(q)
                      );
                    })
                    .map((d) => {
                      const checked = lotIds.includes(d.id);
                      const unitVal = lotUnitPrices[d.id] ?? String(defaultLotPrice(d));
                      const unitBelowMin =
                        checked && isSeller && d.minSellingPrice > 0 && (Number(unitVal) || 0) < d.minSellingPrice;
                      return (
                        <div
                          key={d.id}
                          className={`rounded-xl border p-3 transition ${
                            checked ? 'border-emerald-500 bg-emerald-50/60' : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="flex flex-1 cursor-pointer items-start gap-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const next = e.target.checked;
                                  setLotIds((prev) => (next ? [...prev, d.id] : prev.filter((id) => id !== d.id)));
                                  if (next && lotUnitPrices[d.id] === undefined) {
                                    setLotUnitPrices((prev) => ({ ...prev, [d.id]: String(defaultLotPrice(d)) }));
                                  }
                                }}
                                className="mt-1 h-4 w-4 rounded accent-[#134E35]"
                              />
                              <div className="text-xs">
                                <p className="font-extrabold text-slate-900">
                                  {d.brand} {d.model} ({d.ram}/{d.storage}) •{' '}
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">{d.grade}</span>
                                </p>
                                <p className="text-slate-500">
                                  IMEI: {d.imei} • {branchName(d.branchId)}
                                  {d.minSellingPrice > 0 ? ` • Min ${formatCurrency(d.minSellingPrice)}` : ''}
                                </p>
                              </div>
                            </label>
                            {checked && (
                              <div className="flex items-center gap-1.5">
                                <span className="text-[11px] font-bold text-slate-500">B2B ₹</span>
                                <input
                                  type="number"
                                  value={unitVal}
                                  onChange={(e) =>
                                    setLotUnitPrices((prev) => ({ ...prev, [d.id]: e.target.value }))
                                  }
                                  className={`w-28 rounded-lg border px-2 py-1 text-xs font-bold ${
                                    unitBelowMin ? 'border-rose-500 bg-rose-50' : 'border-slate-300 bg-white'
                                  }`}
                                />
                              </div>
                            )}
                          </div>
                          {unitBelowMin && (
                            <p className="mt-1 pl-6 text-[11px] font-bold text-rose-600">
                              Below Admin minimum ({formatCurrency(d.minSellingPrice)})
                            </p>
                          )}
                        </div>
                      );
                    })}
                  {sellable.length === 0 && (
                    <p className="rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
                      No in-stock devices available in this branch.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <>
                <label className="text-xs font-bold text-slate-500">Select In-Stock Phone</label>
                <select
                  value={selectedDevice?.id || ''}
                  onChange={(e) => {
                    setSelectedId(e.target.value);
                    const d = sellable.find((x) => x.id === e.target.value);
                    if (d) setSellingPrice(String(d.targetSellPrice));
                  }}
                  className="w-full rounded-xl border px-3 py-2.5 text-sm font-semibold"
                >
                  {sellable.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.brand} {d.model} ({d.ram}/{d.storage}) • IMEI {d.imei.slice(-6)} • {formatCurrency(d.targetSellPrice)}
                    </option>
                  ))}
                </select>

                {selectedDevice && (
                  <div className="flex flex-wrap items-center justify-between rounded-xl bg-emerald-50/70 px-3 py-2 text-xs">
                    <span>IMEI: <strong>{selectedDevice.imei}</strong> • Grade: <strong>{selectedDevice.grade}</strong></span>
                    {selectedDevice.minSellingPrice > 0 && <span className="font-bold text-amber-700">Min Price Guardrail: {formatCurrency(selectedDevice.minSellingPrice)}</span>}
                  </div>
                )}
              </>
            )}

            {isDealerLot && dealers.length > 0 && (
              <select
                value={wholesaleDealerId}
                onChange={(e) => {
                  setWholesaleDealerId(e.target.value);
                  const d = dealers.find((x) => x.id === e.target.value);
                  if (d) {
                    setCustomerName(d.shopName);
                    setCustomerPhone(d.phone);
                    if (d.gstin) setCustomerGstin(d.gstin);
                  }
                }}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold"
              >
                <option value="">Select B2B Dealer...</option>
                {dealers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.shopName} {d.isVerifiedDealer ? '✓ Verified' : ''} (Limit {formatCurrency(d.creditLimit || 0)})
                  </option>
                ))}
              </select>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder={isDealerLot ? 'Dealer / Business Name *' : 'Customer Name *'} className="rounded-xl border px-3 py-2 text-sm" />
              <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="Mobile Number *" className="rounded-xl border px-3 py-2 text-sm" />
              <input value={customerGstin} onChange={(e) => setCustomerGstin(e.target.value)} placeholder="Customer GSTIN (Opt)" className="rounded-xl border px-3 py-2 text-sm" />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {isDealerLot ? (
                <input
                  value={sp}
                  readOnly
                  title="Auto-summed from selected phones"
                  placeholder="Lot Total (₹)"
                  className="rounded-xl border bg-slate-50 px-3 py-2 text-sm font-bold text-[#134E35]"
                />
              ) : (
                <input value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} type="number" placeholder="Selling Price (₹) *" className="rounded-xl border px-3 py-2 text-sm" />
              )}
              <input value={discount} onChange={(e) => setDiscount(e.target.value)} type="number" placeholder={isDealerLot ? 'Lot Discount (₹)' : 'Discount (₹)'} className="rounded-xl border px-3 py-2 text-sm" />
              <input value={warrantyDays} onChange={(e) => setWarrantyDays(e.target.value)} type="number" placeholder="Warranty Days" className="rounded-xl border px-3 py-2 text-sm" />
              <input type="date" value={sellingDate} onChange={(e) => setSellingDate(e.target.value)} className="rounded-xl border px-3 py-2 text-sm" />
            </div>

            {belowMin && (
              isDealerLot ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
                  {lotBelowMinDevices.length} selected mobile(s) fall below Admin Minimum Price (
                  {lotBelowMinDevices.map((d) => `${d.brand} ${d.model}: ${formatCurrency(d.minSellingPrice)}`).join(', ')}
                  ). Adjust unit prices or lot discount.
                </div>
              ) : (
                <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs">
                  <p className="font-bold text-rose-700">Price below Admin minimum ({formatCurrency(effectiveFloor)}).</p>
                  <div className="flex flex-wrap gap-2">
                    <input value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} placeholder="Reason for discount override" className="flex-1 rounded-lg border px-2 py-1.5" />
                    <button
                      onClick={async () => {
                        if (!selectedDevice) return;
                        await requestPriceOverride(selectedDevice, netPayable, overrideReason || 'Customer negotiation');
                        showToast('Override request sent live to Admin!');
                      }}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white"
                    >
                      Request Admin Override
                    </button>
                  </div>
                  {activeOverride?.overrideCode && (
                    <p className="font-bold text-emerald-700">Admin Issued Code: {activeOverride.overrideCode} ({activeOverride.status})</p>
                  )}
                  <input value={overrideCodeInput} onChange={(e) => setOverrideCodeInput(e.target.value)} placeholder="Enter OVR-XXXXXX code" className="w-48 rounded-lg border px-2 py-1.5" />
                </div>
              )
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)} className="rounded-xl border px-3 py-2 text-sm">
                {Object.values(PaymentMode).map((m) => <option key={m}>{m}</option>)}
              </select>
              <select value={gstTreatment} onChange={(e) => setGstTreatment(e.target.value as 'normal' | 'margin_scheme')} className="rounded-xl border px-3 py-2 text-sm">
                <option value="margin_scheme">Section 32(5) Margin Scheme GST</option>
                <option value="normal">Standard 18% GST (CGST+SGST)</option>
              </select>
            </div>

            {paymentMode === PaymentMode.SPLIT && (
              <div className="grid grid-cols-3 gap-2">
                <input value={cashAmt} onChange={(e) => setCashAmt(e.target.value)} type="number" placeholder="Cash (₹)" className="rounded-xl border px-3 py-2 text-xs" />
                <input value={upiAmt} onChange={(e) => setUpiAmt(e.target.value)} type="number" placeholder="UPI (₹)" className="rounded-xl border px-3 py-2 text-xs" />
                <input value={cardAmt} onChange={(e) => setCardAmt(e.target.value)} type="number" placeholder="Card (₹)" className="rounded-xl border px-3 py-2 text-xs" />
              </div>
            )}

            {paymentMode === PaymentMode.DUE && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input value={advancePaid} onChange={(e) => setAdvancePaid(e.target.value)} type="number" placeholder="Advance Paid (₹)" className="rounded-xl border px-3 py-2 text-xs" />
                <select value={advanceMode} onChange={(e) => setAdvanceMode(e.target.value as 'Cash' | 'UPI' | 'Card')} className="rounded-xl border px-3 py-2 text-xs">
                  <option value="Cash">Advance via Cash</option>
                  <option value="UPI">Advance via UPI</option>
                  <option value="Card">Advance via Card</option>
                </select>
                <select value={wholesaleDealerId} onChange={(e) => setWholesaleDealerId(e.target.value)} className="rounded-xl border px-3 py-2 text-xs">
                  <option value="">Retail Customer Due</option>
                  {dealers.map((d) => <option key={d.id} value={d.id}>{d.shopName} (Limit {formatCurrency(d.creditLimit || 0)})</option>)}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Summary & Dynamic UPI QR */}
        <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-sm font-extrabold text-slate-900">Checkout Summary</h2>
          <div className="space-y-1.5 text-xs">
            {isDealerLot && (
              <div className="flex justify-between font-bold text-slate-700">
                <span>Selected B2B Units</span>
                <span>{selectedLotDevices.length} phone(s)</span>
              </div>
            )}
            {mrpSavings > 0 && (
              <div className="flex justify-between font-bold text-emerald-700"><span>Customer MRP Savings</span><span>{formatCurrency(mrpSavings)}</span></div>
            )}
            <div className="flex justify-between"><span>GST Treatment</span><span>{gstTreatment === 'margin_scheme' ? 'Margin Sec 32(5)' : '18% GST'}</span></div>
            <div className="flex justify-between"><span>Computed Tax (incl.)</span><span>{formatCurrency(gstPreview.totalGst)}</span></div>
            <div className="flex justify-between border-t pt-2 text-base font-extrabold text-[#134E35]">
              <span>Net Payable</span><span>{formatCurrency(netPayable)}</span>
            </div>
          </div>

          {paymentMode === PaymentMode.UPI && netPayable > 0 && (
            <div className="flex flex-col items-center rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
              <QRCodeSVG value={`upi://pay?pa=mkcommunication@upi&pn=${encodeURIComponent(shopConfig.shopName)}&am=${netPayable}&cu=INR`} size={120} />
              <p className="mt-2 text-[11px] font-bold text-[#134E35]">Dynamic UPI QR • {formatCurrency(netPayable)}</p>
            </div>
          )}

          <button
            onClick={handleCheckout}
            disabled={(isDealerLot && selectedLotDevices.length === 0) || belowMin}
            className="w-full rounded-xl bg-[#134E35] py-3 text-sm font-bold text-white hover:bg-[#0e3c29] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isDealerLot ? `Complete B2B Lot (${selectedLotDevices.length}) & Generate Invoice` : 'Complete Sale & Generate Invoice'}
          </button>
        </div>
      </div>
    </div>
  );
};
