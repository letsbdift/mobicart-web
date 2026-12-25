import React, { useState } from 'react';
import { CreditCard, FileCheck2, FileSpreadsheet, Image as ImageIcon, Truck, Wallet, X } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { PaymentMode, PhoneDevice, TransactionType } from '../types/models';
import { computeGstrSummary, formatCurrency, formatDate } from '../services/gstAndMath';
import { exportKycRegisterPdf } from '../services/exporters';
import { LightboxState, PhotoGallerySection, PhotoLightboxModal } from '../components/PhotoGalleryLightbox';
import { BranchFundTransferModule, CashWalletTabBar, FundSubTab } from '../components/BranchFundTransferModule';

export const FinanceAndGstPage: React.FC<{ section: 'cash_register' | 'dues' | 'kyc' | 'vendors_po' | 'gst' }> = ({ section }) => {
  const {
    currentUser,
    devices,
    transactions,
    dealers,
    ledgerEntries,
    cashDeposits,
    branchFundTransfers,
    expenses,
    purchaseOrders,
    gstPeriodLocks,
    shopConfig,
    isAdmin,
    submitCashDeposit,
    confirmCashDeposit,
    recordPartialDuePayment,
    saveDealer,
    createPurchaseOrder,
    receivePurchaseOrder,
    lockGstPeriod,
    showToast
  } = useMobiCart();

  // Cash Register state
  const [cashSubTab, setCashSubTab] = useState<FundSubTab | 'deposits'>('overview');
  const [declareAmt, setDeclareAmt] = useState('');
  const [countedMap, setCountedMap] = useState<Record<string, string>>({});

  // Partial Due state
  const [payEntryId, setPayEntryId] = useState<string | null>(null);
  const [payAmt, setPayAmt] = useState('');
  const [payMode, setPayMode] = useState<string>(PaymentMode.UPI);
  const [nextDue, setNextDue] = useState('');

  // Vendor PO state
  const [dealerName, setDealerName] = useState('');
  const [dealerPhone, setDealerPhone] = useState('');
  const [dealerGstin, setDealerGstin] = useState('');
  const [creditLimit, setCreditLimit] = useState('100000');
  const [poVendorId, setPoVendorId] = useState(dealers[0]?.id || '');
  const [poItems, setPoItems] = useState('');
  const [poAmount, setPoAmount] = useState('');

  // GST Lock state
  const [gstPeriod, setGstPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [arn, setArn] = useState('');

  // KYC Read-only Inspection & Lightbox
  const [kycInspectDev, setKycInspectDev] = useState<PhoneDevice | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  if (section === 'cash_register') {
    const cashSales = transactions.filter((t) => t.type === TransactionType.PHONE_SALE && t.cashAmount > 0).reduce((a, t) => a + t.cashAmount, 0);
    const pettyExpenses = expenses.filter((e) => e.isPettyCash).reduce((a, e) => a + e.amount, 0);
    const confirmedDeps = cashDeposits.filter((d) => d.status !== 'pending').reduce((a, d) => a + (d.countedAmount || 0), 0);
    const openingFloat = shopConfig.openingFloatDefault || 5000;
    const liveDrawer = Math.max(0, openingFloat + cashSales - pettyExpenses - confirmedDeps);
    const pendingBtrCount = branchFundTransfers.filter((t) =>
      ['Pending Approval', 'In Transit', 'Pending Receipt', 'Partially Received', 'Disputed'].includes(t.status)
    ).length;

    return (
      <div className="page-section--wide space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="page-title flex items-center gap-2 text-[#171717]">
              <Wallet className="h-5 w-5 text-[#171717]" /> Cash &amp; Wallet Management
            </h1>
            <p className="mt-0.5 text-xs text-[#646464]">
              Independent branch Cash Drawers, Business Wallets, Funds in Transit &amp; vault deposits (DEP-).
            </p>
          </div>
          <CashWalletTabBar active={cashSubTab} onChange={setCashSubTab} pendingCount={pendingBtrCount} />
        </div>

        {cashSubTab !== 'deposits' ? (
          <BranchFundTransferModule activeTab={cashSubTab} onChangeTab={setCashSubTab} />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4"><p className="text-xs text-[#646464]">Opening Float</p><p className="metric-value mt-1 text-[#171717]">{formatCurrency(openingFloat)}</p></div>
              <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4"><p className="text-xs text-[#646464]">+ Cash Sales</p><p className="metric-value mt-1 mc-profit">{formatCurrency(cashSales)}</p></div>
              <div className="rounded-[18px] border border-[#E2E2E2] bg-[#EEEEEE] p-4"><p className="text-xs text-[#646464]">- Petty &amp; Confirmed Dep.</p><p className="metric-value mt-1 mc-loss">{formatCurrency(pettyExpenses + confirmedDeps)}</p></div>
              <div className="rounded-[18px] bg-[#171717] p-4 text-white"><p className="text-xs text-[#CCCCCC]">Live Drawer Cash</p><p className="metric-value mt-1 text-white">{formatCurrency(liveDrawer)}</p></div>
            </div>

            <div className="flex flex-wrap gap-3 rounded-[18px] border border-[#E2E2E2] bg-white p-4">
              <input value={declareAmt} onChange={(e) => setDeclareAmt(e.target.value)} type="number" placeholder="Cash amount to deposit (₹)" className="h-11 flex-1 rounded-xl border px-3 text-sm" />
              <button
                onClick={async () => {
                  const num = await submitCashDeposit(currentUser?.branchId || 'branch-kora', Number(declareAmt) || liveDrawer);
                  setDeclareAmt('');
                  showToast(`Deposit ${num} submitted to Designated Cash Handler`);
                }}
                className="rounded-full bg-[#171717] px-5 py-2 text-xs font-bold text-white hover:bg-[#303030]"
              >
                Submit Deposit (DEP-)
              </button>
            </div>

            <div className="space-y-2">
              {cashDeposits.map((dep) => (
                <div key={dep.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[18px] border border-[#E2E2E2] bg-white p-4 text-xs">
                  <div>
                    <p className="font-extrabold text-[#171717]">{dep.depositNumber} • {dep.cashierName} ({dep.status})</p>
                    <p>Declared: {formatCurrency(dep.declaredAmount)} {dep.countedAmount != null && `| Counted: ${formatCurrency(dep.countedAmount)} | Diff: ${formatCurrency(dep.discrepancy || 0)}`}</p>
                  </div>
                  {dep.status === 'pending' && (currentUser?.isCashHandler || isAdmin) && (
                    <div className="flex gap-2">
                      <input
                        value={countedMap[dep.id] ?? String(dep.declaredAmount)}
                        onChange={(e) => setCountedMap({ ...countedMap, [dep.id]: e.target.value })}
                        type="number"
                        className="w-28 rounded-lg border px-2 py-1"
                      />
                      <button
                        onClick={async () => {
                          await confirmCashDeposit(dep, Number(countedMap[dep.id] ?? dep.declaredAmount), 'Vault verified');
                          showToast(`Confirmed ${dep.depositNumber}`);
                        }}
                        className="rounded-full bg-[#171717] px-3.5 py-1.5 font-bold text-white"
                      >
                        Confirm Count &amp; Reset
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (section === 'dues') {
    const openDues = ledgerEntries.filter((l) => !l.settled && l.amount > 0);
    const totalReceivables = openDues
      .filter((d) => d.partyType === 'Customer' && d.entryType === 'Credit')
      .reduce((a, d) => a + d.amount, 0);
    const totalPayables = openDues
      .filter((d) => d.partyType !== 'Customer' && d.entryType === 'Credit')
      .reduce((a, d) => a + d.amount, 0);
    const now = Date.now();
    const bucket = (daysMin: number, daysMax: number) =>
      openDues
        .filter((d) => {
          const age = Math.floor((now - d.timestamp) / 86400000);
          return age >= daysMin && age <= daysMax;
        })
        .reduce((a, d) => a + d.amount, 0);

    return (
      <div className="page-section space-y-5">
        <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
          <CreditCard className="h-5 w-5 text-[#171717]" /> Customer Receivables, Buyback Payables &amp; Dues
        </h1>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-rose-100 bg-rose-50/60 p-4 shadow-sm">
            <p className="text-xs font-bold text-slate-600">Cash Receivable (Customer &amp; Dealer Sales Dues)</p>
            <p className="mt-1 text-xl font-extrabold text-rose-700">{formatCurrency(totalReceivables)}</p>
          </div>
          <div className="rounded-2xl border border-amber-100 bg-amber-50/60 p-4 shadow-sm">
            <p className="text-xs font-bold text-slate-600">Accounts Payable (Buyback &amp; Dealer Purchase Dues)</p>
            <p className="mt-1 text-xl font-extrabold text-amber-800">{formatCurrency(totalPayables)}</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
          <div className="rounded-2xl bg-white p-3 shadow-sm"><p className="text-slate-500">0-30 Days</p><p className="text-base font-extrabold">{formatCurrency(bucket(0, 30))}</p></div>
          <div className="rounded-2xl bg-white p-3 shadow-sm"><p className="text-slate-500">31-60 Days</p><p className="text-base font-extrabold text-amber-700">{formatCurrency(bucket(31, 60))}</p></div>
          <div className="rounded-2xl bg-white p-3 shadow-sm"><p className="text-slate-500">61-90 Days</p><p className="text-base font-extrabold text-orange-700">{formatCurrency(bucket(61, 90))}</p></div>
          <div className="rounded-2xl bg-white p-3 shadow-sm"><p className="text-slate-500">90+ Days</p><p className="text-base font-extrabold text-rose-600">{formatCurrency(bucket(91, 99999))}</p></div>
        </div>

        <div className="space-y-2">
          {openDues.map((entry) => (
            <div key={entry.id} className="rounded-2xl bg-white p-4 shadow-sm text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-extrabold">{entry.partyName} ({entry.partyType})</p>
                  <p className="text-slate-500">{entry.description} • Due: {formatDate(entry.dueDate)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-base font-extrabold text-rose-600">{formatCurrency(entry.amount)}</span>
                  <button
                    onClick={() => {
                      setPayEntryId(entry.id);
                      setPayAmt(String(Math.round(entry.amount / 2)));
                    }}
                    className="rounded-xl bg-[#171717] px-3 py-1.5 font-bold text-white"
                  >
                    Partial / Settle Pay
                  </button>
                </div>
              </div>
              {payEntryId === entry.id && (
                <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
                  <input value={payAmt} onChange={(e) => setPayAmt(e.target.value)} type="number" placeholder="Paid ₹" className="w-32 rounded-lg border px-2 py-1" />
                  <select value={payMode} onChange={(e) => setPayMode(e.target.value)} className="rounded-lg border px-2 py-1">
                    <option>{PaymentMode.UPI}</option><option>{PaymentMode.CASH}</option><option>{PaymentMode.BANK}</option>
                  </select>
                  <input type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} className="rounded-lg border px-2 py-1" />
                  <button
                    onClick={async () => {
                      try {
                        await recordPartialDuePayment(entry, Number(payAmt), payMode, Date.now(), nextDue ? new Date(nextDue).getTime() : 0);
                        setPayEntryId(null);
                        showToast('Partial due payment recorded');
                      } catch (err) {
                        showToast((err as Error).message);
                      }
                    }}
                    className="rounded-lg bg-[#171717] px-3 py-1 font-bold text-white"
                  >
                    Save Payment
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'kyc') {
    return (
      <div className="page-section space-y-5">
        <div className="flex items-center justify-between">
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
            <FileCheck2 className="h-5 w-5 text-[#171717]" /> KYC Compliance Register ({devices.length})
          </h1>
          <button onClick={() => exportKycRegisterPdf(devices, shopConfig)} className="rounded-xl bg-[#171717] px-4 py-2 text-xs font-bold text-white">
            Export KYC Register PDF
          </button>
        </div>
        <div className="mc-table-shell">
          <div className="overflow-x-auto">
            <table className="mc-table min-w-[720px] xl:min-w-0">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>IMEI</th>
                  <th>Device</th>
                  <th>Seller</th>
                  <th>ID Proof</th>
                  <th>Photos</th>
                  <th>Status</th>
                  <th>Buyer</th>
                </tr>
              </thead>
              <tbody>
                {devices.map((d) => {
                  const photoCount = (d.kycImageUrls?.length || 0) + (d.devicePhotoUrls?.length || 0) + (d.sellerSignatureUrl ? 1 : 0);
                  return (
                    <tr key={d.id}>
                      <td className="whitespace-nowrap mc-num">{formatDate(d.purchasedAt)}</td>
                      <td className="whitespace-nowrap font-mono text-[12.5px] text-[#525252] mc-num">{d.imei}</td>
                      <td className="font-medium text-[#171717]">{d.brand} {d.model}</td>
                      <td className="text-[#3F3F3F]">{d.customerName} ({d.customerPhone})</td>
                      <td className="text-[#525252]">{d.kycDocType} {d.kycDocNumber}</td>
                      <td>
                        <button
                          type="button"
                          onClick={() => setKycInspectDev(d)}
                          className="inline-flex min-h-0 items-center gap-1.5 rounded-full border border-[#CFCFCF] bg-[#F5F5F5] px-3 py-1.5 text-[11.5px] font-semibold text-[#171717] transition hover:bg-[#171717] hover:text-white"
                        >
                          <ImageIcon className="h-3.5 w-3.5" /> Inspect ({photoCount})
                        </button>
                      </td>
                      <td>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${
                            d.kycComplete
                              ? 'bg-[#DCE8E2] text-[#1A4A33]'
                              : 'bg-[#ECE4CF] text-[#524014]'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${d.kycComplete ? 'bg-[#2C7250]' : 'bg-[#917121]'}`} />
                          {d.kycComplete ? 'Verified' : 'Pending'}
                        </span>
                      </td>
                      <td className="text-[#525252]">{d.soldToCustomerName || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {kycInspectDev && (() => {
          const liveDev = devices.find((x) => x.id === kycInspectDev.id) || kycInspectDev;
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
              <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
                <div className="mb-3 flex items-center justify-between border-b pb-2">
                  <div>
                    <h3 className="font-extrabold text-slate-900">{liveDev.brand} {liveDev.model} — KYC &amp; Photo Inspection</h3>
                    <p className="text-[11px] text-slate-500">Read-Only View • IMEI {liveDev.imei}</p>
                  </div>
                  <button onClick={() => setKycInspectDev(null)} aria-label="Close"><X className="h-5 w-5" /></button>
                </div>
                <div className="space-y-3 text-xs">
                  <p><strong>Seller:</strong> {liveDev.customerName} ({liveDev.customerPhone})</p>
                  <p><strong>KYC ID:</strong> {liveDev.kycDocType} {liveDev.kycDocNumber || '-'} • <strong>Status:</strong> {liveDev.kycComplete ? 'Verified' : 'Pending'}</p>
                  <PhotoGallerySection
                    label="KYC / ID Proof Photos"
                    urls={liveDev.kycImageUrls}
                    emptyMessage="No KYC ID proof photos saved."
                    onOpenLightbox={setLightbox}
                  />
                  <PhotoGallerySection
                    label="Mobile Photographs"
                    urls={liveDev.devicePhotoUrls}
                    emptyMessage="No mobile photographs saved."
                    onOpenLightbox={setLightbox}
                  />
                  {liveDev.sellerSignatureUrl && (
                    <PhotoGallerySection
                      label="Digital Signature"
                      urls={[liveDev.sellerSignatureUrl]}
                      emptyMessage=""
                      onOpenLightbox={setLightbox}
                    />
                  )}
                </div>
              </div>
            </div>
          );
        })()}
        {lightbox && <PhotoLightboxModal state={lightbox} onClose={() => setLightbox(null)} />}
      </div>
    );
  }

  if (section === 'vendors_po') {
    return (
      <div className="page-section space-y-5">
        <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
          <Truck className="h-5 w-5 text-[#171717]" /> Vendors, Dealers &amp; Purchase Orders (PO-)
        </h1>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm text-xs">
            <h2 className="text-sm font-extrabold">Add Vendor / Wholesale Dealer</h2>
            <input value={dealerName} onChange={(e) => setDealerName(e.target.value)} placeholder="Shop / Vendor Name *" className="w-full rounded-xl border px-3 py-2" />
            <input value={dealerPhone} onChange={(e) => setDealerPhone(e.target.value)} placeholder="Phone" className="w-full rounded-xl border px-3 py-2" />
            <input value={dealerGstin} onChange={(e) => setDealerGstin(e.target.value)} placeholder="GSTIN" className="w-full rounded-xl border px-3 py-2" />
            <input value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} type="number" placeholder="Wholesale Credit Limit (₹)" className="w-full rounded-xl border px-3 py-2" />
            <button
              onClick={async () => {
                if (!dealerName) return;
                await saveDealer({ branchId: 'ALL', shopName: dealerName, contactPerson: dealerName, phone: dealerPhone, address: '', gstin: dealerGstin, creditLimit: Number(creditLimit) || 0, totalPurchased: 0, totalPaid: 0, currentBalance: 0, notes: '', createdAt: Date.now() });
                setDealerName('');
                showToast('Vendor saved');
              }}
              className="w-full rounded-xl bg-[#171717] py-2.5 font-bold text-white"
            >
              Save Vendor
            </button>
          </div>

          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm text-xs">
            <h2 className="text-sm font-extrabold">Create Purchase Order (PO-)</h2>
            <select value={poVendorId} onChange={(e) => setPoVendorId(e.target.value)} className="w-full rounded-xl border px-3 py-2">
              {dealers.map((d) => <option key={d.id} value={d.id}>{d.shopName}</option>)}
            </select>
            <input value={poItems} onChange={(e) => setPoItems(e.target.value)} placeholder="Items / Lot description *" className="w-full rounded-xl border px-3 py-2" />
            <input value={poAmount} onChange={(e) => setPoAmount(e.target.value)} type="number" placeholder="Total Invoice Value (incl. 18% GST)" className="w-full rounded-xl border px-3 py-2" />
            <button
              onClick={async () => {
                const v = dealers.find((d) => d.id === poVendorId) || dealers[0];
                if (!v || !poItems) return;
                const tot = Number(poAmount) || 0;
                const taxable = Math.round((tot / 1.18) * 100) / 100;
                await createPurchaseOrder({ branchId: v.branchId || 'ALL', vendorId: v.id, vendorName: v.shopName, vendorGstin: v.gstin, itemsSummary: poItems, taxableValue: taxable, gstItcAmount: tot - taxable, totalAmount: tot, status: 'ordered' });
                setPoItems('');
                setPoAmount('');
                showToast('Purchase Order created');
              }}
              className="w-full rounded-xl bg-[#171717] py-2.5 font-bold text-white"
            >
              Issue PO
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {dealers.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-4 shadow-sm text-xs">
              <div>
                <p className="font-extrabold text-slate-900">
                  {d.shopName} {d.isVerifiedDealer ? <span className="ml-1 rounded-full bg-[#CDE8CF] px-2 py-0.5 text-[10px] text-[#234E29]">B2B Verified ({d.verificationCode})</span> : null}
                </p>
                <p className="text-slate-500">GSTIN: {d.gstin || '-'} • Credit Limit: {formatCurrency(d.creditLimit || 0)}</p>
              </div>
              {!d.isVerifiedDealer && (
                <button
                  onClick={() =>
                    saveDealer({
                      ...d,
                      isVerifiedDealer: true,
                      verificationCode: `MKD-${d.id.slice(-4).toUpperCase()}`,
                      verifiedBy: currentUser?.name || 'Admin',
                      verifiedAt: Date.now()
                    }).then(() => showToast(`Verified ${d.shopName}`))
                  }
                  className="rounded-xl bg-[#171717] px-3 py-1.5 font-bold text-white"
                >
                  Verify B2B Dealer
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="space-y-2">
          {purchaseOrders.map((po) => (
            <div key={po.id} className="flex items-center justify-between rounded-2xl bg-white p-4 shadow-sm text-xs">
              <div>
                <p className="font-extrabold text-[#171717]">{po.poNumber} • {po.vendorName} ({po.status})</p>
                <p>{po.itemsSummary} • Total {formatCurrency(po.totalAmount)} (Eligible ITC: {formatCurrency(po.gstItcAmount)})</p>
              </div>
              {po.status !== 'received' && (
                <button onClick={() => receivePurchaseOrder(po)} className="rounded-xl bg-[#171717] px-3 py-1.5 font-bold text-white">Mark Received</button>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Indian GST Compliance Suite
  const salesTxns = transactions.filter((t) => t.type === TransactionType.PHONE_SALE);
  const eligibleItc = purchaseOrders.reduce((a, p) => a + (p.gstItcAmount || 0), 0);
  const gstr = computeGstrSummary(salesTxns, eligibleItc);
  const isLocked = gstPeriodLocks.some((l) => l.period === gstPeriod);

  return (
    <div className="page-section space-y-5">
      <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
        <FileSpreadsheet className="h-5 w-5 text-[#171717]" /> Indian GST Compliance (GSTR-1 / GSTR-3B / GSTR-2B)
      </h1>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
        <div className="rounded-2xl bg-white p-4 shadow-sm"><p className="text-slate-500">GSTR-1 B2B ({gstr.b2bCount}) + B2C ({gstr.b2cCount})</p><p className="mt-1 text-lg font-extrabold">{formatCurrency(gstr.b2bTotal + gstr.b2cTotal)}</p></div>
        <div className="rounded-2xl bg-white p-4 shadow-sm"><p className="text-slate-500">Output Tax vs GSTR-2B ITC</p><p className="mt-1 text-lg font-extrabold">{formatCurrency(gstr.outputTax)} / {formatCurrency(gstr.eligibleItc)}</p></div>
        <div className="rounded-2xl bg-[#171717] p-4 text-white shadow-sm"><p className="text-[#D4D4D4]">GSTR-3B Net Liability</p><p className="mt-1 text-lg font-extrabold">{formatCurrency(gstr.netLiability)}</p></div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-4 shadow-sm text-xs">
        <input type="month" value={gstPeriod} onChange={(e) => setGstPeriod(e.target.value)} className="rounded-xl border px-3 py-2" />
        <input value={arn} onChange={(e) => setArn(e.target.value)} placeholder="ARN Filing Reference #" className="flex-1 rounded-xl border px-3 py-2" />
        <button
          disabled={isLocked}
          onClick={async () => {
            if (!arn) {
              showToast('Enter ARN number to lock GST period');
              return;
            }
            await lockGstPeriod(gstPeriod, arn, gstr.outputTax, gstr.eligibleItc);
            showToast(`GST Period ${gstPeriod} locked`);
          }}
          className="rounded-xl bg-[#171717] px-4 py-2 font-bold text-white disabled:opacity-50"
        >
          {isLocked ? 'Period Locked ✓' : 'Lock GST Period & Save ARN'}
        </button>
      </div>
    </div>
  );
};
