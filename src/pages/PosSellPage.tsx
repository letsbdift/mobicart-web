import React, { useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  Paperclip,
  Printer,
  QrCode,
  Share2,
  ShieldAlert,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  UserCheck,
  X
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { DeviceStatus, PaymentMode, PhoneDevice, Transaction } from '../types/models';
import { computeGstBreakdown, formatCurrency, formatDate } from '../services/gstAndMath';
import { buildSaleInvoicePdfBlob, exportSaleInvoicePdf, printSaleInvoiceDirectly, shareWhatsAppText } from '../services/exporters';
import { BarcodeScannerModal, CameraCaptureModal } from '../components/BarcodeWidgets';

const PAYMENT_TABS: { mode: string; label: string; emoji: string }[] = [
  { mode: PaymentMode.CASH, label: 'Cash', emoji: '💵' },
  { mode: PaymentMode.UPI, label: 'UPI', emoji: '📱' },
  { mode: PaymentMode.CARD, label: 'Card', emoji: '💳' },
  { mode: PaymentMode.SPLIT, label: 'Split', emoji: '➗' },
  { mode: PaymentMode.DUE, label: 'Credit', emoji: '📒' },
  { mode: PaymentMode.FINANCE, label: 'Finance', emoji: '🏦' }
];

type GstChoice = 'none' | 'normal' | 'margin_scheme';

function normalizePhoneDigits(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export const PosSellPage: React.FC<{ initialSaleChannel?: 'Customer' | 'Dealer' }> = ({
  initialSaleChannel = 'Customer'
}) => {
  const {
    devices,
    rawDevicesForAdmin,
    dealers,
    overrideRequests,
    shopConfig,
    branches,
    selectedBranchId,
    isSeller,
    isAdmin,
    branchName,
    sellPhonePos,
    sellDealerLotPos,
    saveDealer,
    uploadCompressedImage,
    uploadFileToStorage,
    attachFilesToRecords,
    requestPriceOverride,
    reviewOverrideRequest,
    showToast
  } = useMobiCart();

  const [saleChannel, setSaleChannel] = useState<'Customer' | 'Dealer'>(initialSaleChannel);
  const isBulkSale = saleChannel === 'Dealer';

  const imeiInputRef = useRef<HTMLInputElement | null>(null);

  const sellable = useMemo(
    () => devices.filter((d) => d.status === DeviceStatus.IN_STOCK || d.status === DeviceStatus.RESERVED),
    [devices]
  );
  const allLookupPool = useMemo(
    () => (rawDevicesForAdmin.length ? rawDevicesForAdmin : devices),
    [rawDevicesForAdmin, devices]
  );

  // Unified multi-item cart for BOTH Customer and Bulk Sale
  const [cartIds, setCartIds] = useState<string[]>([]);
  const [unitPrices, setUnitPrices] = useState<Record<string, string>>({});
  const [imeiInput, setImeiInput] = useState('');
  const [soldImeiAlert, setSoldImeiAlert] = useState<{
    imei: string;
    title: string;
    message: string;
    isSold: boolean;
  } | null>(null);

  const cartDevices = useMemo(
    () => cartIds.map((id) => sellable.find((d) => d.id === id)).filter((d): d is PhoneDevice => Boolean(d)),
    [sellable, cartIds]
  );

  const defaultPriceFor = (d: PhoneDevice) =>
    isBulkSale
      ? d.wholesalePrice && d.wholesalePrice > 0
        ? d.wholesalePrice
        : d.targetSellPrice || d.minSellingPrice || 0
      : d.targetSellPrice && d.targetSellPrice > 0
        ? d.targetSellPrice
        : d.minSellingPrice || 0;

  const priceOf = (d: PhoneDevice) =>
    unitPrices[d.id] !== undefined ? Number(unitPrices[d.id]) || 0 : defaultPriceFor(d);

  // Step 2: Customer / Dealer Details
  const [partyName, setPartyName] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [partyAddress, setPartyAddress] = useState('');
  const [selectedDealerId, setSelectedDealerId] = useState('');
  const [recalledDealerName, setRecalledDealerName] = useState('');
  const [includeGst, setIncludeGst] = useState(false);
  const [gstin, setGstin] = useState('');

  // Step 3: Checkout / Pricing / GST / Payment
  const [discount, setDiscount] = useState('0');
  const [warrantyDays, setWarrantyDays] = useState(String(shopConfig.defaultWarrantyDays || 7));
  const [paymentMode, setPaymentMode] = useState<string>(PaymentMode.CASH);
  const [cashAmt, setCashAmt] = useState('');
  const [upiAmt, setUpiAmt] = useState('');
  const [cardAmt, setCardAmt] = useState('');
  const [advancePaid, setAdvancePaid] = useState('');
  const [advanceMode, setAdvanceMode] = useState<'Cash' | 'UPI' | 'Card'>('Cash');
  const [gstChoice, setGstChoice] = useState<GstChoice>('margin_scheme');
  const [sellingDate, setSellingDate] = useState(new Date().toISOString().slice(0, 10));

  const [overrideReason, setOverrideReason] = useState('');
  const [overrideCodeInput, setOverrideCodeInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [salePhotoUrls, setSalePhotoUrls] = useState<string[]>([]);
  const [saleDocumentUrls, setSaleDocumentUrls] = useState<string[]>([]);
  const [saleCameraOpen, setSaleCameraOpen] = useState(false);
  const [uploadingSaleFile, setUploadingSaleFile] = useState(false);
  const [isCompleting, setIsCompleting] = useState(false);
  const [completedTxn, setCompletedTxn] = useState<Transaction | null>(null);
  const [completedDevice, setCompletedDevice] = useState<PhoneDevice | undefined>(undefined);
  const [saleConfirmPopupOpen, setSaleConfirmPopupOpen] = useState(false);

  const focusImeiInput = () => {
    window.setTimeout(() => imeiInputRef.current?.focus(), 0);
  };

  const addDeviceToCart = (device: PhoneDevice) => {
    setSoldImeiAlert(null);
    if (cartIds.includes(device.id)) {
      showToast(`${device.brand} ${device.model} (${device.imei}) is already in cart.`);
      setImeiInput('');
      focusImeiInput();
      return;
    }
    setCartIds((prev) => [...prev, device.id]);
    setUnitPrices((prev) => ({
      ...prev,
      [device.id]: String(defaultPriceFor(device))
    }));
    showToast(`Added ${device.brand} ${device.model} to cart`);
    setImeiInput('');
    focusImeiInput();
  };

  const removeFromCart = (deviceId: string) => {
    setCartIds((prev) => prev.filter((id) => id !== deviceId));
  };

  const handleImeiAdd = (rawCode: string) => {
    const code = rawCode.replace(/\s+/g, '').trim();
    if (!code) {
      focusImeiInput();
      return;
    }

    const anyMatches = allLookupPool.filter(
      (d) =>
        d.imei === code ||
        d.imei2 === code ||
        (code.length >= 6 && (d.imei.endsWith(code) || (d.imei2 && d.imei2.endsWith(code))))
    );
    const soldMatch = anyMatches.find((d) => d.status === DeviceStatus.SOLD);
    const sellableMatch = sellable.find(
      (d) =>
        d.imei === code ||
        d.imei2 === code ||
        (code.length >= 6 && (d.imei.endsWith(code) || (d.imei2 && d.imei2.endsWith(code))))
    );

    if (!sellableMatch && soldMatch) {
      const msg = `IMEI ${soldMatch.imei} (${soldMatch.brand} ${soldMatch.model}) is ALREADY SOLD${
        soldMatch.soldAt ? ` on ${formatDate(soldMatch.soldAt)}` : ''
      } and cannot be added to cart.`;
      setSoldImeiAlert({
        imei: soldMatch.imei,
        title: 'Mobile Already Sold',
        message: msg,
        isSold: true
      });
      showToast(msg);
      setImeiInput('');
      focusImeiInput();
      return;
    }

    if (!sellableMatch && anyMatches.length > 0) {
      const blocked = anyMatches[0];
      const msg = `IMEI ${blocked.imei} (${blocked.brand} ${blocked.model}) is currently "${blocked.status}" and not available for sale.`;
      setSoldImeiAlert({
        imei: blocked.imei,
        title: `Device Unavailable (${blocked.status})`,
        message: msg,
        isSold: false
      });
      showToast(msg);
      setImeiInput('');
      focusImeiInput();
      return;
    }

    if (!sellableMatch) {
      const msg = `IMEI ${code} was not found in available unsold stock.`;
      setSoldImeiAlert({
        imei: code,
        title: 'IMEI Not in Available Stock',
        message: msg,
        isSold: false
      });
      showToast(msg);
      setImeiInput('');
      focusImeiInput();
      return;
    }

    addDeviceToCart(sellableMatch);
  };

  // Recall saved dealer details immediately when phone number matches in Bulk Sale
  const handlePartyPhoneChange = (rawPhone: string) => {
    setPartyPhone(rawPhone);
    if (!isBulkSale) return;
    const norm = normalizePhoneDigits(rawPhone);
    if (norm.length < 10) {
      if (selectedDealerId) setSelectedDealerId('');
      if (recalledDealerName) setRecalledDealerName('');
      return;
    }
    const matched = dealers.find((d) => normalizePhoneDigits(d.phone) === norm);
    if (matched) {
      setSelectedDealerId(matched.id);
      setPartyName(matched.shopName || matched.contactPerson || '');
      setPartyAddress(matched.address || '');
      setGstin(matched.gstin || '');
      if (matched.gstin) {
        setIncludeGst(true);
        if (gstChoice === 'none') setGstChoice('normal');
      }
      setRecalledDealerName(matched.shopName || matched.contactPerson || matched.phone);
      showToast(`Recalled dealer: ${matched.shopName}`);
    } else {
      setSelectedDealerId('');
      setRecalledDealerName('');
    }
  };

  const handleSelectSavedDealer = (dealerId: string) => {
    setSelectedDealerId(dealerId);
    const d = dealers.find((x) => x.id === dealerId);
    if (!d) {
      setRecalledDealerName('');
      return;
    }
    setPartyName(d.shopName || d.contactPerson || '');
    setPartyPhone(d.phone || '');
    setPartyAddress(d.address || '');
    setGstin(d.gstin || '');
    if (d.gstin) {
      setIncludeGst(true);
      if (gstChoice === 'none') setGstChoice('normal');
    } else {
      setIncludeGst(false);
    }
    setRecalledDealerName(d.shopName || d.contactPerson || d.phone);
  };

  const handleChannelSwitch = (next: 'Customer' | 'Dealer') => {
    setSaleChannel(next);
    setRecalledDealerName('');
    setSelectedDealerId('');
    if (next === 'Dealer') {
      // Update cart default prices to wholesale price when switching to Bulk Sale
      setUnitPrices((prev) => {
        const updated = { ...prev };
        cartDevices.forEach((d) => {
          if (d.wholesalePrice && d.wholesalePrice > 0) updated[d.id] = String(d.wholesalePrice);
        });
        return updated;
      });
    } else {
      setIncludeGst(false);
    }
    focusImeiInput();
  };

  const cartSubtotal = cartDevices.reduce((sum, d) => sum + priceOf(d), 0);
  const disc = Number(discount) || 0;
  const netPayable = Math.max(0, cartSubtotal - disc);
  const mrpSavings = cartDevices.reduce(
    (sum, d) => sum + (d.mrp && d.mrp > priceOf(d) ? d.mrp - priceOf(d) : 0),
    0
  );
  const totalCostBasis = cartDevices.reduce((sum, d) => sum + (d.buyPrice || 0) + (d.repairCost || 0), 0);

  const effectiveGstActive = isBulkSale ? includeGst && gstChoice !== 'none' : gstChoice !== 'none';
  const effectiveGstTreatment: 'normal' | 'margin_scheme' =
    gstChoice === 'normal' ? 'normal' : 'margin_scheme';

  const gstPreview = useMemo(() => {
    if (!effectiveGstActive) {
      return { taxableValue: netPayable, cgst: 0, sgst: 0, igst: 0, totalGst: 0, treatment: effectiveGstTreatment };
    }
    return computeGstBreakdown({
      sellingAmount: netPayable,
      costBasis: totalCostBasis,
      treatment: effectiveGstTreatment
    });
  }, [effectiveGstActive, effectiveGstTreatment, netPayable, totalCostBasis]);

  const singleCartDevice = cartDevices.length === 1 ? cartDevices[0] : undefined;
  const activeOverride = singleCartDevice
    ? overrideRequests.find(
        (o) =>
          o.deviceId === singleCartDevice.id &&
          (o.status === 'approved' || o.status === 'counter_offer' || o.status === 'pending' || o.status === 'declined')
      )
    : undefined;

  const effectiveSingleFloor =
    activeOverride?.status === 'approved'
      ? activeOverride.requestedPrice
      : activeOverride?.status === 'counter_offer'
        ? activeOverride.counterOfferPrice || singleCartDevice?.minSellingPrice || 0
        : singleCartDevice?.minSellingPrice || 0;

  const belowMinDevices = useMemo(() => {
    if (!isSeller || cartDevices.length === 0 || cartSubtotal <= 0) return [];
    if (cartDevices.length === 1 && !isBulkSale) {
      const d = cartDevices[0];
      if (d.minSellingPrice > 0 && netPayable < effectiveSingleFloor) return [d];
      return [];
    }
    return cartDevices.filter((d) => {
      const uPrice = priceOf(d);
      const uNet = Math.max(0, uPrice - disc * (uPrice / cartSubtotal));
      return d.minSellingPrice > 0 && uNet < d.minSellingPrice;
    });
  }, [isSeller, isBulkSale, cartDevices, cartSubtotal, disc, netPayable, effectiveSingleFloor, unitPrices]);

  // Negative margin check (ALL roles): cannot sell below Total Cost (buyPrice + repairCost) without approval!
  const belowCostDevices = useMemo(() => {
    if (cartDevices.length === 0 || cartSubtotal <= 0) return [];
    return cartDevices.filter((d) => {
      const cost = (d.buyPrice || 0) + (d.repairCost || 0);
      if (cost <= 0) return false;
      const uPrice = priceOf(d);
      const uNet = Math.max(0, uPrice - disc * (uPrice / cartSubtotal));
      return uNet < cost;
    });
  }, [cartDevices, cartSubtotal, disc, unitPrices]);

  const overrideApprovedForSingle =
    Boolean(singleCartDevice) &&
    !isBulkSale &&
    ((activeOverride?.status === 'approved' && netPayable >= activeOverride.requestedPrice) ||
      (activeOverride?.status === 'counter_offer' &&
        netPayable >= (activeOverride.counterOfferPrice || 0)) ||
      Boolean(overrideCodeInput.trim()));

  const belowCostBlocked = belowCostDevices.length > 0 && !overrideApprovedForSingle;
  const belowMin = belowMinDevices.length > 0;
  const saleBlocked = belowMin || belowCostBlocked;
  const pendingAdminOverrides = overrideRequests.filter((o) => o.status === 'pending');

  const buildWhatsAppMessage = (txn: Transaction) => {
    const taxLines = effectiveGstActive
      ? `\nCGST (9%): ${formatCurrency(txn.cgstAmount || 0)}\nSGST (9%): ${formatCurrency(txn.sgstAmount || 0)}`
      : '';
    return (
      `Invoice ${txn.invoiceNumber}\n` +
      `${shopConfig.shopName || 'MobiCart'}\n` +
      `Items: ${txn.itemTitle}\n` +
      `IMEI(s): ${txn.imei}\n` +
      `Buyer: ${txn.partyName}${txn.partyPhone ? ` (${txn.partyPhone})` : ''}` +
      `${txn.partyGstin ? `\nGSTIN: ${txn.partyGstin}` : ''}` +
      taxLines +
      `\nNet Payable: ${formatCurrency(txn.amount)}\n` +
      `Paid: ${formatCurrency(txn.paidAmount)} (${txn.paymentMode})` +
      `${txn.dueAmount > 0 ? `\nDue: ${formatCurrency(txn.dueAmount)}` : ''}\n` +
      `Warranty: ${txn.warrantyDays} days` +
      `${txn.invoicePdfUrl ? `\nInvoice PDF: ${txn.invoicePdfUrl}` : ''}`
    );
  };

  const handleCheckout = async (postAction: 'print' | 'whatsapp') => {
    if (soldImeiAlert?.isSold) {
      showToast('Clear sold-IMEI alert before proceeding.');
      return;
    }
    if (cartDevices.length === 0) {
      showToast('Add at least one mobile to cart first.');
      focusImeiInput();
      return;
    }
    if (cartDevices.some((d) => d.status === DeviceStatus.SOLD)) {
      showToast('One or more mobiles in cart are already sold.');
      return;
    }
    if (!partyName.trim()) {
      showToast(isBulkSale ? 'Enter Dealer Name.' : 'Enter Customer Name.');
      return;
    }
    if (netPayable <= 0) {
      showToast('Enter valid selling price(s) greater than 0.');
      return;
    }
    if (belowCostBlocked) {
      showToast('Negative margin: selling price is below total cost. Request Super Admin / Admin / Branch Manager approval.');
      return;
    }
    if (belowMin && (cartDevices.length > 1 || isBulkSale || !overrideCodeInput)) {
      showToast('One or more items are below Admin Minimum Price.');
      return;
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

    setIsCompleting(true);
    try {
      let resolvedDealerId = selectedDealerId;

      // In Bulk Sale mode, permanently save/update the dealer record so future entries auto-recall everything
      if (isBulkSale) {
        const normPhone = normalizePhoneDigits(partyPhone);
        const existingDealer =
          dealers.find((d) => d.id === selectedDealerId) ||
          (normPhone.length >= 10 ? dealers.find((d) => normalizePhoneDigits(d.phone) === normPhone) : undefined);

        resolvedDealerId = existingDealer?.id || `dealer-${Date.now()}`;
        const activeBranch =
          selectedBranchId && selectedBranchId !== 'ALL'
            ? selectedBranchId
            : cartDevices[0]?.branchId || branches[0]?.id || 'branch-main';

        await saveDealer({
          id: resolvedDealerId,
          branchId: existingDealer?.branchId || activeBranch,
          shopName: partyName.trim(),
          contactPerson: existingDealer?.contactPerson || partyName.trim(),
          phone: partyPhone.trim(),
          address: partyAddress.trim(),
          gstin: includeGst ? gstin.trim().toUpperCase() : existingDealer?.gstin || '',
          isVerifiedDealer: existingDealer?.isVerifiedDealer ?? false,
          creditLimit: existingDealer?.creditLimit ?? 0,
          paymentTermDays: existingDealer?.paymentTermDays ?? 7,
          totalPurchased: (existingDealer?.totalPurchased || 0) + netPayable,
          totalPaid: (existingDealer?.totalPaid || 0) + paid,
          currentBalance: (existingDealer?.currentBalance || 0) + Math.max(0, netPayable - paid),
          notes: existingDealer?.notes || '',
          createdAt: existingDealer?.createdAt || Date.now()
        });
      }

      const targetDeviceForInvoice = cartDevices[0];
      const useLotSale = isBulkSale || cartDevices.length > 1;
      const partyGstinValue = isBulkSale ? (includeGst ? gstin.trim().toUpperCase() : '') : gstin.trim().toUpperCase();

      const todayLocal = new Date().toLocaleDateString('en-CA');
      const saleTimestamp = sellingDate === todayLocal ? Date.now() : new Date(sellingDate).getTime();
      const soldDeviceIds = cartDevices.map((d) => d.id);

      let txn = useLotSale
        ? await sellDealerLotPos({
            items: cartDevices.map((d) => ({ device: d, sellingPrice: priceOf(d) })),
            customerName: partyName.trim(),
            customerPhone: partyPhone.trim(),
            customerGstin: partyGstinValue,
            dealerId: resolvedDealerId || undefined,
            discount: disc,
            paidAmount: paid,
            cashAmount: c,
            upiAmount: u,
            cardAmount: cd,
            paymentMode,
            warrantyDays: Number(warrantyDays) || 7,
            gstTreatment: effectiveGstTreatment,
            sellingDate: saleTimestamp,
            salePhotoUrls,
            saleDocumentUrls
          })
        : await sellPhonePos({
            device: cartDevices[0],
            customerName: partyName.trim(),
            customerPhone: partyPhone.trim(),
            customerGstin: partyGstinValue,
            dealerId: resolvedDealerId || undefined,
            sellingPrice: cartSubtotal,
            discount: disc,
            paidAmount: paid,
            cashAmount: c,
            upiAmount: u,
            cardAmount: cd,
            paymentMode,
            warrantyDays: Number(warrantyDays) || 7,
            gstTreatment: effectiveGstTreatment,
            overrideCodeUsed: overrideCodeInput || activeOverride?.overrideCode || '',
            overrideRequestId: activeOverride?.id,
            sellingDate: saleTimestamp,
            salePhotoUrls,
            saleDocumentUrls
          });

      // Auto-upload generated Invoice PDF to Firebase Storage and attach to Transaction & Device(s)
      try {
        const pdfBlob = buildSaleInvoicePdfBlob(txn, targetDeviceForInvoice, shopConfig, false);
        const invoicePdfUrl = await uploadFileToStorage(
          pdfBlob,
          'invoices',
          `${txn.invoiceNumber}.pdf`,
          'application/pdf'
        );
        await attachFilesToRecords({
          txnId: txn.id,
          deviceIds: soldDeviceIds,
          patch: { invoicePdfUrl }
        });
        txn = { ...txn, invoicePdfUrl };
      } catch (pdfErr) {
        console.warn('[Storage] Sale Invoice PDF upload failed:', pdfErr);
      }

      setCompletedTxn(txn);
      setCompletedDevice(targetDeviceForInvoice);
      setSaleConfirmPopupOpen(true);

      // Perform chosen immediate action
      if (postAction === 'print') {
        printSaleInvoiceDirectly(txn, targetDeviceForInvoice, shopConfig, false);
      } else {
        shareWhatsAppText(buildWhatsAppMessage(txn), partyPhone.trim());
      }

      // Reset cart and form cleanly for next sale
      setCartIds([]);
      setUnitPrices({});
      setDiscount('0');
      setCashAmt('');
      setUpiAmt('');
      setCardAmt('');
      setAdvancePaid('');
      setPartyName('');
      setPartyPhone('');
      setPartyAddress('');
      setGstin('');
      setSelectedDealerId('');
      setRecalledDealerName('');
      setIncludeGst(false);
      setOverrideCodeInput('');
      setSalePhotoUrls([]);
      setSaleDocumentUrls([]);
      showToast(`Sold! Invoice ${txn.invoiceNumber} & PDF saved to Firebase Storage`);
      focusImeiInput();
    } catch (err) {
      showToast((err as Error).message);
    } finally {
      setIsCompleting(false);
    }
  };

  return (
    <div className="page-section--checkout space-y-5">
      {scannerOpen && (
        <BarcodeScannerModal
          title="Scan IMEI for Cart"
          onDetected={(code) => handleImeiAdd(code)}
          onClose={() => {
            setScannerOpen(false);
            focusImeiInput();
          }}
        />
      )}

      {saleCameraOpen && (
        <CameraCaptureModal
          title="Capture Handover / Buyer Photo"
          allowMultipleGallery
          onCapture={async (blob) => {
            setUploadingSaleFile(true);
            try {
              const url = await uploadCompressedImage(blob, 'sales', `${cartDevices[0]?.imei || 'sale'}-photo`);
              setSalePhotoUrls((prev) => [...prev, url]);
              showToast('Sale photo saved to Firebase Storage');
            } finally {
              setUploadingSaleFile(false);
            }
          }}
          onSelectFiles={async (files) => {
            setUploadingSaleFile(true);
            try {
              const uploaded: string[] = [];
              for (const file of Array.from(files)) {
                const url = await uploadCompressedImage(file, 'sales', `${cartDevices[0]?.imei || 'sale'}-photo`);
                uploaded.push(url);
              }
              setSalePhotoUrls((prev) => [...prev, ...uploaded]);
              showToast(`Saved ${uploaded.length} sale photo(s)`);
            } finally {
              setUploadingSaleFile(false);
            }
          }}
          onClose={() => setSaleCameraOpen(false)}
        />
      )}

      {/* Sold / Blocked IMEI Alert Modal */}
      {soldImeiAlert && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl border border-rose-200 bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-700">
                <ShieldAlert className="h-6 w-6 shrink-0" />
                <h3 className="text-base font-extrabold">{soldImeiAlert.title}</h3>
              </div>
              <button type="button" onClick={() => setSoldImeiAlert(null)} aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-900">
              {soldImeiAlert.message}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setSoldImeiAlert(null);
                  focusImeiInput();
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white"
              >
                OK, Scan Unsold Mobile
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sale Confirmation Popup */}
      {saleConfirmPopupOpen && completedTxn && (
        <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#CDE8CF] text-[#171717]">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-extrabold text-slate-900">Mobile Successfully Sold!</h3>
                    <span className="rounded-full bg-[#171717] px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                      SOLD
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-500">
                    Invoice {completedTxn.invoiceNumber} • {formatDate(completedTxn.timestamp)}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setSaleConfirmPopupOpen(false)} aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-1.5 rounded-xl border border-[#DCDCDC] bg-[#EFEFEF]/60 p-3.5 text-xs">
              <p><strong>Item(s):</strong> {completedTxn.itemTitle}</p>
              <p><strong>IMEI(s):</strong> <span className="font-mono">{completedTxn.imei}</span></p>
              <p><strong>{isBulkSale ? 'Dealer' : 'Customer'}:</strong> {completedTxn.partyName} {completedTxn.partyPhone ? `(${completedTxn.partyPhone})` : ''}</p>
              <p className="text-sm font-extrabold text-[#171717]">
                Total: {formatCurrency(completedTxn.amount)} • Paid: {formatCurrency(completedTxn.paidAmount)} ({completedTxn.paymentMode})
                {completedTxn.dueAmount > 0 ? ` • Due: ${formatCurrency(completedTxn.dueAmount)}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => printSaleInvoiceDirectly(completedTxn, completedDevice, shopConfig, false)}
                className="flex items-center gap-1.5 rounded-xl bg-[#171717] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#2A2A2A]"
              >
                <Printer className="h-4 w-4" /> Print Invoice
              </button>
              <button
                type="button"
                onClick={() => printSaleInvoiceDirectly(completedTxn, completedDevice, shopConfig, true)}
                className="flex items-center gap-1.5 rounded-xl border border-[#171717] px-3 py-2 text-xs font-bold text-[#171717]"
              >
                <Printer className="h-3.5 w-3.5" /> 80mm Print
              </button>
              <button
                type="button"
                onClick={() => exportSaleInvoicePdf(completedTxn, completedDevice, shopConfig, false)}
                className="flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold text-slate-700"
              >
                <FileText className="h-3.5 w-3.5" /> Download PDF
              </button>
              {completedTxn.invoicePdfUrl && (
                <a
                  href={completedTxn.invoicePdfUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 rounded-xl border border-[#134E35] bg-white px-3 py-2 text-xs font-bold text-[#134E35]"
                >
                  <FileText className="h-3.5 w-3.5" /> Cloud PDF
                </a>
              )}
              <button
                type="button"
                onClick={() => shareWhatsAppText(buildWhatsAppMessage(completedTxn), completedTxn.partyPhone)}
                className="flex items-center gap-1 rounded-xl bg-[#CDE8CF] px-3 py-2 text-xs font-bold text-[#171717]"
              >
                <Share2 className="h-3.5 w-3.5" /> WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Live Override Queue */}
      {isAdmin && pendingAdminOverrides.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50 p-4">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-rose-900">
            <AlertTriangle className="h-4 w-4" /> Real-Time Price Override Requests ({pendingAdminOverrides.length})
          </h2>
          {pendingAdminOverrides.map((req) => {
            const propMargin = req.requestedPrice - req.costPrice;
            const belowCost = propMargin < 0;
            return (
              <div key={req.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3 text-xs shadow-sm">
                <div>
                  <p className="font-extrabold">{req.requestNumber} • {req.deviceTitle} ({req.sellerName})</p>
                  <p className={belowCost ? 'font-bold text-rose-600' : 'text-slate-600'}>
                    Cost: {formatCurrency(req.costPrice)} | Min: {formatCurrency(req.minSellingPrice)} | Requested: {formatCurrency(req.requestedPrice)} (Margin: {formatCurrency(propMargin)})
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <button onClick={() => reviewOverrideRequest(req, 'approved')} className="rounded-lg bg-[#171717] px-3 py-1.5 font-bold text-white">Approve</button>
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

      {/* Header + Customer / Bulk Sale Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
            <ShoppingBag className="h-5 w-5 text-[#171717]" /> {isBulkSale ? 'Bulk Sale' : 'Sell Mobile'}
          </h1>
          <div className="flex rounded-xl bg-white p-1 text-xs font-bold shadow-sm">
            <button
              type="button"
              onClick={() => handleChannelSwitch('Customer')}
              className={`rounded-lg px-3 py-1.5 ${!isBulkSale ? 'bg-[#171717] text-white' : 'text-slate-600'}`}
            >
              Customer
            </button>
            <button
              type="button"
              onClick={() => handleChannelSwitch('Dealer')}
              className={`rounded-lg px-3 py-1.5 ${isBulkSale ? 'bg-[#171717] text-white' : 'text-slate-600'}`}
            >
              Bulk Sale
            </button>
          </div>
        </div>
      </div>

      {/* 3-Step Split Workspace (62-65% Cart / 35-38% Checkout) */}
      <div className="sell-workspace">
        {/* STEP 1: Add Mobiles To Cart */}
        <div className="min-w-0 space-y-4">
          <div className="space-y-4 rounded-[20px] border border-[#E2E2E2] bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <ShoppingCart className="h-4 w-4 text-[#171717]" /> 1. Add Mobiles To Cart ({cartDevices.length})
              </h2>
              {cartDevices.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCartIds([]);
                    focusImeiInput();
                  }}
                  className="rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100"
                >
                  Clear Cart
                </button>
              )}
            </div>

            {/* Unified IMEI Enter / Scan bar + Add button */}
            <div className="flex gap-2">
              <div className="flex flex-1 items-stretch overflow-hidden rounded-xl border border-[#CFCFCF] bg-white focus-within:border-[#171717] focus-within:ring-1 focus-within:ring-[#171717]">
                <input
                  ref={imeiInputRef}
                  autoFocus
                  value={imeiInput}
                  onChange={(e) => setImeiInput(e.target.value.replace(/\D/g, '').slice(0, 15))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && imeiInput.trim()) {
                      e.preventDefault();
                      handleImeiAdd(imeiInput);
                    }
                  }}
                  inputMode="numeric"
                  placeholder="Enter or scan 15-digit IMEI to add..."
                  className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm font-semibold tabular-nums focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="flex shrink-0 items-center gap-1 border-l border-[#DCDCDC] bg-[#EFEFEF] px-3 py-2 text-xs font-bold text-[#171717] hover:bg-[#CDE8CF]"
                >
                  <QrCode className="h-4 w-4" /> Scan
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleImeiAdd(imeiInput)}
                className="shrink-0 rounded-xl bg-[#171717] px-5 py-2.5 text-sm font-extrabold text-white hover:bg-[#2A2A2A]"
              >
                Add
              </button>
            </div>

            {soldImeiAlert && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                {soldImeiAlert.message}
              </div>
            )}

            {/* Cart Items List */}
            {cartDevices.length > 0 ? (
              <div className="space-y-2 rounded-xl border border-[#DCDCDC] bg-[#EFEFEF]/40 p-3">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-[#171717]">
                  <span>Mobiles in Cart ({cartDevices.length})</span>
                  <span>Total: {formatCurrency(cartSubtotal)}</span>
                </div>
                {cartDevices.map((d) => {
                  const unitVal = unitPrices[d.id] ?? String(defaultPriceFor(d));
                  const itemBelowMin =
                    isSeller && d.minSellingPrice > 0 && (Number(unitVal) || 0) < d.minSellingPrice;
                  return (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCDCDC] bg-white p-3"
                    >
                      <div className="min-w-0 flex-1 text-xs">
                        <p className="font-extrabold text-slate-900">
                          {d.brand} {d.model} ({d.ram}/{d.storage}){d.color ? ` • ${d.color}` : ''}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          IMEI: {d.imei} • {branchName(d.branchId)} • {d.grade}
                        </p>
                        {itemBelowMin && (
                          <p className="mt-0.5 text-[11px] font-bold text-rose-600">
                            Below Admin min ({formatCurrency(d.minSellingPrice)})
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1 rounded-lg border bg-slate-50 px-2 py-1">
                          <span className="text-xs font-bold text-slate-500">₹</span>
                          <input
                            type="number"
                            value={unitVal}
                            onChange={(e) =>
                              setUnitPrices((prev) => ({ ...prev, [d.id]: e.target.value }))
                            }
                            aria-label={`Price for ${d.brand} ${d.model}`}
                            className="w-24 bg-transparent text-right text-sm font-extrabold text-slate-900 focus:outline-none"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(d.id)}
                          aria-label={`Remove ${d.brand} ${d.model}`}
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                Cart is empty — enter or scan an IMEI above to add a mobile.
              </div>
            )}

            {/* Admin Minimum Override for single Customer sale */}
            {belowMin && !isBulkSale && cartDevices.length === 1 && (
              <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs">
                <p className="font-bold text-rose-700">Price below Admin minimum ({formatCurrency(effectiveSingleFloor)}).</p>
                <div className="flex flex-wrap gap-2">
                  <input
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Reason for discount override"
                    className="flex-1 rounded-lg border px-2 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!singleCartDevice) return;
                      await requestPriceOverride(singleCartDevice, netPayable, overrideReason || 'Customer negotiation');
                      showToast('Override request sent live to Admin!');
                    }}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 font-bold text-white"
                  >
                    Request Admin Override
                  </button>
                </div>
                {activeOverride?.overrideCode && (
                  <p className="font-bold text-[#234E29]">
                    Admin Issued Code: {activeOverride.overrideCode} ({activeOverride.status})
                  </p>
                )}
                <input
                  value={overrideCodeInput}
                  onChange={(e) => setOverrideCodeInput(e.target.value)}
                  placeholder="Enter OVR-XXXXXX code"
                  className="w-48 rounded-lg border px-2 py-1.5"
                />
              </div>
            )}
          </div>
        </div>

        {/* RIGHT SIDE: Step 2 (Customer/Dealer Details) + Step 3 (Sticky Cart Summary & Checkout) */}
        <div className="min-w-0 space-y-4 lg:sticky lg:top-[76px]">
          {/* STEP 2: Customer Details OR Dealer Details */}
          <div className="space-y-3 rounded-[20px] border border-[#E2E2E2] bg-white p-5">
            <h2 className="text-sm font-extrabold text-slate-900">
              {isBulkSale ? '2. Dealer Details' : '2. Customer Details'}
            </h2>

            {isBulkSale && dealers.length > 0 && (
              <select
                value={selectedDealerId}
                onChange={(e) => handleSelectSavedDealer(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold"
              >
                <option value="">Recall Saved Dealer...</option>
                {dealers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.shopName} • {d.phone}{d.gstin ? ` • GST: ${d.gstin}` : ''}
                  </option>
                ))}
              </select>
            )}

            <div className="space-y-2.5">
              {isBulkSale ? (
                <>
                  <input
                    value={partyPhone}
                    onChange={(e) => handlePartyPhoneChange(e.target.value)}
                    inputMode="tel"
                    placeholder="Dealer Mobile Number * (Auto-recalls details)"
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                  {recalledDealerName && (
                    <p className="flex items-center gap-1.5 rounded-lg bg-[#EFEFEF] px-2.5 py-1.5 text-[11px] font-bold text-[#171717]">
                      <UserCheck className="h-3.5 w-3.5" /> Recalled saved dealer: {recalledDealerName}
                    </p>
                  )}
                  <input
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    placeholder="Dealer Name *"
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                  <textarea
                    value={partyAddress}
                    onChange={(e) => setPartyAddress(e.target.value)}
                    placeholder="Dealer Address"
                    rows={2}
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#DCDCDC] bg-[#EFEFEF]/50 px-3 py-2 text-xs font-bold text-[#171717]">
                    <input
                      type="checkbox"
                      checked={includeGst}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setIncludeGst(checked);
                        if (checked && gstChoice === 'none') setGstChoice('normal');
                      }}
                      className="h-4 w-4 accent-[#171717]"
                    />
                    Add GST (Apply GST &amp; save GSTIN on dealer record)
                  </label>
                  {includeGst && (
                    <input
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value.toUpperCase())}
                      placeholder="Dealer GSTIN Number"
                      className="w-full rounded-xl border border-[#CFCFCF] px-3 py-2 text-sm font-semibold uppercase"
                    />
                  )}
                </>
              ) : (
                <>
                  <input
                    value={partyName}
                    onChange={(e) => setPartyName(e.target.value)}
                    placeholder="Customer Name *"
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                  <input
                    value={partyPhone}
                    onChange={(e) => setPartyPhone(e.target.value)}
                    inputMode="tel"
                    placeholder="Customer Mobile Number *"
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                  <textarea
                    value={partyAddress}
                    onChange={(e) => setPartyAddress(e.target.value)}
                    placeholder="Customer Address"
                    rows={2}
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                </>
              )}
            </div>

            {/* Sale Photos & Supporting Documents (Firebase Storage) */}
            <div className="space-y-2 rounded-xl border border-dashed border-[#CFCFCF] bg-slate-50/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-slate-700">
                  Handover Photos &amp; Docs (Optional)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={uploadingSaleFile}
                    onClick={() => setSaleCameraOpen(true)}
                    className="inline-flex min-h-0 items-center gap-1 rounded-lg bg-[#171717] px-2.5 py-1 text-[11px] font-bold text-white"
                  >
                    <Camera className="h-3 w-3" /> Photo
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#CFCFCF] bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-[#EFEFEF]">
                    <Paperclip className="h-3 w-3" /> {uploadingSaleFile ? 'Uploading...' : 'PDF / File'}
                    <input
                      type="file"
                      multiple
                      accept="image/*,.pdf,application/pdf,.doc,.docx,.txt"
                      className="hidden"
                      onChange={async (e) => {
                        const files = e.target.files;
                        if (!files || !files.length) return;
                        setUploadingSaleFile(true);
                        try {
                          const photos: string[] = [];
                          const docs: string[] = [];
                          for (const file of Array.from(files)) {
                            if (file.type.startsWith('image/')) {
                              photos.push(await uploadCompressedImage(file, 'sales', `${cartDevices[0]?.imei || 'sale'}-photo`));
                            } else {
                              docs.push(await uploadFileToStorage(file, 'sale_documents', file.name, file.type));
                            }
                          }
                          if (photos.length) setSalePhotoUrls((prev) => [...prev, ...photos]);
                          if (docs.length) setSaleDocumentUrls((prev) => [...prev, ...docs]);
                          showToast(`Saved ${photos.length + docs.length} file(s) to Firebase Storage`);
                        } catch (err) {
                          showToast((err as Error)?.message || 'File upload failed');
                        } finally {
                          setUploadingSaleFile(false);
                          e.target.value = '';
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
              {(salePhotoUrls.length > 0 || saleDocumentUrls.length > 0) && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {salePhotoUrls.map((url, idx) => (
                    <div key={`sp-${idx}`} className="relative h-12 w-12 overflow-hidden rounded-lg border bg-white">
                      <img src={url} alt={`Sale photo ${idx + 1}`} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setSalePhotoUrls((prev) => prev.filter((u) => u !== url))}
                        className="absolute right-0.5 top-0.5 rounded-full bg-black/75 p-0.5 text-white"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  ))}
                  {saleDocumentUrls.map((url, idx) => (
                    <div key={`sd-${idx}`} className="inline-flex items-center gap-1 rounded-lg border bg-white px-2 py-1 text-[10px] font-semibold text-slate-700">
                      <FileText className="h-3 w-3 text-[#134E35]" />
                      <a href={url} target="_blank" rel="noreferrer" className="underline">
                        Doc #{idx + 1}
                      </a>
                      <button
                        type="button"
                        onClick={() => setSaleDocumentUrls((prev) => prev.filter((u) => u !== url))}
                        className="text-rose-500"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* STEP 3: Cart Summary & Checkout */}
          <div className="space-y-4 rounded-[20px] border border-[#E2E2E2] bg-white p-5">
            <h2 className="text-sm font-extrabold text-slate-900">3. Cart Summary &amp; Checkout</h2>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block text-[10px] font-bold text-slate-500">Discount (₹)</label>
                <input
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  type="number"
                  min="0"
                  className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold text-slate-500">Warranty (Days)</label>
                <input
                  value={warrantyDays}
                  onChange={(e) => setWarrantyDays(e.target.value)}
                  type="number"
                  min="0"
                  className="w-full rounded-lg border px-2.5 py-1.5 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] font-bold text-slate-500">Date</label>
                <input
                  type="date"
                  value={sellingDate}
                  onChange={(e) => setSellingDate(e.target.value)}
                  className="w-full rounded-lg border px-2 py-1.5 text-xs font-semibold"
                />
              </div>
            </div>

            {/* GST Type Selection */}
            {(!isBulkSale || includeGst) && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-slate-700">Select GST Type</p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setGstChoice('normal')}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                      gstChoice === 'normal'
                        ? 'border-[#171717] bg-[#EFEFEF] text-[#171717]'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    9% CGST + 9% SGST
                  </button>
                  <button
                    type="button"
                    onClick={() => setGstChoice('margin_scheme')}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition ${
                      gstChoice === 'margin_scheme'
                        ? 'border-[#171717] bg-[#EFEFEF] text-[#171717]'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Margin Scheme GST
                  </button>
                </div>
                {!isBulkSale && (
                  <button
                    type="button"
                    onClick={() => setGstChoice('none')}
                    className={`w-full rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                      gstChoice === 'none'
                        ? 'border-slate-700 bg-slate-800 text-white'
                        : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    No GST Required
                  </button>
                )}
              </div>
            )}

            {/* Payment Tabs */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-slate-700">Payment</p>
              <div className="grid grid-cols-3 gap-1.5">
                {PAYMENT_TABS.map((pt) => {
                  const active = paymentMode === pt.mode;
                  return (
                    <button
                      key={pt.mode}
                      type="button"
                      onClick={() => setPaymentMode(pt.mode)}
                      className={`flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-xs font-bold transition ${
                        active
                          ? 'border-[#171717] bg-[#171717] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{pt.emoji}</span>
                      <span>{pt.label}</span>
                    </button>
                  );
                })}
              </div>

              {paymentMode === PaymentMode.SPLIT && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <input value={cashAmt} onChange={(e) => setCashAmt(e.target.value)} type="number" placeholder="Cash (₹)" className="rounded-xl border px-2.5 py-1.5 text-xs" />
                  <input value={upiAmt} onChange={(e) => setUpiAmt(e.target.value)} type="number" placeholder="UPI (₹)" className="rounded-xl border px-2.5 py-1.5 text-xs" />
                  <input value={cardAmt} onChange={(e) => setCardAmt(e.target.value)} type="number" placeholder="Card (₹)" className="rounded-xl border px-2.5 py-1.5 text-xs" />
                </div>
              )}

              {paymentMode === PaymentMode.DUE && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <input value={advancePaid} onChange={(e) => setAdvancePaid(e.target.value)} type="number" placeholder="Advance Paid (₹)" className="rounded-xl border px-2.5 py-1.5 text-xs" />
                  <select value={advanceMode} onChange={(e) => setAdvanceMode(e.target.value as 'Cash' | 'UPI' | 'Card')} className="rounded-xl border px-2.5 py-1.5 text-xs">
                    <option value="Cash">Advance via Cash</option>
                    <option value="UPI">Advance via UPI</option>
                    <option value="Card">Advance via Card</option>
                  </select>
                </div>
              )}
            </div>

            {/* Summary Breakdown */}
            <div className="space-y-1.5 border-t pt-3 text-xs">
              <div className="flex justify-between font-semibold text-slate-700">
                <span>Cart Total ({cartDevices.length} mobile{cartDevices.length === 1 ? '' : 's'})</span>
                <span>{formatCurrency(cartSubtotal)}</span>
              </div>
              {disc > 0 && (
                <div className="flex justify-between text-rose-600">
                  <span>Discount</span>
                  <span>- {formatCurrency(disc)}</span>
                </div>
              )}
              {mrpSavings > 0 && (
                <div className="flex justify-between font-bold text-[#234E29]">
                  <span>MRP Savings</span>
                  <span>{formatCurrency(mrpSavings)}</span>
                </div>
              )}
              {effectiveGstActive ? (
                <>
                  <div className="flex justify-between text-slate-600">
                    <span>CGST (9%{effectiveGstTreatment === 'margin_scheme' ? ' on margin' : ''})</span>
                    <span>{formatCurrency(gstPreview.cgst)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>SGST (9%{effectiveGstTreatment === 'margin_scheme' ? ' on margin' : ''})</span>
                    <span>{formatCurrency(gstPreview.sgst)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-slate-700">
                    <span>Total GST (incl.)</span>
                    <span>{formatCurrency(gstPreview.totalGst)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-slate-500">
                  <span>GST</span>
                  <span>Not Applied</span>
                </div>
              )}
              <div className="flex justify-between border-t pt-2 text-base font-extrabold text-[#171717]">
                <span>Net Payable</span>
                <span>{formatCurrency(netPayable)}</span>
              </div>
            </div>

            {paymentMode === PaymentMode.UPI && netPayable > 0 && (
              <div className="flex flex-col items-center rounded-xl border border-[#E2E2E2] bg-[#EFEFEF]/50 p-3">
                <QRCodeSVG
                  value={`upi://pay?pa=mkcommunication@upi&pn=${encodeURIComponent(shopConfig.shopName)}&am=${netPayable}&cu=INR`}
                  size={112}
                />
                <p className="mt-1.5 text-[11px] font-bold text-[#171717]">
                  Dynamic UPI QR • {formatCurrency(netPayable)}
                </p>
              </div>
            )}

            {/* Negative Margin Block & Manager Approval Request */}
            {belowCostDevices.length > 0 && (
              <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs">
                <p className="flex items-center gap-1.5 font-extrabold text-rose-800">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  {overrideApprovedForSingle
                    ? 'Negative Margin Approved — Ready to Sell'
                    : 'Below Total Cost (Negative Margin Blocked)'}
                </p>
                <p className="text-[11px] text-rose-700">
                  {belowCostDevices.map((d) => {
                    const cost = (d.buyPrice || 0) + (d.repairCost || 0);
                    return `${d.brand} ${d.model}${!isSeller ? ` (Total Cost ${formatCurrency(cost)})` : ''}`;
                  }).join(', ')}
                  . Change selling price above total cost, or get <strong>Super Admin / Admin / Branch Manager</strong> approval.
                </p>

                {singleCartDevice && !isBulkSale && !overrideApprovedForSingle && (
                  <div className="space-y-2 pt-1">
                    {activeOverride?.status === 'pending' ? (
                      <p className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-amber-800">
                        Approval request {activeOverride.requestNumber} is pending manager review…
                      </p>
                    ) : (
                      <div className="flex gap-1.5">
                        <input
                          value={overrideReason}
                          onChange={(e) => setOverrideReason(e.target.value)}
                          placeholder="Reason for selling below cost..."
                          className="min-w-0 flex-1 rounded-lg border bg-white px-2.5 py-1.5 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await requestPriceOverride(
                              singleCartDevice,
                              netPayable,
                              overrideReason || 'Selling below total cost'
                            );
                            setOverrideReason('');
                            showToast('Sent to Super Admin / Admin / Branch Manager for approval');
                          }}
                          className="min-h-0 shrink-0 rounded-lg bg-rose-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-rose-800"
                        >
                          Request Approval
                        </button>
                      </div>
                    )}
                    <input
                      value={overrideCodeInput}
                      onChange={(e) => setOverrideCodeInput(e.target.value)}
                      placeholder="Or enter approved override code (OVR-XXXXXX)"
                      className="w-full rounded-lg border bg-white px-2.5 py-1.5 font-mono text-[11px]"
                    />
                  </div>
                )}

                {overrideApprovedForSingle && activeOverride?.overrideCode && (
                  <p className="rounded-lg bg-[#CDE8CF] px-2.5 py-1 text-[11px] font-bold text-[#171717]">
                    Approved Code: <span className="font-mono">{activeOverride.overrideCode}</span>
                  </p>
                )}
              </div>
            )}

            {/* Two Save Action Buttons */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleCheckout('print')}
                disabled={isCompleting || Boolean(soldImeiAlert?.isSold) || cartDevices.length === 0 || saleBlocked}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#171717] px-3 py-3 text-xs font-extrabold text-white hover:bg-[#2A2A2A] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Printer className="h-4 w-4" />
                {isCompleting ? 'Saving...' : 'Save & Print Invoice'}
              </button>
              <button
                type="button"
                onClick={() => handleCheckout('whatsapp')}
                disabled={isCompleting || Boolean(soldImeiAlert?.isSold) || cartDevices.length === 0 || saleBlocked}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#171717] bg-[#EFEFEF] px-3 py-3 text-xs font-extrabold text-[#171717] hover:bg-[#CDE8CF] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Share2 className="h-4 w-4" />
                {isCompleting ? 'Saving...' : 'Save & WhatsApp'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Completed Sale Banner */}
      {completedTxn && (
        <div className="rounded-2xl border-2 border-[#9E9E9E] bg-[#EFEFEF] p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-[#171717]" />
                <p className="text-sm font-extrabold text-[#171717]">
                  {completedTxn.itemCount > 1 ? 'Bulk Sale Complete' : 'Sale Complete'} • {completedTxn.invoiceNumber}
                </p>
              </div>
              <p className="text-xs font-semibold text-slate-700">
                {completedTxn.itemTitle} • {completedTxn.partyName} • {formatCurrency(completedTxn.amount)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => printSaleInvoiceDirectly(completedTxn, completedDevice, shopConfig, false)}
                className="flex items-center gap-1 rounded-xl bg-[#171717] px-3 py-1.5 text-xs font-bold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Print Invoice
              </button>
              {completedTxn.invoicePdfUrl && (
                <a
                  href={completedTxn.invoicePdfUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 rounded-xl border border-[#134E35] bg-white px-3 py-1.5 text-xs font-bold text-[#134E35]"
                >
                  <FileText className="h-3.5 w-3.5" /> Cloud PDF
                </a>
              )}
              <button
                type="button"
                onClick={() => shareWhatsAppText(buildWhatsAppMessage(completedTxn), completedTxn.partyPhone)}
                className="flex items-center gap-1 rounded-xl border border-[#171717] bg-white px-3 py-1.5 text-xs font-bold text-[#171717]"
              >
                <Share2 className="h-3.5 w-3.5" /> WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
