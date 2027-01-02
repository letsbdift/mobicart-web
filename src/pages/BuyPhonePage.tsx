import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Camera,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  MapPin,
  Paperclip,
  QrCode,
  ShieldAlert,
  Upload,
  X
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { BRANDS, RAM_OPTIONS, STORAGE_OPTIONS, isValidLuhnImei } from '../data/tacCatalog';
import { BarcodeScannerModal, CameraCaptureModal, DigitalSignatureCanvas } from '../components/BarcodeWidgets';
import { LightboxState, PhotoLightboxModal } from '../components/PhotoGalleryLightbox';
import { DeviceGrade, DeviceStatus, PaymentMode, PaymentStatus, PhoneDevice } from '../types/models';
import { buildShapathPatraPdfBlob, exportShapathPatraPdf, printShapathPatra, shareWhatsAppText } from '../services/exporters';
import { formatCurrency } from '../services/gstAndMath';
import {
  STANDARD_STOCK_HEADERS,
  STANDARD_STOCK_SAMPLE_ROW,
  parseStockStatusInput
} from '../data/standardStockSchema';
import { DeviceVariant, ImeiLookupResult, verifyAndLookupImei } from '../services/imeiLookupService';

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

type DevicePhotoSlot = 'front' | 'back' | 'cover_photo' | 'phone_bill';
type KycPhotoSlot = 'id_front' | 'id_back' | 'customer_photo';
type PhotoSlotKey = DevicePhotoSlot | KycPhotoSlot;

const DEVICE_PHOTO_SLOTS: { key: DevicePhotoSlot; label: string; hint: string }[] = [
  { key: 'front', label: 'Front', hint: 'Display & front view' },
  { key: 'back', label: 'Back', hint: 'Rear panel & cameras' },
  { key: 'cover_photo', label: 'Cover photo', hint: 'Box / back cover photo' },
  { key: 'phone_bill', label: 'Phone Bill', hint: 'Purchase invoice / bill' }
];

const KYC_PHOTO_SLOTS: { key: KycPhotoSlot; label: string; hint: string }[] = [
  { key: 'id_front', label: 'Photo of ID — Front', hint: 'Front side of ID proof' },
  { key: 'id_back', label: 'Photo of ID — Back', hint: 'Back side of ID proof' },
  { key: 'customer_photo', label: 'Photo of Customer', hint: 'Seller photo' }
];

const ALL_PHOTO_SLOTS = [...DEVICE_PHOTO_SLOTS, ...KYC_PHOTO_SLOTS];

const EMPTY_SLOT_PHOTOS: Record<PhotoSlotKey, string[]> = {
  front: [],
  back: [],
  cover_photo: [],
  phone_bill: [],
  id_front: [],
  id_back: [],
  customer_photo: []
};

interface ParsedBulkRow {
  imei: string;
  imei2: string;
  brand: string;
  model: string;
  ram: string;
  storage: string;
  color: string;
  grade: string;
  status: string;
  statusLabel: string;
  readyToSell: boolean;
  buyPrice: number;
  minSellingPrice: number;
  sellingPrice: number;
  mrp: number;
  wholesalePrice: number;
  branchId: string;
  defaultLocationRaw: string;
  locationError: string;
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
    submitCustomerPurchase,
    bulkImportDevices,
    uploadCompressedImage,
    uploadFileToStorage,
    attachFilesToRecords,
    showToast
  } = useMobiCart();

  const activeBranches = useMemo(() => {
    const enabled = branches.filter((b) => b.isActive !== false);
    return enabled.length ? enabled : branches;
  }, [branches]);

  const defaultBranch = useMemo(() => {
    if (selectedBranchId && selectedBranchId !== 'ALL' && activeBranches.some((b) => b.id === selectedBranchId)) {
      return selectedBranchId;
    }
    if (currentUser?.branchId && currentUser.branchId !== 'ALL' && activeBranches.some((b) => b.id === currentUser.branchId)) {
      return currentUser.branchId;
    }
    return activeBranches[0]?.id || '';
  }, [selectedBranchId, currentUser, activeBranches]);

  const [tab, setTab] = useState<'single' | 'bulk'>('single');
  const [purchaseLocationId, setPurchaseLocationId] = useState<string>(defaultBranch);
  const [imei, setImei] = useState('');
  const [imei2, setImei2] = useState('');
  const [brand, setBrand] = useState(BRANDS[0]);
  const [model, setModel] = useState('');
  const [ram, setRam] = useState('8 GB');
  const [storage, setStorage] = useState('');
  const [color, setColor] = useState('');
  const [grade, setGrade] = useState<string>(DeviceGrade.A);
  const [stockStatus, setStockStatus] = useState<'ready' | 'repair'>('ready');

  // IMEI verification & lookup state
  const [imeiLookup, setImeiLookup] = useState<ImeiLookupResult>({
    state: 'idle',
    imei: '',
    tac: '',
    luhnValid: false,
    missingFields: [],
    variants: [],
    message: ''
  });
  const [selectedVariantKey, setSelectedVariantKey] = useState<string>('');
  const [autoFilledFields, setAutoFilledFields] = useState<{
    brand?: boolean;
    model?: boolean;
    ram?: boolean;
    storage?: boolean;
    color?: boolean;
  }>({});
  const userEditedFieldsRef = React.useRef<{
    brand?: boolean;
    model?: boolean;
    ram?: boolean;
    storage?: boolean;
    color?: boolean;
  }>({});
  const autoFilledPricesRef = React.useRef<{ buyPrice?: boolean; targetSellPrice?: boolean }>({});
  const lastLookedUpImeiRef = React.useRef<string>('');
  const lastCompletedImeiRef = React.useRef<string>('');
  const tacSpecsRef = React.useRef(tacSpecs);
  tacSpecsRef.current = tacSpecs;

  // Condition Checklist, Battery Health %, and Company Warranty
  const [conditionChecklist, setConditionChecklist] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(CONDITION_CHECK_ITEMS.map((item) => [item, true]))
  );
  const [batteryHealthPct, setBatteryHealthPct] = useState<string>('');
  const [companyWarranty, setCompanyWarranty] = useState<string>('');

  // Seller KYC & Pricing
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [kycDocType, setKycDocType] = useState('Aadhaar');
  const [kycDocNumber, setKycDocNumber] = useState('');

  const [buyPrice, setBuyPrice] = useState('');
  const [targetSellPrice, setTargetSellPrice] = useState('');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [paymentMode, setPaymentMode] = useState<string>(PaymentMode.UPI);
  const [paymentStatus, setPaymentStatus] = useState<string>(PaymentStatus.PAID);
  const [paidNow, setPaidNow] = useState('');
  const [cashSplit, setCashSplit] = useState('');
  const [upiSplit, setUpiSplit] = useState('');
  const [partialOutflowMode, setPartialOutflowMode] = useState<'Cash' | 'UPI'>('Cash');
  const [purchaseDate, setPurchaseDate] = useState(new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');

  // Slotted Photos (device + KYC)
  const [slotPhotos, setSlotPhotos] = useState<Record<PhotoSlotKey, string[]>>(EMPTY_SLOT_PHOTOS);
  const [activePhotoSlot, setActivePhotoSlot] = useState<PhotoSlotKey | null>(null);
  const [purchaseDocumentUrls, setPurchaseDocumentUrls] = useState<string[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [signature, setSignature] = useState('');
  const [remindAccessory, setRemindAccessory] = useState(false);
  const [accessoryDue, setAccessoryDue] = useState('');

  const [scannerTarget, setScannerTarget] = useState<'imei1' | 'imei2' | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [savedForShapath, setSavedForShapath] = useState<PhoneDevice | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Bulk import state
  const [bulkRows, setBulkRows] = useState<ParsedBulkRow[]>([]);
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkFileObj, setBulkFileObj] = useState<File | null>(null);
  const [bulkLot, setBulkLot] = useState('');
  const [bulkBranchId, setBulkBranchId] = useState<string>(defaultBranch);
  const [isBulkSaving, setIsBulkSaving] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  // Keep Purchase Location synced with Super Admin's real Firestore branches once loaded
  useEffect(() => {
    if (!activeBranches.length) return;
    if (!activeBranches.some((b) => b.id === purchaseLocationId)) {
      setPurchaseLocationId(defaultBranch || activeBranches[0].id);
    }
    if (!activeBranches.some((b) => b.id === bulkBranchId)) {
      setBulkBranchId(defaultBranch || activeBranches[0].id);
    }
  }, [activeBranches, purchaseLocationId, bulkBranchId, defaultBranch]);

  const checkPool = rawDevicesForAdmin.length ? rawDevicesForAdmin : devices;

  const duplicate = useMemo(() => {
    const clean = imei.trim();
    if (clean.length < 8) return undefined;
    return checkPool.find(
      (d) => (d.imei === clean || d.imei2 === clean) && d.status !== DeviceStatus.SOLD
    );
  }, [checkPool, imei]);

  const previouslySold = useMemo(() => {
    const clean = imei.trim();
    if (clean.length < 15 || duplicate) return undefined;
    return checkPool.find(
      (d) => (d.imei === clean || d.imei2 === clean) && d.status === DeviceStatus.SOLD
    );
  }, [checkPool, imei, duplicate]);

  const imei2Duplicate = useMemo(() => {
    const clean = imei2.trim();
    if (clean.length < 15) return undefined;
    return checkPool.find(
      (d) => (d.imei === clean || d.imei2 === clean) && d.status !== DeviceStatus.SOLD
    );
  }, [checkPool, imei2]);

  const imei2Status = useMemo<'idle' | 'incomplete' | 'valid' | 'invalid'>(() => {
    const clean = imei2.replace(/\D/g, '');
    if (!clean) return 'idle';
    if (clean.length < 15) return 'incomplete';
    return isValidLuhnImei(clean) ? 'valid' : 'invalid';
  }, [imei2]);

  // Automatic universal IMEI verification & device lookup when 15 digits entered/scanned
  useEffect(() => {
    const clean = imei.replace(/\D/g, '').slice(0, 15);
    if (!clean) {
      setImeiLookup({ state: 'idle', imei: '', tac: '', luhnValid: false, missingFields: [], variants: [], message: '' });
      setSelectedVariantKey('');
      setAutoFilledFields({});
      if (lastLookedUpImeiRef.current) {
        setBrand(BRANDS[0]);
        setModel('');
        setRam('8 GB');
        setStorage('');
        setColor('');
        if (autoFilledPricesRef.current.buyPrice) setBuyPrice('');
        if (autoFilledPricesRef.current.targetSellPrice) setTargetSellPrice('');
        autoFilledPricesRef.current = {};
        userEditedFieldsRef.current = {};
        lastLookedUpImeiRef.current = '';
        lastCompletedImeiRef.current = '';
      }
      return;
    }
    if (clean.length < 15) {
      setImeiLookup({
        state: 'incomplete',
        imei: clean,
        tac: clean.slice(0, 8),
        luhnValid: false,
        missingFields: [],
        variants: [],
        message: `Checking IMEI... (${clean.length}/15 digits)`
      });
      setSelectedVariantKey('');
      setAutoFilledFields({});
      if (lastLookedUpImeiRef.current && !lastLookedUpImeiRef.current.startsWith(clean)) {
        // User started entering a different IMEI — clear previously auto-populated fields
        setBrand(BRANDS[0]);
        setModel('');
        setRam('8 GB');
        setStorage('');
        setColor('');
        if (autoFilledPricesRef.current.buyPrice) setBuyPrice('');
        if (autoFilledPricesRef.current.targetSellPrice) setTargetSellPrice('');
        autoFilledPricesRef.current = {};
        userEditedFieldsRef.current = {};
        lastLookedUpImeiRef.current = '';
        lastCompletedImeiRef.current = '';
      }
      return;
    }
    if (!isValidLuhnImei(clean)) {
      setImeiLookup({
        state: 'invalid',
        imei: clean,
        tac: clean.slice(0, 8),
        luhnValid: false,
        missingFields: [],
        variants: [],
        message: 'INVALID IMEI — Luhn checksum failed. Please check or re-scan the 15-digit IMEI.'
      });
      setSelectedVariantKey('');
      setAutoFilledFields({});
      lastCompletedImeiRef.current = '';
      return;
    }

    // Prevent duplicate API requests for the exact same already-completed 15-digit IMEI
    if (lastCompletedImeiRef.current === clean) {
      return;
    }

    // Clear previously populated specs whenever a DIFFERENT 15-digit IMEI is entered/scanned
    const isNewImei = Boolean(lastLookedUpImeiRef.current && lastLookedUpImeiRef.current !== clean);
    if (isNewImei) {
      setBrand(BRANDS[0]);
      setModel('');
      setRam('8 GB');
      setStorage('');
      setColor('');
      if (autoFilledPricesRef.current.buyPrice) setBuyPrice('');
      if (autoFilledPricesRef.current.targetSellPrice) setTargetSellPrice('');
      autoFilledPricesRef.current = {};
      setSelectedVariantKey('');
      setAutoFilledFields({});
      userEditedFieldsRef.current = {};
    }
    lastLookedUpImeiRef.current = clean;

    const controller = new AbortController();
    setImeiLookup({
      state: 'loading',
      imei: clean,
      tac: clean.slice(0, 8),
      luhnValid: true,
      missingFields: [],
      variants: [],
      message: 'Fetching device information...'
    });

    verifyAndLookupImei(clean, tacSpecsRef.current, controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        lastCompletedImeiRef.current = clean;
        setImeiLookup(res);
        if (res.state === 'verified') {
          const edited = isNewImei ? {} : userEditedFieldsRef.current;
          const nextFilled = {
            brand: Boolean(res.brand && !edited.brand),
            model: Boolean(res.model && !edited.model),
            ram: Boolean(res.ram && !edited.ram),
            storage: Boolean(res.storage && !edited.storage),
            color: Boolean(res.color && !edited.color)
          };
          setAutoFilledFields(nextFilled);
          if (nextFilled.brand && res.brand) setBrand(res.brand);
          if (nextFilled.model && res.model) setModel(res.model);
          if (nextFilled.ram && res.ram) setRam(res.ram);
          if (nextFilled.storage && res.storage) setStorage(res.storage);
          if (nextFilled.color && res.color) setColor(res.color);
          if (res.baseBuybackPrice) {
            setBuyPrice((prev) => {
              if (prev) return prev;
              autoFilledPricesRef.current.buyPrice = true;
              return String(res.baseBuybackPrice);
            });
          }
          if (res.typicalRetailPrice) {
            setTargetSellPrice((prev) => {
              if (prev) return prev;
              autoFilledPricesRef.current.targetSellPrice = true;
              return String(res.typicalRetailPrice);
            });
          }
          if (res.variants.length === 1 && !edited.ram && !edited.storage && !edited.color) {
            const v0 = res.variants[0];
            setSelectedVariantKey(`${v0.ram}|${v0.storage}|${v0.color || ''}`);
          } else {
            // Do NOT auto-select the first available variant when multiple exist
            setSelectedVariantKey('');
          }
        } else {
          setAutoFilledFields({});
          setSelectedVariantKey('');
        }
      })
      .catch((err) => {
        if ((err as Error)?.name === 'AbortError' || controller.signal.aborted) return;
        lastCompletedImeiRef.current = clean;
        setAutoFilledFields({});
        setImeiLookup({
          state: 'error',
          imei: clean,
          tac: clean.slice(0, 8),
          luhnValid: true,
          missingFields: ['Brand', 'Model Name', 'RAM', 'Storage', 'Colour'],
          variants: [],
          message: 'API connection failed. Manual entry required.'
        });
      });

    return () => controller.abort();
  }, [imei]);

  const handleImeiChange = useCallback((raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(0, 15);
    setImei(clean);
  }, []);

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

  const applyVariant = (variant: DeviceVariant) => {
    if (variant.ram) setRam(variant.ram);
    if (variant.storage) setStorage(variant.storage);
    if (variant.color) setColor(variant.color);
    setSelectedVariantKey(`${variant.ram}|${variant.storage}|${variant.color || ''}`);
  };

  const isKycSlot = (slot: PhotoSlotKey): slot is KycPhotoSlot =>
    slot === 'id_front' || slot === 'id_back' || slot === 'customer_photo';

  const handleSlotUploadBlob = async (blob: Blob, slot: PhotoSlotKey) => {
    try {
      const folder = isKycSlot(slot) ? 'kyc' : 'devices';
      const url = await uploadCompressedImage(blob, folder, `${imei || 'phone'}-${slot}`);
      setSlotPhotos((prev) => ({ ...prev, [slot]: [...prev[slot], url] }));
      const label = ALL_PHOTO_SLOTS.find((s) => s.key === slot)?.label || 'Photo';
      showToast(`${label} saved`);
    } catch (err) {
      showToast((err as Error).message || 'Failed to upload photo');
    }
  };

  const handleSlotUploadFiles = async (files: FileList, slot: PhotoSlotKey) => {
    const folder = isKycSlot(slot) ? 'kyc' : 'devices';
    let count = 0;
    const urls: string[] = [];
    for (const file of Array.from(files)) {
      try {
        const url = await uploadCompressedImage(file, folder, `${imei || 'phone'}-${slot}`);
        urls.push(url);
        count++;
      } catch (err) {
        showToast((err as Error).message || 'Failed to process selected image');
      }
    }
    if (urls.length > 0) {
      setSlotPhotos((prev) => ({ ...prev, [slot]: [...prev[slot], ...urls] }));
      const label = ALL_PHOTO_SLOTS.find((s) => s.key === slot)?.label || 'Photo';
      showToast(`Added ${count} photo(s) to ${label}`);
    }
  };

  const removeSlotPhoto = (slot: PhotoSlotKey, url: string) => {
    setSlotPhotos((prev) => ({ ...prev, [slot]: prev[slot].filter((x) => x !== url) }));
  };

  const submitSingle = async () => {
    setSaveError(null);
    const bp = Number(buyPrice);
    if (imei.trim().length !== 15) {
      const msg = 'Enter a complete 15-digit IMEI 1.';
      setSaveError(msg);
      showToast(msg);
      return;
    }
    if (!isValidLuhnImei(imei.trim())) {
      const msg = 'IMEI 1 is INVALID (Luhn checksum failed). Please verify before saving.';
      setSaveError(msg);
      showToast(msg);
      return;
    }
    if (imei2.trim().length > 0 && (imei2.trim().length !== 15 || !isValidLuhnImei(imei2.trim()))) {
      const msg = 'IMEI 2 must be a valid 15-digit IMEI (or left blank).';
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
      const msg = 'Enter a valid Buying Price greater than 0.';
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
    if (imei2Duplicate) {
      const msg = `Duplicate stock: IMEI 2 (${imei2}) is already ${imei2Duplicate.status}.`;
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
    const readyNow = stockStatus === 'ready';

    const devicePhotos = [
      ...slotPhotos.front,
      ...slotPhotos.back,
      ...slotPhotos.cover_photo,
      ...slotPhotos.phone_bill
    ];
    const kycPhotos = [...slotPhotos.id_front, ...slotPhotos.id_back, ...slotPhotos.customer_photo];

    setIsSaving(true);
    try {
      let persistedSignatureUrl = signature;
      if (signature && signature.startsWith('data:image')) {
        try {
          const sigBlob = await (await fetch(signature)).blob();
          persistedSignatureUrl = await uploadFileToStorage(
            sigBlob,
            'signatures',
            `sig_${imei.trim()}.png`,
            'image/png'
          );
        } catch (err) {
          console.warn('[Storage] Signature upload failed, using inline fallback:', err);
        }
      }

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
        kycComplete: slotPhotos.id_front.length > 0 || slotPhotos.id_back.length > 0 || Boolean(kycDocNumber.trim()),
        kycSubmittedAt: purchasedMs,
        kycImageUrls: kycPhotos,
        devicePhotoUrls: devicePhotos,
        purchaseDocumentUrls,
        sellerSignatureUrl: persistedSignatureUrl,
        shapathGenerated: true,
        hasBox: false,
        hasCharger: false,
        hasBill: slotPhotos.phone_bill.length > 0 || purchaseDocumentUrls.length > 0,
        gstTreatment: 'margin_scheme',
        buyPrice: bp,
        repairCost: 0,
        mrp: 0,
        wholesalePrice: Number(wholesalePrice) || 0,
        minSellingPrice: 0,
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
        inventoryTags: [],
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

      const id = await submitCustomerPurchase(devPayload, rems);
      let savedDeviceRecord: PhoneDevice = { ...devPayload, id };

      // Auto-generate Shapath Patra PDF and persist to Firebase Storage
      try {
        const branchMeta = activeBranches.find((b) => b.id === savedDeviceRecord.branchId);
        const shapathBlob = await buildShapathPatraPdfBlob(
          { ...savedDeviceRecord, sellerSignatureUrl: signature || persistedSignatureUrl },
          shopConfig,
          'Bilingual',
          branchMeta
            ? { name: branchMeta.name, address: branchMeta.address, phone: branchMeta.phone }
            : undefined
        );
        const shapathPdfUrl = await uploadFileToStorage(
          shapathBlob,
          'shapath_patra',
          `Shapath_Patra_${savedDeviceRecord.imei}.pdf`,
          'application/pdf'
        );
        await attachFilesToRecords({
          deviceIds: [id],
          patch: { shapathPdfUrl }
        });
        savedDeviceRecord = { ...savedDeviceRecord, shapathPdfUrl };
      } catch (pdfErr) {
        console.warn('[Storage] Shapath Patra PDF upload failed:', pdfErr);
      }

      setSavedForShapath(savedDeviceRecord);
      // Clear form ready for next intake while keeping Purchase Location
      setImei('');
      setImei2('');
      setModel('');
      setColor('');
      setBuyPrice('');
      setTargetSellPrice('');
      setWholesalePrice('');
      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setKycDocNumber('');
      setBatteryHealthPct('');
      setCompanyWarranty('');
      setSlotPhotos(EMPTY_SLOT_PHOTOS);
      setPurchaseDocumentUrls([]);
      setSignature('');
      setNotes('');
      setSelectedVariantKey('');
      showToast('Purchase saved with photos, documents & Shapath PDF in Firebase Storage!');
    } catch (err) {
      const msg = (err as Error)?.message || 'Failed to save purchase. Please check your connection and inputs.';
      setSaveError(msg);
      showToast(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const downloadCsvTemplate = () => {
    const sampleLoc =
      activeBranches.find((b) => b.id === bulkBranchId)?.name || activeBranches[0]?.name || STANDARD_STOCK_SAMPLE_ROW[2];
    const row = [...STANDARD_STOCK_SAMPLE_ROW];
    row[2] = sampleLoc;
    const csvContent =
      STANDARD_STOCK_HEADERS.join(',') +
      '\n' +
      row.map((v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',') +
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
    setBulkFileObj(file);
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

        const resolveBranch = (locText: string): { id: string; label: string; error: string } => {
          const clean = locText.trim();
          if (!clean) {
            return { id: '', label: '', error: 'Missing DefaultLocation' };
          }
          const low = clean.toLowerCase();
          const exact = activeBranches.find(
            (b) =>
              b.id.toLowerCase() === low ||
              b.name.toLowerCase() === low ||
              b.code.toLowerCase() === low
          );
          if (exact) return { id: exact.id, label: exact.name, error: '' };
          const partial = activeBranches.find((b) => b.name.toLowerCase().includes(low));
          if (partial) return { id: partial.id, label: partial.name, error: '' };
          return { id: '', label: clean, error: `Unknown branch "${clean}"` };
        };

        const parseBool = (val: string, fallback = false) => {
          if (!val) return fallback;
          const l = val.toLowerCase();
          return l === 'true' || l === 'yes' || l === '1' || l === 'y';
        };

        const mapped: ParsedBulkRow[] = rawJson
          .map((raw) => {
            const m = normMap(raw);
            const rawImei = (m.imei1 || m.imei || m.imeinumber || m.serial || '').replace(/\s+/g, '');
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
            const parsedStatus = parseStockStatusInput(m.status);
            const resolvedLoc = resolveBranch(
              m.defaultlocation || m.defaultlocatiom || m.purchaselocation || m.location || m.branch || ''
            );

            return {
              imei: cleanImei,
              imei2: (m.imei2 || '').replace(/[^\d]/g, ''),
              brand: m.brand || 'Apple',
              model: m.model || m.modelname || m.devicename || 'Mobile',
              ram: m.ram || '8 GB',
              storage: m.storage || '128 GB',
              color: m.color || m.colour || '',
              grade: normalizedGrade,
              status: parsedStatus.status,
              statusLabel: parsedStatus.label,
              readyToSell: parsedStatus.readyToSell,
              buyPrice: Number(m.buyingprice || m.buyprice || m.purchaseprice || m.cost || 0) || 0,
              minSellingPrice: Number(m.minsellingprice || m.minprice || 0) || 0,
              sellingPrice: Number(m.sellingprice || m.sellprice || m.targetsellprice || 0) || 0,
              mrp: Number(m.mrp || 0) || 0,
              wholesalePrice: Number(m.wholesaleprice || 0) || 0,
              branchId: resolvedLoc.id,
              defaultLocationRaw: resolvedLoc.label,
              locationError: resolvedLoc.error,
              batteryHealthPercent: parsedBat,
              companyWarranty: m.companywarranty || m.warranty || '',
              conditionChecklist: checksObj,
              hasBox: parseBool(m.hasbox || m.box, false),
              hasCharger: parseBool(m.hascharger || m.charger, false),
              hasBill: parseBool(m.hasbill || m.bill, false),
              sellerName: m.sellername || m.dealername || m.supplier || 'Bulk CSV Import',
              sellerPhone: m.sellerphone || m.contact || '',
              notes: m.notes || ''
            };
          })
          .filter((r) => Boolean(r.imei || r.model));

        if (!mapped.length) {
          setBulkError('Could not extract valid IMEI/Model rows. Download the standard CSV template to check column names.');
          setBulkRows([]);
          return;
        }
        setBulkRows(mapped);
        const missingLocRows = mapped
          .map((row, idx) => (row.branchId ? null : `Row ${idx + 1}`))
          .filter(Boolean);
        if (missingLocRows.length > 0) {
          const validNames = activeBranches.map((b) => b.name).join(', ') || 'configured branches';
          const msg = `DefaultLocation is missing or invalid in ${missingLocRows.join(', ')}. Select a valid branch (${validNames}) before saving.`;
          setBulkError(msg);
          showToast('Some rows are missing DefaultLocation');
        } else {
          showToast(`Parsed ${mapped.length} row(s) from ${file.name}`);
        }
      } catch (err) {
        setBulkError((err as Error).message || 'Failed to parse CSV/Excel file.');
        setBulkRows([]);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleBulkRowBranchChange = (index: number, branchId: string) => {
    const matched = activeBranches.find((b) => b.id === branchId);
    setBulkRows((prev) => {
      const next = prev.map((row, i) =>
        i === index
          ? {
              ...row,
              branchId: matched ? matched.id : '',
              defaultLocationRaw: matched ? matched.name : '',
              locationError: matched ? '' : 'Missing DefaultLocation'
            }
          : row
      );
      const stillMissing = next.filter((r) => !r.branchId).length;
      if (stillMissing === 0) setBulkError(null);
      return next;
    });
  };

  const applyDefaultBranchToMissingRows = () => {
    const targetId = bulkBranchId || defaultBranch;
    const matched = activeBranches.find((b) => b.id === targetId);
    if (!matched) {
      showToast('Select a valid Default Purchase Location first.');
      return;
    }
    setBulkRows((prev) =>
      prev.map((row) =>
        row.branchId
          ? row
          : { ...row, branchId: matched.id, defaultLocationRaw: matched.name, locationError: '' }
      )
    );
    setBulkError(null);
    showToast(`Applied "${matched.name}" to all rows missing DefaultLocation.`);
  };

  const handleSaveBulkImport = async () => {
    if (!bulkRows.length) return;
    const missingRows = bulkRows
      .map((row, idx) => (!row.branchId || row.locationError ? `Row ${idx + 1}` : null))
      .filter(Boolean);
    if (missingRows.length > 0) {
      const validNames = activeBranches.map((b) => b.name).join(', ') || 'configured branches';
      const msg = `Cannot save: DefaultLocation is required in ${missingRows.join(', ')}. Choose a valid branch (${validNames}).`;
      setBulkError(msg);
      showToast(msg);
      return;
    }
    setBulkError(null);
    setIsBulkSaving(true);
    try {
      const now = Date.now();
      const mappedDevices: Omit<PhoneDevice, 'id'>[] = bulkRows.map((r) => ({
        branchId: r.branchId,
        DefaultLocation: activeBranches.find((b) => b.id === r.branchId)?.name || r.defaultLocationRaw,
        imei: r.imei,
        imei2: r.imei2,
        brand: r.brand,
        model: r.model,
        ram: r.ram,
        storage: r.storage,
        color: r.color,
        grade: r.grade,
        status: r.status || DeviceStatus.IN_STOCK,
        readyToSell: r.readyToSell,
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

      let uploadedSourceFileUrl: string | undefined;
      if (bulkFileObj) {
        try {
          uploadedSourceFileUrl = await uploadFileToStorage(
            bulkFileObj,
            'bulk_imports',
            bulkFileObj.name || bulkFileName || 'bulk_import.csv'
          );
        } catch (uploadErr) {
          console.warn('[Storage] Bulk import file upload failed:', uploadErr);
        }
      }

      const res = await bulkImportDevices(mappedDevices, bulkLot || undefined, uploadedSourceFileUrl);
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
        setBulkFileObj(null);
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

  const renderPhotoSlotCard = (slot: { key: PhotoSlotKey; label: string; hint: string }) => {
    const photos = slotPhotos[slot.key];
    return (
      <div
        key={slot.key}
        className="flex flex-col rounded-xl border border-dashed border-[#CFCFCF] bg-[#EFEFEF]/30 p-3 transition-colors hover:border-[#171717] hover:bg-[#EFEFEF]/60"
      >
        <button
          type="button"
          onClick={() => setActivePhotoSlot(slot.key)}
          className={`flex flex-1 flex-col items-center justify-center gap-1.5 text-center ${
            photos.length === 0 ? 'photo-upload-card' : 'py-2'
          }`}
        >
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#171717] shadow-sm">
            <Camera className="h-5 w-5" />
          </div>
          <span className="text-xs font-extrabold text-slate-900">{slot.label}</span>
          <span className="text-[11px] text-slate-500">
            {photos.length > 0 ? `${photos.length} photo(s) • Tap to add` : `${slot.hint} • Tap to capture`}
          </span>
        </button>

        {photos.length > 0 && (
          <div className="mt-2 grid grid-cols-3 gap-1.5 border-t border-[#E2E2E2] pt-2">
            {photos.map((url, idx) => (
              <div key={`${slot.key}-${idx}`} className="group relative aspect-[3/4] overflow-hidden rounded-lg border border-[#E2E2E2] bg-white">
                <img
                  src={url}
                  alt={`${slot.label} ${idx + 1}`}
                  onClick={() => setLightbox({ urls: photos, index: idx, title: slot.label })}
                  className="h-full w-full cursor-pointer object-contain"
                />
                <button
                  type="button"
                  aria-label={`Remove ${slot.label} photo`}
                  onClick={() => removeSlotPhoto(slot.key, url)}
                  className="absolute right-0.5 top-0.5 rounded-full bg-black/70 p-0.5 text-white hover:bg-rose-600"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const activeSlotMeta = activePhotoSlot ? ALL_PHOTO_SLOTS.find((s) => s.key === activePhotoSlot) : null;

  return (
    <div className="page-section--form space-y-5">
      {scannerTarget && (
        <BarcodeScannerModal
          title={scannerTarget === 'imei2' ? 'Scan IMEI 2 Barcode' : 'Scan IMEI 1 Barcode'}
          onDetected={handleBarcodeDetected}
          onClose={closeScanner}
        />
      )}

      {activePhotoSlot && activeSlotMeta && (
        <CameraCaptureModal
          title={`Capture — ${activeSlotMeta.label}`}
          allowMultipleGallery
          onCapture={(blob) => handleSlotUploadBlob(blob, activePhotoSlot)}
          onSelectFiles={(files) => handleSlotUploadFiles(files, activePhotoSlot)}
          onClose={() => setActivePhotoSlot(null)}
        />
      )}

      {lightbox && <PhotoLightboxModal state={lightbox} onClose={() => setLightbox(null)} />}

      <div className="flex items-center justify-between">
        <h1 className="text-xl font-extrabold text-slate-900">Buy Mobile</h1>
        <div className="flex rounded-xl bg-white p-1 text-xs font-bold shadow-sm">
          <button
            onClick={() => setTab('single')}
            className={`rounded-lg px-3 py-1.5 ${tab === 'single' ? 'bg-[#171717] text-white' : 'text-slate-600'}`}
          >
            Quick Buy
          </button>
          <button
            onClick={() => setTab('bulk')}
            className={`rounded-lg px-3 py-1.5 ${tab === 'bulk' ? 'bg-[#171717] text-white' : 'text-slate-600'}`}
          >
            Bulk Import
          </button>
        </div>
      </div>

      {tab === 'bulk' ? (
        <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                <FileSpreadsheet className="h-4 w-4 text-[#171717]" /> Bulk Mobile Purchase — CSV / Excel Import
              </h2>
              <p className="text-xs text-slate-500">
                Download the standard CSV template, fill mobile details, upload, and save directly into inventory.
              </p>
            </div>
            <button
              type="button"
              onClick={downloadCsvTemplate}
              className="flex items-center gap-1.5 rounded-xl border border-[#171717] bg-[#EFEFEF] px-3.5 py-2 text-xs font-extrabold text-[#171717] hover:bg-[#CDE8CF]"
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
                {activeBranches.length === 0 && <option value="">No branches configured</option>}
                {activeBranches.map((b) => (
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
              <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#9E9E9E] bg-[#EFEFEF]/40 px-3 py-2 text-xs font-bold text-[#171717] hover:bg-[#EFEFEF]">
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
                <p className="text-xs font-extrabold text-[#234E29]">
                  Parsed {bulkRows.length} row(s) — Ready to save into inventory
                </p>
                <div className="flex flex-wrap gap-2">
                  {bulkRows.some((r) => !r.branchId || r.locationError) && (
                    <button
                      type="button"
                      onClick={applyDefaultBranchToMissingRows}
                      className="rounded-xl border border-amber-400 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
                    >
                      Fill Missing DefaultLocation ({activeBranches.find((b) => b.id === bulkBranchId)?.name || 'Selected'})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setBulkRows([]);
                      setBulkFileName('');
                      setBulkError(null);
                    }}
                    className="rounded-xl border px-3 py-2 text-xs font-bold text-slate-700"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={isBulkSaving || bulkRows.some((r) => !r.branchId || Boolean(r.locationError))}
                    onClick={handleSaveBulkImport}
                    className="flex items-center gap-1.5 rounded-xl bg-[#171717] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#2A2A2A] disabled:opacity-50"
                  >
                    {isBulkSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {isBulkSaving ? 'Saving Imported Mobiles...' : `Save Imported Purchases (${bulkRows.length})`}
                  </button>
                </div>
              </div>

              <div className="mc-table-shell">
                <div className="overflow-x-auto">
                  <table className="mc-table mc-table--compact whitespace-nowrap">
                    <thead>
                      <tr>
                        {STANDARD_STOCK_HEADERS.map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {bulkRows.map((r, i) => (
                        <tr key={`${r.imei}-${i}`}>
                          <td className="font-mono text-[12px] mc-num">{r.imei || <span className="mc-loss">Missing</span>}</td>
                          <td className="font-mono text-[12px] text-[#646464] mc-num">{r.imei2}</td>
                          <td>
                            {r.branchId && !r.locationError ? (
                              <span className="font-medium text-[#171717]">
                                {activeBranches.find((b) => b.id === r.branchId)?.name || r.defaultLocationRaw}
                              </span>
                            ) : (
                              <div className="flex flex-col gap-1">
                                <select
                                  aria-label={`Select DefaultLocation for row ${i + 1}`}
                                  value={r.branchId}
                                  onChange={(e) => handleBulkRowBranchChange(i, e.target.value)}
                                  className="rounded-lg border border-[#9B3131] bg-[#EBD9D9] px-2 py-1 text-[11px] font-semibold text-[#6B2121]"
                                >
                                  <option value="">Select Location *</option>
                                  {activeBranches.map((b) => (
                                    <option key={b.id} value={b.id}>
                                      {b.name}
                                    </option>
                                  ))}
                                </select>
                                <span className="text-[10px] font-semibold mc-loss">
                                  {r.locationError || 'Required'}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="font-medium">{r.brand}</td>
                          <td className="font-semibold">{r.model}</td>
                          <td className="text-[#525252]">{r.ram}</td>
                          <td className="text-[#525252]">{r.storage}</td>
                          <td className="text-[#525252]">{r.color}</td>
                          <td className="text-[#525252]">{r.grade}</td>
                          <td>
                            <span className="inline-flex rounded-full bg-[#DCE8E2] px-2.5 py-0.5 text-[11px] font-medium text-[#1A4A33]">
                              {r.statusLabel}
                            </span>
                          </td>
                          <td className="text-right mc-num">{r.buyPrice}</td>
                          <td className="text-right font-semibold text-[#171717] mc-num">
                            {r.sellingPrice || Math.round(r.buyPrice * 1.22)}
                          </td>
                          <td className="text-right mc-num">{r.wholesalePrice}</td>
                          <td className="text-right mc-num">{r.batteryHealthPercent ?? ''}</td>
                          <td className="text-[#525252]">{r.companyWarranty}</td>
                          <td className="text-[#525252]">{r.sellerName}</td>
                          <td className="font-mono text-[#525252] mc-num">{r.sellerPhone}</td>
                          <td className="text-[#646464]">{r.notes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="buy-mobile-layout">
          {/* 1. IMEI Scan, Location & Specifications */}
          <div className="space-y-4 rounded-[20px] border border-[#E2E2E2] bg-white p-5 sm:p-6">
            <h2 className="text-sm font-extrabold text-[#171717]">1. IMEI Scan, Purchase Location &amp; Specifications</h2>

            <div className="purchase-fields-grid">
              <div
                className={`flex items-stretch overflow-hidden rounded-xl border bg-white focus-within:ring-1 ${
                  imeiLookup.state === 'invalid'
                    ? 'border-rose-400 focus-within:border-rose-500 focus-within:ring-rose-500'
                    : imeiLookup.state === 'verified'
                      ? 'border-[#9E9E9E] focus-within:border-[#171717] focus-within:ring-[#171717]'
                      : 'focus-within:border-[#171717] focus-within:ring-[#171717]'
                }`}
              >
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
                  className="flex shrink-0 items-center gap-1 border-l border-[#DCDCDC] bg-[#EFEFEF] px-2.5 py-2 text-xs font-bold text-[#171717] transition-colors hover:bg-[#CDE8CF]"
                >
                  <QrCode className="h-4 w-4" /> Scan
                </button>
              </div>

              <div
                className={`flex items-stretch overflow-hidden rounded-xl border bg-white focus-within:ring-1 ${
                  imei2Status === 'invalid'
                    ? 'border-rose-400 focus-within:border-rose-500 focus-within:ring-rose-500'
                    : imei2Status === 'valid'
                      ? 'border-[#9E9E9E] focus-within:border-[#171717] focus-within:ring-[#171717]'
                      : 'focus-within:border-[#171717] focus-within:ring-[#171717]'
                }`}
              >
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
                  className="flex shrink-0 items-center gap-1 border-l border-[#DCDCDC] bg-[#EFEFEF] px-2.5 py-2 text-xs font-bold text-[#171717] transition-colors hover:bg-[#CDE8CF]"
                >
                  <QrCode className="h-4 w-4" /> Scan
                </button>
              </div>

              <div className="flex items-center gap-1.5 rounded-xl border border-[#DCDCDC] bg-[#EFEFEF]/60 px-2.5 py-2">
                <MapPin className="h-4 w-4 shrink-0 text-[#171717]" />
                <select
                  aria-label="Purchase Location"
                  value={purchaseLocationId}
                  onChange={(e) => setPurchaseLocationId(e.target.value)}
                  className="w-full bg-transparent text-xs font-bold text-[#171717] focus:outline-none"
                >
                  {activeBranches.length === 0 && <option value="">No branches created yet</option>}
                  {activeBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* IMEI Verification Status Indicators & Variant Selector */}
            {(imeiLookup.state === 'incomplete' ||
              imeiLookup.state === 'invalid' ||
              imeiLookup.state === 'loading' ||
              imeiLookup.state === 'verified' ||
              imeiLookup.state === 'not_found' ||
              imeiLookup.state === 'error' ||
              imeiLookup.variants.length > 1 ||
              imei2Status === 'invalid' ||
              imei2Status === 'valid' ||
              imei2Duplicate) && (
              <div className="space-y-2">
                {imeiLookup.state === 'incomplete' && (
                  <div className="flex items-center gap-2 rounded-xl border border-[#DCDCDC] bg-[#EFEFEF]/60 px-3 py-2 text-xs font-semibold text-[#525252]">
                    <span>{imeiLookup.message}</span>
                  </div>
                )}

                {imeiLookup.state === 'loading' && (
                  <div className="flex items-center gap-2 rounded-xl border border-[#DCDCDC] bg-[#EFEFEF] px-3 py-2 text-xs font-semibold text-[#171717]">
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#333333]" />
                    <span>{imeiLookup.message}</span>
                  </div>
                )}

                {imeiLookup.state === 'verified' && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#BBDDC2] bg-[#DCF2E4] px-3 py-2 text-xs font-semibold text-[#23613D]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span className="flex-1">
                      {imeiLookup.message}
                      {imeiLookup.variant ? ` • Variant: ${imeiLookup.variant}` : ''}
                    </span>
                  </div>
                )}

                {imeiLookup.state === 'not_found' && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#E6C994] bg-[#FFF1D6] px-3 py-2 text-xs font-semibold text-[#855500]">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span className="flex-1">{imeiLookup.message}</span>
                  </div>
                )}

                {imeiLookup.state === 'error' && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                    <span className="flex-1">{imeiLookup.message}</span>
                  </div>
                )}

                {imeiLookup.warning && imeiLookup.state === 'verified' && (
                  <p className="text-[11px] font-medium text-[#855500]">{imeiLookup.warning}</p>
                )}

                {imeiLookup.state === 'invalid' && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                    <span className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-white">
                      <ShieldAlert className="h-3 w-3" /> INVALID
                    </span>
                    <span className="flex-1">{imeiLookup.message}</span>
                  </div>
                )}

                {imeiLookup.variants.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-600">Available Variants:</span>
                    {imeiLookup.variants.map((v) => {
                      const key = `${v.ram}|${v.storage}|${v.color || ''}`;
                      const active = selectedVariantKey === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => applyVariant(v)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
                            active
                              ? 'bg-[#171717] text-white'
                              : 'border border-[#DCDCDC] bg-[#EFEFEF] text-[#171717] hover:bg-[#CDE8CF]'
                          }`}
                        >
                          {[v.ram, v.storage, v.color].filter(Boolean).join(' / ')}
                        </button>
                      );
                    })}
                  </div>
                )}

                {imei2Status === 'invalid' && (
                  <p className="text-xs font-bold text-rose-600">
                    IMEI 2: INVALID (Luhn checksum failed).
                  </p>
                )}
                {imei2Status === 'valid' && !imei2Duplicate && (
                  <p className="text-xs font-bold text-[#234E29]">
                    IMEI 2: VALID
                  </p>
                )}
                {imei2Duplicate && (
                  <p className="text-xs font-bold text-rose-600">
                    Duplicate Stock Alert (IMEI 2): {imei2Duplicate.brand} {imei2Duplicate.model} is already {imei2Duplicate.status}
                  </p>
                )}
              </div>
            )}

            {duplicate && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
                Duplicate Stock Alert: {duplicate.brand} {duplicate.model} (IMEI {duplicate.imei}) is already {duplicate.status}.
              </p>
            )}

            {previouslySold && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                History Notice: This IMEI was previously sold ({previouslySold.brand} {previouslySold.model}). Verify buyback details before saving.
              </p>
            )}

            <div className="purchase-fields-grid">
              <div className="relative">
                <select value={brand} onChange={(e) => { setBrand(e.target.value); userEditedFieldsRef.current.brand = true; setAutoFilledFields((p) => ({ ...p, brand: false })); }} className="h-11 w-full rounded-xl border px-3 pr-8 text-sm">
                  {brand && !BRANDS.includes(brand) && <option value={brand}>{brand}</option>}
                  {BRANDS.map((b) => <option key={b}>{b}</option>)}
                </select>
                {autoFilledFields.brand && <CheckCircle2 className="pointer-events-none absolute right-7 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#23613D]" />}
              </div>
              <div className="relative">
                <input value={model} onChange={(e) => { setModel(e.target.value); userEditedFieldsRef.current.model = true; setAutoFilledFields((p) => ({ ...p, model: false })); }} placeholder="Model Name *" className="h-11 w-full rounded-xl border px-3 pr-8 text-sm" />
                {autoFilledFields.model && <CheckCircle2 className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#23613D]" />}
              </div>
              <div className="relative">
                <input
                  type="text"
                  list="mobicart-ram-options"
                  value={ram}
                  onChange={(e) => { setRam(e.target.value); userEditedFieldsRef.current.ram = true; setAutoFilledFields((p) => ({ ...p, ram: false })); }}
                  placeholder="RAM (e.g. 8 GB)"
                  aria-label="RAM"
                  className="h-11 w-full rounded-xl border px-3 pr-8 text-sm"
                />
                <datalist id="mobicart-ram-options">
                  {RAM_OPTIONS.map((r) => <option key={r} value={r} />)}
                </datalist>
                {autoFilledFields.ram && <CheckCircle2 className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#23613D]" />}
              </div>
              <div className="relative">
                <input
                  type="text"
                  list="mobicart-storage-options"
                  value={storage}
                  onChange={(e) => { setStorage(e.target.value); userEditedFieldsRef.current.storage = true; setAutoFilledFields((p) => ({ ...p, storage: false })); }}
                  placeholder="Storage (e.g. 128 GB)"
                  aria-label="Storage"
                  className="h-11 w-full rounded-xl border px-3 pr-8 text-sm"
                />
                <datalist id="mobicart-storage-options">
                  {STORAGE_OPTIONS.map((s) => <option key={s} value={s} />)}
                </datalist>
                {autoFilledFields.storage && <CheckCircle2 className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#23613D]" />}
              </div>
              <div className="relative">
                <input
                  value={color}
                  onChange={(e) => { setColor(e.target.value); userEditedFieldsRef.current.color = true; setAutoFilledFields((p) => ({ ...p, color: false })); }}
                  placeholder="Colour"
                  className="h-11 w-full rounded-xl border px-3 pr-8 text-sm"
                />
                {autoFilledFields.color && <CheckCircle2 className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#23613D]" />}
              </div>
              <select
                aria-label="Stock Status"
                value={stockStatus}
                onChange={(e) => setStockStatus(e.target.value as 'ready' | 'repair')}
                className="rounded-xl border px-3 py-2 text-sm font-semibold"
              >
                <option value="ready">Ready For Sale</option>
                <option value="repair">Under Repair</option>
              </select>
            </div>

            {/* Buying, Selling & Wholesale Price Inputs */}
            <div className="purchase-fields-grid">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Buying Price (₹) *</label>
                <input
                  value={buyPrice}
                  onChange={(e) => { setBuyPrice(e.target.value); autoFilledPricesRef.current.buyPrice = false; }}
                  type="number"
                  min="0"
                  placeholder="Enter Buying Price"
                  className="w-full rounded-xl border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Selling Price (₹)</label>
                <input
                  value={targetSellPrice}
                  onChange={(e) => { setTargetSellPrice(e.target.value); autoFilledPricesRef.current.targetSellPrice = false; }}
                  type="number"
                  min="0"
                  placeholder="Enter Selling Price"
                  className="w-full rounded-xl border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Wholesale Price (₹)</label>
                <input
                  value={wholesalePrice}
                  onChange={(e) => setWholesalePrice(e.target.value)}
                  type="number"
                  min="0"
                  placeholder="Enter Wholesale Price"
                  className="w-full rounded-xl border px-3 py-2 text-sm"
                />
              </div>
            </div>

            {stockStatus === 'repair' && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                Marked <strong>Under Repair</strong>: a repair ticket will be created automatically in Service Desk. Once repair cost is approved, the device&apos;s buying price will update to <strong>Purchase + Repair Cost</strong>.
              </p>
            )}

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
                        className="h-4 w-4 accent-[#171717]"
                      />
                      {gr}
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs font-semibold sm:grid-cols-3 xl:grid-cols-4">
                {CONDITION_CHECK_ITEMS.map((item) => (
                  <label
                    key={item}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 ${
                      conditionChecklist[item] ? 'border-[#DCDCDC] bg-white text-slate-900' : 'border-slate-200 bg-slate-100 text-slate-500'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(conditionChecklist[item])}
                      onChange={(e) =>
                        setConditionChecklist((prev) => ({ ...prev, [item]: e.target.checked }))
                      }
                      className="h-4 w-4 accent-[#171717]"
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

          {/* 2. Photos & Documents */}
          <div className="space-y-3 rounded-[20px] border border-[#E2E2E2] bg-white p-5 sm:p-6">
            <h2 className="text-sm font-extrabold text-[#171717]">2. Photos &amp; Purchase Documents</h2>
            <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
              {DEVICE_PHOTO_SLOTS.map(renderPhotoSlotCard)}
            </div>
            <div className="rounded-xl border border-dashed border-[#CFCFCF] bg-slate-50/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-slate-800">Purchase Bills / PDF / Supporting Files</p>
                  <p className="text-[11px] text-slate-500">Uploads PDFs, bills, agreements &amp; files directly to Firebase Storage</p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#171717] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#2A2A2A]">
                  <Paperclip className="h-3.5 w-3.5" />
                  <span>{uploadingDoc ? 'Uploading...' : 'Attach Files / PDF'}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.pdf,application/pdf,.doc,.docx,.txt,.csv,.xlsx"
                    className="hidden"
                    onChange={async (e) => {
                      const files = e.target.files;
                      if (!files || !files.length) return;
                      setUploadingDoc(true);
                      try {
                        const uploaded: string[] = [];
                        for (const file of Array.from(files)) {
                          const url = file.type.startsWith('image/')
                            ? await uploadCompressedImage(file, 'purchase_documents', `${imei || 'doc'}`)
                            : await uploadFileToStorage(file, 'purchase_documents', file.name, file.type);
                          uploaded.push(url);
                        }
                        setPurchaseDocumentUrls((prev) => [...prev, ...uploaded]);
                        showToast(`Uploaded ${uploaded.length} file(s) to Firebase Storage`);
                      } catch (err) {
                        showToast((err as Error)?.message || 'Document upload failed');
                      } finally {
                        setUploadingDoc(false);
                        e.target.value = '';
                      }
                    }}
                  />
                </label>
              </div>
              {purchaseDocumentUrls.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {purchaseDocumentUrls.map((url, idx) => (
                    <div key={idx} className="inline-flex items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                      <FileText className="h-3.5 w-3.5 text-[#134E35]" />
                      <a href={url} target="_blank" rel="noreferrer" className="underline hover:text-[#171717]">
                        Document #{idx + 1}
                      </a>
                      <button
                        type="button"
                        onClick={() => setPurchaseDocumentUrls((prev) => prev.filter((u) => u !== url))}
                        className="ml-1 text-rose-500 hover:text-rose-700"
                        aria-label={`Remove document ${idx + 1}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 3. Seller KYC & Reminders */}
          <div className="space-y-4 rounded-[20px] border border-[#E2E2E2] bg-white p-5 sm:p-6">
            <h2 className="text-sm font-extrabold text-[#171717]">3. Seller KYC &amp; Reminders</h2>
            <div className="purchase-fields-grid">
              <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Seller Full Name *" className="rounded-xl border px-3 py-2 text-sm" />
              <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="Contact Number *" className="rounded-xl border px-3 py-2 text-sm" />
              <input value={customerAddress} onChange={(e) => setCustomerAddress(e.target.value)} placeholder="Address" className="rounded-xl border px-3 py-2 text-sm" />
              <select value={kycDocType} onChange={(e) => setKycDocType(e.target.value)} className="rounded-xl border px-3 py-2 text-sm">
                <option>Aadhaar</option><option>PAN</option><option>Driving License</option><option>Voter ID</option>
              </select>
              <input value={kycDocNumber} onChange={(e) => setKycDocNumber(e.target.value)} placeholder="ID Number" className="rounded-xl border px-3 py-2 text-sm" />
              <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} className="rounded-xl border px-3 py-2 text-sm" />
            </div>

            {/* KYC Photo Slots */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {KYC_PHOTO_SLOTS.map(renderPhotoSlotCard)}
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
              <label className="block text-xs font-bold text-slate-700">Buying Note</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Enter buying note..."
                className="w-full rounded-xl border px-3 py-2 text-sm"
              />
            </div>

            {/* Seller Digital Signature shifted to end of Section 3 */}
            <div className="border-t pt-3">
              <DigitalSignatureCanvas value={signature} onChange={setSignature} />
            </div>

            {saveError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
                {saveError}
              </div>
            )}

            <button
              type="button"
              disabled={isSaving}
              onClick={submitSingle}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#171717] py-3 text-sm font-bold text-white hover:bg-[#2A2A2A] disabled:opacity-60"
            >
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSaving ? 'Saving Purchase...' : 'Save Purchase & Generate Shapath Patra'}
            </button>

            {savedForShapath && (
              <div className="rounded-2xl border border-[#CFCFCF] bg-[#EFEFEF] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-sm font-extrabold text-[#171717]">
                    <CheckCircle2 className="h-5 w-5" /> Saved to Inventory! Print / Share Shapath Patra
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const branchMeta = activeBranches.find((b) => b.id === savedForShapath.branchId);
                        printShapathPatra(
                          savedForShapath,
                          shopConfig,
                          branchMeta?.name,
                          branchMeta
                            ? { name: branchMeta.name, address: branchMeta.address, phone: branchMeta.phone }
                            : undefined
                        );
                      }}
                      className="rounded-xl bg-[#171717] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#2A2A2A]"
                    >
                      Print
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const branchMeta = activeBranches.find((b) => b.id === savedForShapath.branchId);
                        void exportShapathPatraPdf(
                          savedForShapath,
                          shopConfig,
                          'Bilingual',
                          branchMeta
                            ? { name: branchMeta.name, address: branchMeta.address, phone: branchMeta.phone }
                            : undefined
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#171717] bg-white px-3 py-1.5 text-xs font-bold text-[#171717] hover:bg-[#CDE8CF]"
                    >
                      <Download className="h-3.5 w-3.5" /> PDF
                    </button>
                    {savedForShapath.shapathPdfUrl && (
                      <a
                        href={savedForShapath.shapathPdfUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl border border-[#134E35] bg-white px-3 py-1.5 text-xs font-bold text-[#134E35] hover:bg-[#CDE8CF]"
                      >
                        <FileText className="h-3.5 w-3.5" /> Cloud PDF
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        shareWhatsAppText(
                          `Shapath Patra Confirmed: ${savedForShapath.brand} ${savedForShapath.model} | IMEI ${savedForShapath.imei} | Seller: ${savedForShapath.customerName}${savedForShapath.shapathPdfUrl ? `\nDeclaration PDF: ${savedForShapath.shapathPdfUrl}` : ''}`
                        )
                      }
                      className="rounded-xl border border-[#171717] px-3 py-1.5 text-xs font-bold text-[#171717] hover:bg-[#CDE8CF]"
                    >
                      WhatsApp
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
