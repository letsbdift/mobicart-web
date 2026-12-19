import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { Camera, CheckCircle2, FileSpreadsheet, QrCode, Upload } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { BRANDS, COLOR_OPTIONS, RAM_OPTIONS, STORAGE_OPTIONS, lookupTacSpec } from '../data/tacCatalog';
import { BarcodeScannerModal, CameraCaptureModal, DigitalSignatureCanvas } from '../components/BarcodeWidgets';
import { LightboxState, PhotoGallerySection, PhotoLightboxModal } from '../components/PhotoGalleryLightbox';
import { DeviceGrade, DeviceStatus, INVENTORY_TAG_PRESETS, PaymentMode, PaymentStatus, PhoneDevice } from '../types/models';
import { exportShapathPatraPdf, shareWhatsAppText } from '../services/exporters';

export const BuyPhonePage: React.FC = () => {
  const {
    devices,
    tacSpecs,
    shopConfig,
    currentUser,
    buybackHandoff,
    setBuybackHandoff,
    submitCustomerPurchase,
    bulkImportDevices,
    uploadCompressedImage,
    showToast
  } = useMobiCart();

  const [tab, setTab] = useState<'single' | 'bulk'>('single');
  const [imei, setImei] = useState(buybackHandoff?.imei || '');
  const [imei2, setImei2] = useState('');
  const [brand, setBrand] = useState(buybackHandoff?.spec.brand || BRANDS[0]);
  const [model, setModel] = useState(buybackHandoff?.spec.model || '');
  const [ram, setRam] = useState(buybackHandoff?.spec.ram || '8 GB');
  const [storage, setStorage] = useState(buybackHandoff?.spec.storage || '128 GB');
  const [color, setColor] = useState(buybackHandoff?.spec.color || 'Black');
  const [grade, setGrade] = useState<string>(buybackHandoff?.grade || DeviceGrade.A);
  const [gstTreatment, setGstTreatment] = useState<'normal' | 'margin_scheme'>('margin_scheme');

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [kycDocType, setKycDocType] = useState('Aadhaar');
  const [kycDocNumber, setKycDocNumber] = useState('');
  const [kycComplete, setKycComplete] = useState(true);

  const [hasBox, setHasBox] = useState(buybackHandoff?.hasBox ?? false);
  const [hasCharger, setHasCharger] = useState(buybackHandoff?.hasCharger ?? false);
  const [hasBill, setHasBill] = useState(false);

  const [buyPrice, setBuyPrice] = useState('');
  const [minSellingPrice, setMinSellingPrice] = useState('');
  const [targetSellPrice, setTargetSellPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [paymentMode, setPaymentMode] = useState<string>(PaymentMode.UPI);
  const [paymentStatus, setPaymentStatus] = useState<string>(PaymentStatus.PAID);
  const [paidNow, setPaidNow] = useState('');
  const [cashSplit, setCashSplit] = useState('');
  const [upiSplit, setUpiSplit] = useState('');
  const [partialOutflowMode, setPartialOutflowMode] = useState<'Cash' | 'UPI'>('Cash');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [readyNow, setReadyNow] = useState(true);
  const [notes, setNotes] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>(['Walk-in KYC']);

  const [devicePhotos, setDevicePhotos] = useState<string[]>([]);
  const [kycPhotos, setKycPhotos] = useState<string[]>([]);
  const [signature, setSignature] = useState('');
  const [remindAccessory, setRemindAccessory] = useState(false);
  const [accessoryDue, setAccessoryDue] = useState('');

  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraTarget, setCameraTarget] = useState<'devices' | 'kyc' | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [savedForShapath, setSavedForShapath] = useState<PhoneDevice | null>(null);
  const [shapathLang, setShapathLang] = useState<'English' | 'Hindi' | 'Bilingual'>('Bilingual');

  // Bulk import state
  const [bulkRows, setBulkRows] = useState<Record<string, string>[]>([]);
  const [bulkLot, setBulkLot] = useState('');

  const duplicate = imei.length >= 8 ? devices.find((d) => d.imei === imei && d.status !== DeviceStatus.SOLD) : undefined;

  const handleImeiChange = (raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(0, 15);
    setImei(clean);
    if (clean.length >= 8) {
      const spec = lookupTacSpec(clean, tacSpecs);
      if (spec) {
        setBrand(spec.brand);
        setModel(spec.model);
        setRam(spec.ram);
        setStorage(spec.storage);
        setColor(spec.color);
        if (!buyPrice) setBuyPrice(String(spec.baseBuybackPrice));
        if (!targetSellPrice) setTargetSellPrice(String(spec.typicalRetailPrice));
      }
    }
  };

  const handleFiles = async (files: FileList | null, target: 'devices' | 'kyc') => {
    if (!files?.length) return;
    let uploadedCount = 0;
    for (const file of Array.from(files)) {
      try {
        const url = await uploadCompressedImage(file, target, imei || 'phone');
        if (target === 'devices') setDevicePhotos((p) => [...p, url]);
        else setKycPhotos((p) => [...p, url]);
        uploadedCount++;
      } catch (err) {
        showToast((err as Error).message || 'Failed to process selected image');
      }
    }
    if (uploadedCount > 0) showToast(`Uploaded ${uploadedCount} compressed photo(s)`);
  };

  const submitSingle = async () => {
    const bp = Number(buyPrice);
    if (imei.length < 8 || !model || !customerName || bp <= 0) {
      showToast('Enter IMEI, Model, Seller Name & Buy Price.');
      return;
    }
    if (duplicate) {
      showToast(`Duplicate stock: IMEI ${imei} is already ${duplicate.status}`);
      return;
    }
    const rawPaid =
      paymentMode === PaymentMode.SPLIT
        ? (Number(cashSplit) || 0) + (Number(upiSplit) || 0)
        : paymentStatus === PaymentStatus.PARTIAL || paymentMode === PaymentMode.DUE
          ? Number(paidNow) || 0
          : paymentStatus === PaymentStatus.PAID
            ? bp
            : 0;
    const paid = Math.min(Math.max(0, rawPaid), bp);
    const cashOutflow =
      paymentMode === PaymentMode.SPLIT
        ? Math.min(Math.max(0, Number(cashSplit) || 0), paid)
        : paymentMode === PaymentMode.CASH
          ? paid
          : paymentMode === PaymentMode.UPI
            ? 0
            : partialOutflowMode === 'Cash'
              ? paid
              : 0;
    const upiOutflow =
      paymentMode === PaymentMode.SPLIT
        ? Math.min(Math.max(0, Number(upiSplit) || 0), paid)
        : paymentMode === PaymentMode.UPI
          ? paid
          : paymentMode === PaymentMode.CASH
            ? 0
            : partialOutflowMode === 'UPI'
              ? paid
              : 0;
    const resolvedPayStatus =
      paid >= bp - 0.01 ? PaymentStatus.PAID : paid <= 0 ? PaymentStatus.DUE : PaymentStatus.PARTIAL;
    const devPayload: Omit<PhoneDevice, 'id'> = {
      branchId: currentUser?.branchId || 'ALL',
      imei,
      imei2,
      brand,
      model,
      ram,
      storage,
      color,
      grade,
      status: readyNow ? DeviceStatus.IN_STOCK : DeviceStatus.IN_REPAIR,
      readyToSell: readyNow,
      sourceType: 'Customer',
      customerName,
      customerPhone,
      customerAddress,
      kycDocType,
      kycDocNumber,
      kycComplete,
      kycSubmittedAt: new Date(purchaseDate).getTime(),
      kycImageUrls: kycPhotos,
      devicePhotoUrls: devicePhotos,
      sellerSignatureUrl: signature,
      shapathGenerated: true,
      hasBox,
      hasCharger,
      hasBill,
      gstTreatment,
      buyPrice: bp,
      repairCost: 0,
      mrp: Number(mrp) || 0,
      wholesalePrice: Number(wholesalePrice) || 0,
      minSellingPrice: Number(minSellingPrice) || 0,
      targetSellPrice: Number(targetSellPrice) || Math.round(bp * 1.22),
      soldPrice: 0,
      discount: 0,
      warrantyDays: shopConfig.defaultWarrantyDays,
      paymentMode,
      paymentStatus: resolvedPayStatus,
      paidAmount: paid,
      cashPaid: cashOutflow,
      upiPaid: upiOutflow,
      soldToCustomerName: '',
      soldToCustomerPhone: '',
      soldAt: 0,
      purchasedAt: new Date(purchaseDate).getTime(),
      diagnosticPassed: readyNow,
      diagnosticReport: buybackHandoff?.diagnosticReport,
      inventoryTags: selectedTags,
      notes
    };

    const rems = remindAccessory
      ? [{ category: 'Accessory Collect', title: `Collect missing accessories (${brand} ${model})`, scheduledAt: accessoryDue ? new Date(accessoryDue).getTime() : Date.now() + 86400000, notes: 'Collect missing box/charger/bill' }]
      : [];

    const id = await submitCustomerPurchase(devPayload, rems);
    setBuybackHandoff(null);
    setSavedForShapath({ ...devPayload, id });
    showToast('Purchase saved cleanly to mobile-town!');
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {scannerOpen && <BarcodeScannerModal onDetected={handleImeiChange} onClose={() => setScannerOpen(false)} />}
      {cameraTarget && (
        <CameraCaptureModal
          title={cameraTarget === 'devices' ? 'Direct Camera — Mobile Photo' : 'Direct Camera — KYC ID'}
          onCapture={async (blob) => {
            const url = await uploadCompressedImage(blob, cameraTarget, imei || 'cam');
            if (cameraTarget === 'devices') setDevicePhotos((p) => [...p, url]);
            else setKycPhotos((p) => [...p, url]);
            showToast('Captured & uploaded compressed photo');
          }}
          onClose={() => setCameraTarget(null)}
        />
      )}

      {savedForShapath && (
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-extrabold text-[#134E35]">
              <CheckCircle2 className="h-5 w-5" /> Saved! Print / Share Shapath Patra
            </p>
            <div className="flex items-center gap-2">
              <select value={shapathLang} onChange={(e) => setShapathLang(e.target.value as typeof shapathLang)} className="rounded-lg border px-2 py-1 text-xs">
                <option value="Bilingual">Bilingual (Hindi + English)</option>
                <option value="English">English</option>
                <option value="Hindi">Hindi</option>
              </select>
              <button onClick={() => exportShapathPatraPdf(savedForShapath, shopConfig, shapathLang)} className="rounded-xl bg-[#134E35] px-3 py-1.5 text-xs font-bold text-white">
                Download Shapath PDF
              </button>
              <button
                onClick={() => shareWhatsAppText(`Shapath Patra Confirmed: ${savedForShapath.brand} ${savedForShapath.model} | IMEI ${savedForShapath.imei} | Seller: ${savedForShapath.customerName}`)}
                className="rounded-xl border border-emerald-700 px-3 py-1.5 text-xs font-bold text-[#134E35]"
              >
                WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <h1 className="text-xl font-extrabold text-slate-900">Buy Mobile &amp; KYC Intake</h1>
        <div className="flex rounded-xl bg-white p-1 text-xs font-bold shadow-sm">
          <button onClick={() => setTab('single')} className={`rounded-lg px-3 py-1.5 ${tab === 'single' ? 'bg-[#134E35] text-white' : 'text-slate-600'}`}>
            1-Min Buyback
          </button>
          <button onClick={() => setTab('bulk')} className={`rounded-lg px-3 py-1.5 ${tab === 'bulk' ? 'bg-[#134E35] text-white' : 'text-slate-600'}`}>
            Bulk CSV/Excel
          </button>
        </div>
      </div>

      {tab === 'bulk' ? (
        <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-sm font-bold"><FileSpreadsheet className="h-4 w-4 text-[#134E35]" /> Bulk CSV / Excel Import with Auto-Lot ID</h2>
          <div className="flex flex-wrap gap-3">
            <input value={bulkLot} onChange={(e) => setBulkLot(e.target.value)} placeholder="Lot ID (auto if blank)" className="rounded-xl border px-3 py-2 text-xs" />
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                const reader = new FileReader();
                reader.onload = (ev) => {
                  const wb = XLSX.read(ev.target?.result, { type: 'binary' });
                  const ws = wb.Sheets[wb.SheetNames[0]];
                  setBulkRows(XLSX.utils.sheet_to_json<Record<string, string>>(ws));
                };
                reader.readAsBinaryString(f);
              }}
              className="text-xs"
            />
          </div>
          {bulkRows.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs font-semibold text-emerald-700">Parsed {bulkRows.length} rows (auto-deduplicated by IMEI)</p>
              <button
                onClick={async () => {
                  const mapped: Omit<PhoneDevice, 'id'>[] = bulkRows.map((r) => ({
                    branchId: currentUser?.branchId || 'ALL',
                    imei: String(r.IMEI || r.imei || r['IMEI Number'] || '').trim(),
                    brand: String(r.Brand || r.brand || 'Apple'),
                    model: String(r.Model || r.model || r['Model Name'] || 'Mobile'),
                    ram: String(r.RAM || r.ram || '8 GB'),
                    storage: String(r.Storage || r.storage || '128 GB'),
                    color: String(r.Color || r.color || 'Black'),
                    grade: String(r.Grade || r.grade || DeviceGrade.A),
                    status: DeviceStatus.IN_STOCK,
                    readyToSell: true,
                    sourceType: 'Dealer',
                    customerName: 'Bulk Import',
                    customerPhone: '',
                    customerAddress: '',
                    kycDocType: 'GST Bill',
                    kycDocNumber: '',
                    kycComplete: true,
                    kycSubmittedAt: Date.now(),
                    kycImageUrls: [],
                    devicePhotoUrls: [],
                    sellerSignatureUrl: '',
                    shapathGenerated: false,
                    hasBox: false,
                    hasCharger: false,
                    hasBill: true,
                    buyPrice: Number(r.BuyPrice || r.Cost || 0),
                    repairCost: 0,
                    targetSellPrice: Number(r['Selling Price'] || r.SellPrice || 0),
                    minSellingPrice: Number(r.MinPrice || 0),
                    soldPrice: 0,
                    discount: 0,
                    warrantyDays: shopConfig.defaultWarrantyDays,
                    paymentMode: PaymentMode.BANK,
                    paymentStatus: PaymentStatus.PAID,
                    paidAmount: 0,
                    cashPaid: 0,
                    upiPaid: 0,
                    soldToCustomerName: '',
                    soldToCustomerPhone: '',
                    soldAt: 0,
                    purchasedAt: Date.now(),
                    diagnosticPassed: true,
                    notes: 'Bulk import'
                  }));
                  const count = await bulkImportDevices(mapped, bulkLot || undefined);
                  showToast(`Imported ${count} unique devices`);
                  setBulkRows([]);
                }}
                className="rounded-xl bg-[#134E35] px-4 py-2 text-xs font-bold text-white"
              >
                Confirm &amp; Import Unique IMEIs
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* 1. IMEI & Specs */}
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-sm font-extrabold text-slate-900">1. IMEI Scan &amp; Specifications</h2>
            <div className="flex gap-2">
              <input
                value={imei}
                onChange={(e) => handleImeiChange(e.target.value)}
                placeholder="15-Digit IMEI 1 *"
                className="flex-1 rounded-xl border px-3 py-2 text-sm"
              />
              <input
                value={imei2}
                onChange={(e) => setImei2(e.target.value.replace(/\D/g, '').slice(0, 15))}
                placeholder="IMEI 2 (Opt)"
                className="w-44 rounded-xl border px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-[#134E35]"
              >
                <QrCode className="h-4 w-4" /> Scan
              </button>
            </div>
            {duplicate && <p className="text-xs font-bold text-rose-600">Duplicate Stock Alert: {duplicate.brand} {duplicate.model} is already {duplicate.status}</p>}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <select value={brand} onChange={(e) => setBrand(e.target.value)} className="rounded-xl border px-3 py-2 text-sm">
                {brand && !BRANDS.includes(brand) && <option value={brand}>{brand}</option>}
                {BRANDS.map((b) => <option key={b}>{b}</option>)}
              </select>
              <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model Name *" className="rounded-xl border px-3 py-2 text-sm" />
              <select value={ram} onChange={(e) => setRam(e.target.value)} className="rounded-xl border px-3 py-2 text-sm">
                {ram && !RAM_OPTIONS.includes(ram) && <option value={ram}>{ram}</option>}
                {RAM_OPTIONS.map((r) => <option key={r}>{r}</option>)}
              </select>
              <select value={storage} onChange={(e) => setStorage(e.target.value)} className="rounded-xl border px-3 py-2 text-sm">
                {storage && !STORAGE_OPTIONS.includes(storage) && <option value={storage}>{storage}</option>}
                {STORAGE_OPTIONS.map((s) => <option key={s}>{s}</option>)}
              </select>
              <select value={color} onChange={(e) => setColor(e.target.value)} className="rounded-xl border px-3 py-2 text-sm">
                {color && !COLOR_OPTIONS.includes(color) && <option value={color}>{color}</option>}
                {COLOR_OPTIONS.map((c) => <option key={c}>{c}</option>)}
              </select>
              <select value={grade} onChange={(e) => setGrade(e.target.value)} className="rounded-xl border px-3 py-2 text-sm">
                {Object.values(DeviceGrade).map((g) => <option key={g}>{g}</option>)}
              </select>
            </div>
          </div>

          {/* 2. Camera Capture, Gallery Upload & Digital Signature */}
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-sm font-extrabold text-slate-900">2. Device Photos (Min 6 recommended), ID Proof &amp; Digital Signature</h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setCameraTarget('devices')} className="flex items-center gap-1.5 rounded-xl bg-[#134E35] px-3 py-2 text-xs font-bold text-white">
                <Camera className="h-4 w-4" /> Direct Camera ({devicePhotos.length})
              </button>
              <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                <Upload className="h-4 w-4" /> Upload Mobile Gallery
                <input type="file" multiple accept="image/*" className="hidden" onChange={(e) => handleFiles(e.target.files, 'devices')} />
              </label>
              <button type="button" onClick={() => setCameraTarget('kyc')} className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-bold text-[#134E35]">
                <Camera className="h-4 w-4" /> KYC ID Camera ({kycPhotos.length})
              </button>
              <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                <Upload className="h-4 w-4" /> Upload KYC Gallery
                <input type="file" multiple accept="image/*" className="hidden" onChange={(e) => handleFiles(e.target.files, 'kyc')} />
              </label>
            </div>
            {devicePhotos.length > 0 && (
              <PhotoGallerySection
                label="Mobile Photographs"
                urls={devicePhotos}
                emptyMessage=""
                onOpenLightbox={setLightbox}
                onRemove={(url) => setDevicePhotos((p) => p.filter((x) => x !== url))}
              />
            )}
            {kycPhotos.length > 0 && (
              <PhotoGallerySection
                label="KYC / ID Proof Photos"
                urls={kycPhotos}
                emptyMessage=""
                onOpenLightbox={setLightbox}
                onRemove={(url) => setKycPhotos((p) => p.filter((x) => x !== url))}
              />
            )}
            {lightbox && <PhotoLightboxModal state={lightbox} onClose={() => setLightbox(null)} />}
            <DigitalSignatureCanvas value={signature} onChange={setSignature} />
          </div>

          {/* 3. Seller KYC & Pricing */}
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-sm font-extrabold text-slate-900">3. Seller KYC, Pricing &amp; Reminders</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Seller Full Name *" className="rounded-xl border px-3 py-2 text-sm" />
              <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="Contact Number *" className="rounded-xl border px-3 py-2 text-sm" />
              <input value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} placeholder="Address" className="rounded-xl border px-3 py-2 text-sm" />
              <select value={kycDocType} onChange={(e) => setKycDocType(e.target.value)} className="rounded-xl border px-3 py-2 text-sm">
                <option>Aadhaar</option><option>PAN</option><option>Driving License</option><option>Voter ID</option>
              </select>
              <input value={kycDocNumber} onChange={(e) => setKycDocNumber(e.target.value)} placeholder="ID Number" className="rounded-xl border px-3 py-2 text-sm" />
              <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className="rounded-xl border px-3 py-2 text-sm" />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <input value={buyPrice} onChange={(e) => setBuyPrice(e.target.value)} type="number" placeholder="Buy Price (₹) *" className="rounded-xl border px-3 py-2 text-sm" />
              <input value={minSellingPrice} onChange={(e) => setMinSellingPrice(e.target.value)} type="number" placeholder="Min Sell Price" className="rounded-xl border px-3 py-2 text-sm" />
              <input value={targetSellPrice} onChange={(e) => setTargetSellPrice(e.target.value)} type="number" placeholder="Target Sell (₹)" className="rounded-xl border px-3 py-2 text-sm" />
              <input value={mrp} onChange={(e) => setMrp(e.target.value)} type="number" placeholder="MRP (₹)" className="rounded-xl border px-3 py-2 text-sm" />
              <input value={wholesalePrice} onChange={(e) => setWholesalePrice(e.target.value)} type="number" placeholder="Wholesale (₹)" className="rounded-xl border px-3 py-2 text-sm" />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={hasBox} onChange={(e) => setHasBox(e.target.checked)} /> Box</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={hasCharger} onChange={(e) => setHasCharger(e.target.checked)} /> Charger</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={hasBill} onChange={(e) => setHasBill(e.target.checked)} /> Bill</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={kycComplete} onChange={(e) => setKycComplete(e.target.checked)} /> KYC Verified</label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={readyNow} onChange={(e) => setReadyNow(e.target.checked)} />
                {readyNow ? 'Ready to Sell Now (Ready Stock)' : 'Needs Repair / Parts (Routes to Repair Pipeline)'}
              </label>
              <select value={gstTreatment} onChange={(e) => setGstTreatment(e.target.value as 'normal' | 'margin_scheme')} className="rounded-lg border px-2 py-1">
                <option value="margin_scheme">Margin Scheme (Sec 32(5))</option>
                <option value="normal">Standard GST 18%</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)} className="rounded-xl border px-3 py-2 text-sm">
                {Object.values(PaymentMode).map((m) => <option key={m}>{m}</option>)}
              </select>
              <select value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value)} className="rounded-xl border px-3 py-2 text-sm">
                {Object.values(PaymentStatus).map((s) => <option key={s}>{s}</option>)}
              </select>
              {paymentMode === PaymentMode.SPLIT ? (
                <div className="grid grid-cols-2 gap-2">
                  <input value={cashSplit} onChange={(e) => setCashSplit(e.target.value)} type="number" placeholder="Cash (₹)" className="rounded-xl border px-2 py-2 text-xs" />
                  <input value={upiSplit} onChange={(e) => setUpiSplit(e.target.value)} type="number" placeholder="UPI (₹)" className="rounded-xl border px-2 py-2 text-xs" />
                </div>
              ) : (paymentStatus === PaymentStatus.PARTIAL || paymentMode === PaymentMode.DUE) ? (
                <div className="flex gap-2">
                  <input value={paidNow} onChange={(e) => setPaidNow(e.target.value)} type="number" placeholder="Upfront Paid (₹)" className="flex-1 rounded-xl border px-3 py-2 text-sm" />
                  {paymentMode !== PaymentMode.CASH && paymentMode !== PaymentMode.UPI && (
                    <select value={partialOutflowMode} onChange={(e) => setPartialOutflowMode(e.target.value as 'Cash' | 'UPI')} className="rounded-xl border px-2 py-2 text-xs">
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                    </select>
                  )}
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3 text-xs">
              <label className="flex items-center gap-1.5 font-semibold">
                <input type="checkbox" checked={remindAccessory} onChange={(e) => setRemindAccessory(e.target.checked)} /> Missing Accessory Reminder
              </label>
              {remindAccessory && <input type="datetime-local" value={accessoryDue} onChange={(e) => setAccessoryDue(e.target.value)} className="rounded-lg border px-2 py-1" />}
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-bold text-slate-700">MobiCart Inventory Tracking Tags</p>
              <div className="flex flex-wrap gap-1.5">
                {INVENTORY_TAG_PRESETS.map((tag) => {
                  const active = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setSelectedTags(active ? selectedTags.filter((t) => t !== tag) : [...selectedTags, tag])}
                      className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                        active ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Intake / condition notes..." className="w-full rounded-xl border px-3 py-2 text-sm" />

            <button onClick={submitSingle} className="w-full rounded-xl bg-[#134E35] py-3 text-sm font-bold text-white hover:bg-[#0e3c29]">
              Save Purchase &amp; Generate Shapath Patra
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
