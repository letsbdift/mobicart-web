import React, { useCallback, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Camera, CheckCircle2, Download, FileSpreadsheet, Loader2, MapPin, QrCode, Upload } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { BRANDS, COLOR_OPTIONS, RAM_OPTIONS, STORAGE_OPTIONS, lookupTacSpec } from '../data/tacCatalog';
import { BarcodeScannerModal, CameraCaptureModal, DigitalSignatureCanvas } from '../components/BarcodeWidgets';
import { LightboxState, PhotoGallerySection, PhotoLightboxModal } from '../components/PhotoGalleryLightbox';
import { DeviceGrade, DeviceStatus, INVENTORY_TAG_PRESETS, PaymentMode, PaymentStatus, PhoneDevice } from '../types/models';
import { exportShapathPatraPdf, shareWhatsAppText } from '../services/exporters';
import { formatCurrency } from '../services/gstAndMath';

const CONDITION_CHECK_ITEMS = [
  'Screen',
  'Body',
  'Back Glass',
  'Camera',
  'Fingerprint / Face ID',
  'Charging',
  'Buttons',
  'Network',
  'Battery Health'
] as const;

const GRADE_CHECKBOXES = [DeviceGrade.A, DeviceGrade.B, DeviceGrade.C, DeviceGrade.D] as const;

const CSV_TEMPLATE_HEADERS = [
  'IMEI',
  'IMEI2',
  'Brand',
  'Model',
  'RAM',
  'Storage',
  'Color',
  'Grade',
  'BuyPrice',
  'MinSellingPrice',
  'SellingPrice',
  'MRP',
  'WholesalePrice',
  'PurchaseLocation',
  'BatteryHealthPercent',
  'CompanyWarranty',
  'ConditionChecks',
  'HasBox',
  'HasCharger',
  'HasBill',
  'SellerName',
  'SellerPhone',
  'Notes'
];

interface ParsedBulkRow {
  imei: string;
  imei2: string;
  brand: string;
  model: string;
  ram: string;
  storage: string;
  color: string;
  grade: string;
  buyPrice: number;
  minSellingPrice: number;
  sellingPrice: number;
  mrp: number;
  wholesalePrice: number;
  branchId: string;
  batteryHealthPercent: number | null;
  companyWarranty: string;
  conditionChecklist: Record<string, boolean>;
  hasBox: boolean;
  hasCharger: boolean;
  hasBill: boolean;
  sellerName: string;
  sellerPhone: string;
  notes: string;
}

export const BuyPhonePage: React.FC = () => {
  const {
    devices,
    rawDevicesForAdmin,
    branches,
    selectedBranchId,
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

  const defaultBranch = useMemo(() => {
    if (selectedBranchId && selectedBranchId !== 'ALL' && branches.some((b) => b.id === selectedBranchId)) {
      return selectedBranchId;
    }
    if (currentUser?.branchId && currentUser.branchId !== 'ALL' && branches.some((b) => b.id === currentUser.branchId)) {
      return currentUser.branchId;
    }
    return branches[0]?.id || 'branch-kora';
  }, [selectedBranchId, currentUser, branches]);

  const [tab, setTab] = useState<'single' | 'bulk'>('single');
  const [purchaseLocationId, setPurchaseLocationId] = useState<string>(defaultBranch);
  const [imei, setImei] = useState(buybackHandoff?.imei || '');
  const [imei2, setImei2] = useState('');
  const [brand, setBrand] = useState(buybackHandoff?.spec.brand || BRANDS[0]);
  const [model, setModel] = useState(buybackHandoff?.spec.model || '');
  const [ram, setRam] = useState(buybackHandoff?.spec.ram || '8 GB');
  const [storage, setStorage] = useState(buybackHandoff?.spec.storage || '128 GB');
  const [color, setColor] = useState(buybackHandoff?.spec.color || 'Black');
  const [grade, setGrade] = useState<string>(buybackHandoff?.grade || DeviceGrade.A);
  const [gstTreatment, setGstTreatment] = useState<'normal' | 'margin_scheme'>('margin_scheme');

  // Condition Checklist, Battery Health %, and Company Warranty
  const [conditionChecklist, setConditionChecklist] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(CONDITION_CHECK_ITEMS.map((item) => [item, true]))
  );
  const [batteryHealthPct, setBatteryHealthPct] = useState<string>(
    buybackHandoff?.diagnosticReport?.batteryHealthPercent
      ? String(buybackHandoff.diagnosticReport.batteryHealthPercent)
      : ''
  );
  const [companyWarranty, setCompanyWarranty] = useState<string>('');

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

  const [scannerTarget, setScannerTarget] = useState<'imei1' | 'imei2' | null>(null);
  const [cameraTarget, setCameraTarget] = useState<'devices' | 'kyc' | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [savedForShapath, setSavedForShapath] = useState<PhoneDevice | null>(null);
  const [shapathLang, setShapathLang] = useState<'English' | 'Hindi' | 'Bilingual'>('Bilingual');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Bulk import state
  const [bulkRows, setBulkRows] = useState<ParsedBulkRow[]>([]);
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkLot, setBulkLot] = useState('');
  const [bulkBranchId, setBulkBranchId] = useState<string>(defaultBranch);
  const [isBulkSaving, setIsBulkSaving] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const checkPool = rawDevicesForAdmin.length ? rawDevicesForAdmin : devices;
  const duplicate =
    imei.length >= 8 ? checkPool.find((d) => d.imei === imei && d.status !== DeviceStatus.SOLD) : undefined;

  const handleImeiChange = useCallback(
    (raw: string) => {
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
    },
    [tacSpecs, buyPrice, targetSellPrice]
  );

  const handleBarcodeDetected = useCallback(
    (raw: string) => {
      if (scannerTarget === 'imei2') {
        setImei2(raw.replace(/\D/g, '').slice(0, 15));
      } else {
        handleImeiChange(raw);
      }
    },
    [scannerTarget, handleImeiChange]
  );

  const closeScanner = useCallback(() => setScannerTarget(null), []);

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
    setSaveError(null);
    const bp = Number(buyPrice);
    if (imei.trim().length < 8) {
      const msg = 'Enter at least 8 digits for IMEI 1.';
      setSaveError(msg);
      showToast(msg);
      return;
    }
    if (!model.trim()) {
      const msg = 'Enter Model Name.';
      setSaveError(msg);
      showToast(msg);
      return;
    }
    if (!customerName.trim()) {
      const msg = 'Enter Seller Full Name.';
      setSaveError(msg);
      showToast(msg);
      return;
    }
    if (Number.isNaN(bp) || bp <= 0) {
      const msg = 'Enter a valid Buy Price greater than 0.';
      setSaveError(msg);
      showToast(msg);
      return;
    }
    if (duplicate) {
      const msg = `Duplicate stock: IMEI ${imei} is already ${duplicate.status}.`;
      setSaveError(msg);
      showToast(msg);
      return;
    }

    const parsedBattery = batteryHealthPct.trim()
      ? Math.max(0, Math.min(100, Number(batteryHealthPct)))
      : null;
    if (parsedBattery !== null && Number.isNaN(parsedBattery)) {
      const msg = 'Battery Health % must be a number between 0 and 100 (or left blank).';
      setSaveError(msg);
      showToast(msg);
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
    const purchasedMs = purchaseDate ? new Date(purchaseDate).getTime() : Date.now();
    const targetBranch = purchaseLocationId || defaultBranch;

    const devPayload: Omit<PhoneDevice, 'id'> = {
      branchId: targetBranch,
      imei: imei.trim(),
      imei2: imei2.trim(),
      brand: brand.trim() || BRANDS[0],
      model: model.trim(),
      ram,
      storage,
      color,
      grade,
      status: readyNow ? DeviceStatus.IN_STOCK : DeviceStatus.IN_REPAIR,
      readyToSell: readyNow,
      sourceType: 'Customer',
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerAddress: customerAddress.trim(),
      kycDocType,
      kycDocNumber: kycDocNumber.trim(),
      kycComplete,
      kycSubmittedAt: purchasedMs,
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
      companyWarranty: companyWarranty.trim(),
      batteryHealthPercent: parsedBattery,
      conditionChecklist,
      paymentMode,
      paymentStatus: resolvedPayStatus,
      paidAmount: paid,
      cashPaid: cashOutflow,
      upiPaid: upiOutflow,
      soldToCustomerName: '',
      soldToCustomerPhone: '',
      soldAt: 0,
      purchasedAt: purchasedMs,
      diagnosticPassed: readyNow,
      ...(buybackHandoff?.diagnosticReport ? { diagnosticReport: buybackHandoff.diagnosticReport } : {}),
      inventoryTags: selectedTags,
      notes: notes.trim()
    };

    const rems = remindAccessory
      ? [
          {
            category: 'Accessory Collect',
            title: `Collect missing accessories (${brand} ${model})`,
            scheduledAt: accessoryDue ? new Date(accessoryDue).getTime() : Date.now() + 86400000,
            notes: 'Collect missing box/charger/bill'
          }
        ]
      : [];

    setIsSaving(true);
    try {
      const id = await submitCustomerPurchase(devPayload, rems);
      setBuybackHandoff(null);
      setSavedForShapath({ ...devPayload, id });
      // Clear form ready for next intake while keeping Purchase Location
      setImei('');
      setImei2('');
      setModel('');
      setBuyPrice('');
      setMinSellingPrice('');
      setTargetSellPrice('');
      setMrp('');
      setWholesalePrice('');
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setKycDocNumber('');
      setBatteryHealthPct('');
      setCompanyWarranty('');
      setDevicePhotos([]);
      setKycPhotos([]);
      setSignature('');
      setNotes('');
      showToast('Purchase saved successfully to selected branch inventory!');
    } catch (err) {
      const msg = (err as Error)?.message || 'Failed to save purchase. Please check your connection and inputs.';
      setSaveError(msg);
      showToast(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const downloadCsvTemplate = () => {
    const sampleLoc = branches.find((b) => b.id === bulkBranchId)?.name || branches[0]?.name || 'Main Branch';
    const sampleRow = [
      '356789110001234',
      '',
      'Apple',
      'iPhone 15 Pro',
      '8 GB',
      '256 GB',
      'Natural Titanium',
      'Grade A',
      '65000',
      '72000',
      '79000',
      '134900',
      '74000',
      sampleLoc,
      '94',
      '6 Months Apple Warranty',
      'Screen;Body;Back Glass;Camera;Fingerprint / Face ID;Charging;Buttons;Network;Battery Health',
      'Yes',
      'Yes',
      'No',
      'Demo Supplier',
      '9876543210',
      'Verified intake'
    ];
    const csvContent =
      CSV_TEMPLATE_HEADERS.join(',') +
      '\n' +
      sampleRow.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',') +
      '\n';
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'MobiCart_Bulk_Purchase_Template.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast('Standard CSV template downloaded!');
  };

  const parseBulkFile = (file: File) => {
    setBulkError(null);
    setBulkFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const buffer = ev.target?.result;
        if (!buffer) {
          setBulkError('Unable to read the selected file.');
          return;
        }
        const wb = XLSX.read(buffer, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rawJson = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
          defval: '',
          raw: false
        });

        if (!rawJson.length) {
          setBulkRows([]);
          setBulkError('No data rows found in the uploaded CSV/Excel file.');
          return;
        }

        const normMap = (row: Record<string, unknown>) => {
          const out: Record<string, string> = {};
          Object.entries(row).forEach(([k, v]) => {
            const cleanKey = k.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
            out[cleanKey] = String(v ?? '').trim();
          });
          return out;
        };

        const resolveBranchId = (locText: string): string => {
          if (!locText) return bulkBranchId || defaultBranch;
          const low = locText.toLowerCase();
          const matched = branches.find(
            (b) =>
              b.id.toLowerCase() === low ||
              b.name.toLowerCase() === low ||
              b.code.toLowerCase() === low ||
              b.name.toLowerCase().includes(low)
          );
          return matched?.id || bulkBranchId || defaultBranch;
        };

        const parseBool = (val: string, fallback = false) => {
          if (!val) return fallback;
          const l = val.toLowerCase();
          return l === 'true' || l === 'yes' || l === '1' || l === 'y';
        };

        const mapped: ParsedBulkRow[] = rawJson
          .map((raw) => {
            const m = normMap(raw);
            const rawImei = (m.imei || m.imeinumber || m.imei1 || m.serial || '').replace(/\s+/g, '');
            const cleanImei = rawImei.replace(/[^\d]/g, '') || rawImei;
            const rawBat = (m.batteryhealthpercent || m.batteryhealth || m.battery || '').replace('%', '').trim();
            const parsedBat = rawBat === '' ? null : Math.max(0, Math.min(100, Number(rawBat) || 0));
            const checksStr = m.conditionchecks || m.conditionchecklist || '';
            const checksObj: Record<string, boolean> = {};
            if (checksStr) {
              const lowerChecks = checksStr.toLowerCase();
              CONDITION_CHECK_ITEMS.forEach((c) => {
                checksObj[c] = lowerChecks.includes(c.toLowerCase());
              });
            } else {
              CONDITION_CHECK_ITEMS.forEach((c) => {
                checksObj[c] = true;
              });
            }
            const gradeRaw = (m.grade || m.condition || 'Grade A').trim();
            const normalizedGrade =
              gradeRaw.length === 1 && ['a', 'b', 'c', 'd'].includes(gradeRaw.toLowerCase())
                ? `Grade ${gradeRaw.toUpperCase()}`
                : gradeRaw;

            return {
              imei: cleanImei,
              imei2: (m.imei2 || '').replace(/[^\d]/g, ''),
              brand: m.brand || 'Apple',
              model: m.model || m.modelname || m.devicename || 'Mobile',
              ram: m.ram || '8 GB',
              storage: m.storage || '128 GB',
              color: m.color || 'Black',
              grade: normalizedGrade,
              buyPrice: Number(m.buyprice || m.purchaseprice || m.cost || 0) || 0,
              minSellingPrice: Number(m.minsellingprice || m.minprice || 0) || 0,
              sellingPrice: Number(m.sellingprice || m.sellprice || m.targetsellprice || 0) || 0,
              mrp: Number(m.mrp || 0) || 0,
              wholesalePrice: Number(m.wholesaleprice || 0) || 0,
              branchId: resolveBranchId(m.purchaselocation || m.location || m.branch || ''),
              batteryHealthPercent: parsedBat,
              companyWarranty: m.companywarranty || m.warranty || '',
              conditionChecklist: checksObj,
              hasBox: parseBool(m.hasbox || m.box, false),
              hasCharger: parseBool(m.hascharger || m.charger, false),
              hasBill: parseBool(m.hasbill || m.bill, true),
              sellerName: m.sellername || m.dealername || m.supplier || 'Bulk CSV Import',
              sellerPhone: m.sellerphone || m.contact || '',
              notes: m.notes || 'Bulk CSV import'
            };
          })
          .filter((r) => Boolean(r.imei || r.model));

        if (!mapped.length) {
          setBulkError('Could not extract valid IMEI/Model rows. Download the standard CSV template to check column names.');
          setBulkRows([]);
          return;
        }
        setBulkRows(mapped);
        showToast(`Parsed ${mapped.length} row(s) from ${file.name}`);
      } catch (err) {
        setBulkError((err as Error).message || 'Failed to parse CSV/Excel file.');
        setBulkRows([]);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleSaveBulkImport = async () => {
    if (!bulkRows.length) return;
    setBulkError(null);
    setIsBulkSaving(true);
    try {
      const now = Date.now();
      const mappedDevices: Omit<PhoneDevice, 'id'>[] = bulkRows.map((r) => ({
        branchId: r.branchId || bulkBranchId || defaultBranch,
        imei: r.imei,
        imei2: r.imei2,
        brand: r.brand,
        model: r.model,
        ram: r.ram,
        storage: r.storage,
        color: r.color,
        grade: r.grade,
        status: DeviceStatus.IN_STOCK,
        readyToSell: true,
        sourceType: 'Dealer',
        customerName: r.sellerName,
        customerPhone: r.sellerPhone,
        customerAddress: '',
        kycDocType: 'GST Bill',
        kycDocNumber: '',
        kycComplete: true,
        kycSubmittedAt: now,
        kycImageUrls: [],
        devicePhotoUrls: [],
        sellerSignatureUrl: '',
        shapathGenerated: false,
        hasBox: r.hasBox,
        hasCharger: r.hasCharger,
        hasBill: r.hasBill,
        buyPrice: r.buyPrice,
        repairCost: 0,
        mrp: r.mrp,
        wholesalePrice: r.wholesalePrice,
        minSellingPrice: r.minSellingPrice,
        targetSellPrice: r.sellingPrice || Math.round(r.buyPrice * 1.22),
        soldPrice: 0,
        discount: 0,
        warrantyDays: shopConfig.defaultWarrantyDays,
        companyWarranty: r.companyWarranty,
        batteryHealthPercent: r.batteryHealthPercent,
        conditionChecklist: r.conditionChecklist,
        paymentMode: PaymentMode.BANK,
        paymentStatus: PaymentStatus.PAID,
        paidAmount: r.buyPrice,
        cashPaid: 0,
        upiPaid: 0,
        soldToCustomerName: '',
        soldToCustomerPhone: '',
        soldAt: 0,
        purchasedAt: now,
        diagnosticPassed: true,
        notes: r.notes
      }));

      const res = await bulkImportDevices(mappedDevices, bulkLot || undefined);
      if (res.imported === 0) {
        setBulkError(`No new devices saved (${res.skippedDuplicates} duplicate or missing IMEI row(s) skipped).`);
        showToast(`0 imported (${res.skippedDuplicates} duplicates/blank skipped)`);
      } else {
        showToast(
          `Saved ${res.imported} imported mobile(s) under ${res.lotId}` +
            (res.skippedDuplicates > 0 ? ` (${res.skippedDuplicates} duplicates skipped)` : '')
        );
        setBulkRows([]);
        setBulkFileName('');
        setBulkLot('');
      }
    } catch (err) {
      const msg = (err as Error).message || 'Failed to save imported CSV purchases.';
      setBulkError(msg);
      showToast(msg);
    } finally {
      setIsBulkSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {scannerTarget && <BarcodeScannerModal onDetected={handleBarcodeDetected} onClose={closeScanner} />}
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
              <CheckCircle2 className="h-5 w-5" /> Saved to Inventory! Print / Share Shapath Patra
            </p>
            <div className="flex items-center gap-2">
              <select
                value={shapathLang}
                onChange={(e) => setShapathLang(e.target.value as typeof shapathLang)}
                className="rounded-lg border px-2 py-1 text-xs"
              >
                <option value="Bilingual">Bilingual (Hindi + English)</option>
                <option value="English">English</option>
                <option value="Hindi">Hindi</option>
              </select>
              <button
                onClick={() => exportShapathPatraPdf(savedForShapath, shopConfig, shapathLang)}
                className="rounded-xl bg-[#134E35] px-3 py-1.5 text-xs font-bold text-white"
              >
                Download Shapath PDF
              </button>
              <button
                onClick={() =>
                  shareWhatsAppText(
                    `Shapath Patra Confirmed: ${savedForShapath.brand} ${savedForShapath.model} | IMEI ${savedForShapath.imei} | Seller: ${savedForShapath.customerName}`
                  )
                }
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
          <button
            onClick={() => setTab('single')}
            className={`rounded-lg px-3 py-1.5 ${tab === 'single' ? 'bg-[#134E35] text-white' : 'text-slate-600'}`}
          >
            1-Min Buyback
          </button>
          <button
            onClick={() => setTab('bulk')}
            className={`rounded-lg px-3 py-1.5 ${tab === 'bulk' ? 'bg-[#134E35] text-white' : 'text-slate-600'}`}
          >
            Bulk CSV/Excel
          </button>
        </div>
      </div>

      {tab === 'bulk' ? (
        <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <FileSpreadsheet className="h-4 w-4 text-[#134E35]" /> Bulk Mobile Purchase — CSV / Excel Import
              </h2>
              <p className="text-xs text-slate-500">
                Download the standard CSV template, fill mobile details, upload, and save directly into inventory.
              </p>
            </div>
            <button
              type="button"
              onClick={downloadCsvTemplate}
              className="flex items-center gap-1.5 rounded-xl border border-[#134E35] bg-emerald-50 px-3.5 py-2 text-xs font-extrabold text-[#134E35] hover:bg-emerald-100"
            >
              <Download className="h-4 w-4" /> Download Standard CSV Template
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Default Purchase Location *</label>
              <select
                value={bulkBranchId}
                onChange={(e) => setBulkBranchId(e.target.value)}
                className="w-full rounded-xl border px-3 py-2 text-xs font-semibold"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Lot ID (Optional)</label>
              <input
                value={bulkLot}
                onChange={(e) => setBulkLot(e.target.value)}
                placeholder="Auto-generated if blank"
                className="w-full rounded-xl border px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">Upload Filled CSV / Excel *</label>
              <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-emerald-400 bg-emerald-50/40 px-3 py-2 text-xs font-bold text-[#134E35] hover:bg-emerald-50">
                <Upload className="h-4 w-4" />
                <span className="truncate">{bulkFileName || 'Choose .csv / .xlsx file'}</span>
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls,text/csv"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) parseBulkFile(f);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {bulkError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
              {bulkError}
            </div>
          )}

          {bulkRows.length > 0 && (
            <div className="space-y-3 border-t pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-emerald-800">
                  Parsed {bulkRows.length} row(s) — Ready to save into inventory
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setBulkRows([]);
                      setBulkFileName('');
                    }}
                    className="rounded-xl border px-3 py-2 text-xs font-bold text-slate-700"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={isBulkSaving}
                    onClick={handleSaveBulkImport}
                    className="flex items-center gap-1.5 rounded-xl bg-[#134E35] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0e3c29] disabled:opacity-60"
                  >
                    {isBulkSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {isBulkSaving ? 'Saving Imported Mobiles...' : `Save Imported Purchases (${bulkRows.length})`}
                  </button>
                </div>
              </div>

              <div className="max-h-72 overflow-x-auto overflow-y-auto rounded-xl border">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 text-[11px] text-white">
                    <tr>
                      <th className="px-3 py-2">IMEI</th>
                      <th className="px-3 py-2">Brand &amp; Model</th>
                      <th className="px-3 py-2">Specs</th>
                      <th className="px-3 py-2">Grade</th>
                      <th className="px-3 py-2">Battery / Warranty</th>
                      <th className="px-3 py-2 text-right">Buy Price</th>
                      <th className="px-3 py-2 text-right">Sell Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bulkRows.map((r, i) => (
                      <tr key={`${r.imei}-${i}`} className="odd:bg-white even:bg-slate-50/70">
                        <td className="px-3 py-2 font-mono text-[11px]">{r.imei || <span className="text-rose-600">Missing</span>}</td>
                        <td className="px-3 py-2 font-bold">{r.brand} {r.model}</td>
                        <td className="px-3 py-2">{r.ram}/{r.storage}</td>
                        <td className="px-3 py-2">{r.grade}</td>
                        <td className="px-3 py-2">
                          {r.batteryHealthPercent !== null ? `${r.batteryHealthPercent}%` : '—'} • {r.companyWarranty || 'No warranty'}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatCurrency(r.buyPrice)}</td>
                        <td className="px-3 py-2 text-right font-bold text-[#134E35] tabular-nums">
                          {formatCurrency(r.sellingPrice || Math.round(r.buyPrice * 1.22))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* 1. IMEI, Purchase Location & Specs */}
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="text-sm font-extrabold text-slate-900">1. IMEI Scan, Purchase Location &amp; Specifications</h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex items-stretch overflow-hidden rounded-xl border bg-white focus-within:border-[#134E35] focus-within:ring-1 focus-within:ring-[#134E35]">
                <input
                  value={imei}
                  onChange={(e) => handleImeiChange(e.target.value)}
                  placeholder="15-Digit IMEI 1 *"
                  inputMode="numeric"
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setScannerTarget('imei1')}
                  title="Scan IMEI 1"
                  aria-label="Scan IMEI 1"
                  className="flex shrink-0 items-center gap-1 border-l border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs font-bold text-[#134E35] transition-colors hover:bg-emerald-100"
                >
                  <QrCode className="h-4 w-4" /> Scan
                </button>
              </div>

              <div className="flex items-stretch overflow-hidden rounded-xl border bg-white focus-within:border-[#134E35] focus-within:ring-1 focus-within:ring-[#134E35]">
                <input
                  value={imei2}
                  onChange={(e) => setImei2(e.target.value.replace(/\D/g, '').slice(0, 15))}
                  placeholder="IMEI 2 (Opt)"
                  inputMode="numeric"
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setScannerTarget('imei2')}
                  title="Scan IMEI 2"
                  aria-label="Scan IMEI 2"
                  className="flex shrink-0 items-center gap-1 border-l border-emerald-200 bg-emerald-50 px-2.5 py-2 text-xs font-bold text-[#134E35] transition-colors hover:bg-emerald-100"
                >
                  <QrCode className="h-4 w-4" /> Scan
                </button>
              </div>

              <div className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/60 px-2.5 py-2">
                <MapPin className="h-4 w-4 shrink-0 text-[#134E35]" />
                <select
                  aria-label="Purchase Location"
                  value={purchaseLocationId}
                  onChange={(e) => setPurchaseLocationId(e.target.value)}
                  className="w-full bg-transparent text-xs font-bold text-[#134E35] focus:outline-none"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      Purchase Location: {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {duplicate && (
              <p className="text-xs font-bold text-rose-600">
                Duplicate Stock Alert: {duplicate.brand} {duplicate.model} is already {duplicate.status}
              </p>
            )}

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

            {/* Mobile Condition Checklist, Battery Health % & Company Warranty */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-slate-900">Mobile Condition Checklist</p>
                <div className="flex flex-wrap items-center gap-3">
                  {GRADE_CHECKBOXES.map((gr) => (
                    <label key={gr} className="flex cursor-pointer items-center gap-1.5 text-xs font-bold text-slate-800">
                      <input
                        type="checkbox"
                        checked={grade === gr}
                        onChange={() => setGrade(gr)}
                        className="h-4 w-4 accent-[#134E35]"
                      />
                      {gr}
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 text-xs font-semibold">
                {CONDITION_CHECK_ITEMS.map((item) => (
                  <label
                    key={item}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 ${
                      conditionChecklist[item] ? 'border-emerald-200 bg-white text-slate-900' : 'border-slate-200 bg-slate-100 text-slate-500'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(conditionChecklist[item])}
                      onChange={(e) =>
                        setConditionChecklist((prev) => ({ ...prev, [item]: e.target.checked }))
                      }
                      className="h-4 w-4 accent-[#134E35]"
                    />
                    <span>{item}</span>
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Battery Health % <span className="font-normal text-slate-400">(Leave blank if not displayed on phone)</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={batteryHealthPct}
                    onChange={(e) => setBatteryHealthPct(e.target.value)}
                    placeholder="e.g. 100 or leave blank"
                    className="w-full rounded-xl border bg-white px-3 py-2 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Company Warranty Remaining
                  </label>
                  <input
                    list="company-warranty-presets"
                    value={companyWarranty}
                    onChange={(e) => setCompanyWarranty(e.target.value)}
                    placeholder="e.g. 6 Months Remaining, Valid till Dec 2026, or None"
                    className="w-full rounded-xl border bg-white px-3 py-2 text-xs font-semibold"
                  />
                  <datalist id="company-warranty-presets">
                    <option value="No Company Warranty" />
                    <option value="1-3 Months Remaining" />
                    <option value="3-6 Months Remaining" />
                    <option value="6-9 Months Remaining" />
                    <option value="9-12 Months Remaining" />
                  </datalist>
                </div>
              </div>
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

            {saveError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
                {saveError}
              </div>
            )}

            <button
              type="button"
              disabled={isSaving}
              onClick={submitSingle}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#134E35] py-3 text-sm font-bold text-white hover:bg-[#0e3c29] disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSaving ? 'Saving Purchase...' : 'Save Purchase & Generate Shapath Patra'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
