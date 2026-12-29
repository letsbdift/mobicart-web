import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Branch,
  InvoiceDocType,
  InvoiceSectionKey,
  InvoiceTemplateConfig,
  PhoneDevice,
  SavedInvoiceTemplate,
  ShopConfig,
  ThermalTemplateSettings,
  Transaction
} from '../types/models';
import { formatCurrency, formatDate } from './gstAndMath';

export const DEFAULT_THERMAL_SETTINGS: ThermalTemplateSettings = {
  paperWidthMm: 80,
  showLogo: true,
  logoSize: 'medium',
  fontSize: 'standard',
  showBusinessDetails: true,
  showCustomerDetails: true,
  showImei: true,
  showGstBreakdown: true,
  showAmountInWords: true,
  showPaymentDetails: true,
  showTerms: true,
  showSignature: true,
  showFooterContact: true,
  copyTitle: 'ORIGINAL'
};

export function getThermalSettings(cfg: InvoiceTemplateConfig): ThermalTemplateSettings {
  const widthFromPaper: 58 | 80 = cfg.paperSize === 'Thermal 58mm' ? 58 : 80;
  return {
    ...DEFAULT_THERMAL_SETTINGS,
    paperWidthMm: cfg.thermal?.paperWidthMm === 58 ? 58 : cfg.thermal?.paperWidthMm === 80 ? 80 : widthFromPaper,
    ...(cfg.thermal || {})
  };
}

export const INVOICE_DOC_TYPES: { key: InvoiceDocType; label: string; short: string; defaultTitle: string; defaultPrefix: string }[] = [
  { key: 'sales_invoice', label: 'Sales Invoice', short: 'Sales', defaultTitle: 'TAX / RETAIL INVOICE', defaultPrefix: 'INV' },
  { key: 'purchase_receipt', label: 'Purchase Receipt', short: 'Purchase', defaultTitle: 'PURCHASE RECEIPT', defaultPrefix: 'PUR' },
  { key: 'service_invoice', label: 'Service Invoice', short: 'Service Inv', defaultTitle: 'SERVICE INVOICE', defaultPrefix: 'SRV' },
  { key: 'service_quotation', label: 'Service Quotation', short: 'Quotation', defaultTitle: 'SERVICE QUOTATION', defaultPrefix: 'QTN' }
];

export const SECTION_LABELS: Record<InvoiceSectionKey, string> = {
  customer: 'Customer / Party Details',
  items: 'Line Items Table',
  totals: 'Subtotal, GST & Grand Total',
  payment: 'Payment Details & UPI QR',
  terms: 'Warranty, Return Policy & Terms',
  signatures: 'Signature & Company Seal'
};

export const DEFAULT_SECTION_ORDER: InvoiceSectionKey[] = [
  'customer',
  'items',
  'totals',
  'payment',
  'terms',
  'signatures'
];

export function buildBaseTemplateConfig(
  shop: ShopConfig,
  docType: InvoiceDocType,
  branch?: Branch
): InvoiceTemplateConfig {
  const meta = INVOICE_DOC_TYPES.find((d) => d.key === docType) || INVOICE_DOC_TYPES[0];
  return {
    businessName: branch?.name || shop.shopName || 'M K COMMUNICATION',
    tagline: docType === 'service_quotation' ? 'Authorized Service & Diagnostics Estimate' : 'Quality Pre-Owned Smartphones & Service',
    logoUrl: '',
    address: branch?.address || shop.address || '',
    phone: branch?.phone || shop.phone || '',
    email: shop.email || '',
    gstin: branch?.gstin || shop.gstin || '',
    stateCode: shop.stateCode || '29',
    cinNo: '',
    website: '',
    signatureUrl: '',
    sealUrl: '',
    layoutStyle: 'standard',
    titleLabel: meta.defaultTitle,
    primaryColor: '#171717',
    secondaryColor: '#525252',
    fontFamily: 'sans',
    logoPosition: 'left',
    headerStyle: 'split',
    footerStyle: 'bordered',
    tableStyle: 'striped',
    borderStyle: 'light',
    marginSize: 'normal',
    paperSize: shop.defaultPrintFormat === 'Thermal 80mm' ? 'Thermal 80mm' : 'A4',
    orientation: 'portrait',
    numberPrefix: meta.defaultPrefix,
    startingNumber: 1001,
    autoNumbering: true,
    branchWiseNumbering: true,
    fields: {
      customerDetails: true,
      productImage: false,
      productName: true,
      skuImei: docType !== 'service_quotation' ? true : true,
      quantity: true,
      price: true,
      discount: true,
      gst: docType !== 'purchase_receipt',
      subtotal: true,
      grandTotal: true,
      paymentStatus: docType !== 'service_quotation',
      warranty: true,
      qrCode: true
    },
    payment: {
      showBankDetails: docType !== 'purchase_receipt',
      bankName: '',
      accountHolder: branch?.name || shop.shopName || '',
      accountNumber: '',
      ifscCode: '',
      bankBranch: '',
      upiId: '',
      showUpiQr: docType !== 'purchase_receipt'
    },
    warrantyTerms:
      docType === 'service_quotation'
        ? 'Quotation valid for 7 days from issue date. Parts pricing subject to availability.'
        : 'Testing/hardware warranty applies strictly as mentioned on this document.',
    returnPolicy: 'Goods once sold will not be returned. Exchange only as per store policy.',
    termsText: 'Physical damage, liquid damage, and tampered warranty seals are not covered.',
    thankYouMessage: shop.invoiceFooter || 'Thank you for your business!',
    customFooter: 'This is a computer-generated document.',
    sectionOrder: [...DEFAULT_SECTION_ORDER],
    columnWidths: { item: 38, imei: 24, qty: 10, price: 14, amount: 14 },
    sectionSpacing: 'normal',
    textAlign: 'left'
  };
}

export function numberToIndianWords(amount: number): string {
  const n = Math.round(Math.max(0, Number(amount) || 0));
  if (n === 0) return 'Zero Rupees Only';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const twoDigits = (num: number) =>
    num < 20 ? ones[num] : `${tens[Math.floor(num / 10)]}${num % 10 ? ` ${ones[num % 10]}` : ''}`;
  const threeDigits = (num: number) => {
    const h = Math.floor(num / 100);
    const r = num % 100;
    return `${h ? `${ones[h]} Hundred${r ? ' ' : ''}` : ''}${r ? twoDigits(r) : ''}`;
  };
  let rem = n;
  const crore = Math.floor(rem / 10000000);
  rem %= 10000000;
  const lakh = Math.floor(rem / 100000);
  rem %= 100000;
  const thousand = Math.floor(rem / 1000);
  rem %= 1000;
  const parts: string[] = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rem) parts.push(threeDigits(rem));
  return `${parts.join(' ')} Rupees Only`;
}

export function getPredefinedTemplates(shop: ShopConfig, docType: InvoiceDocType): SavedInvoiceTemplate[] {
  const base = buildBaseTemplateConfig(shop, docType);
  const common: SavedInvoiceTemplate[] = [
    {
      id: `builtin-classic-${docType}`,
      name: 'Classic',
      docType,
      builtIn: true,
      updatedAt: 0,
      config: {
        ...base,
        layoutStyle: 'standard',
        primaryColor: '#171717',
        secondaryColor: '#525252',
        fontFamily: 'serif',
        headerStyle: 'centered',
        logoPosition: 'center',
        tableStyle: 'grid',
        borderStyle: 'strong',
        footerStyle: 'bordered',
        marginSize: 'normal',
        sectionSpacing: 'normal'
      }
    },
    {
      id: `builtin-modern-${docType}`,
      name: 'Modern',
      docType,
      builtIn: true,
      updatedAt: 0,
      config: {
        ...base,
        layoutStyle: 'standard',
        primaryColor: '#134E35',
        secondaryColor: '#374151',
        fontFamily: 'sans',
        headerStyle: 'banner',
        logoPosition: 'left',
        tableStyle: 'striped',
        borderStyle: 'light',
        footerStyle: 'accent',
        marginSize: 'normal',
        sectionSpacing: 'relaxed'
      }
    },
    {
      id: `builtin-compact-${docType}`,
      name: 'Thermal',
      docType,
      builtIn: true,
      updatedAt: 0,
      config: {
        ...base,
        layoutStyle: 'thermal',
        titleLabel: 'TAX INVOICE',
        primaryColor: '#000000',
        secondaryColor: '#000000',
        fontFamily: 'mono',
        headerStyle: 'centered',
        logoPosition: 'center',
        tableStyle: 'minimal',
        borderStyle: 'light',
        footerStyle: 'bordered',
        marginSize: 'compact',
        sectionSpacing: 'compact',
        paperSize: 'Thermal 80mm',
        orientation: 'portrait',
        thermal: { ...DEFAULT_THERMAL_SETTINGS },
        termsText: 'Goods once sold will not be taken back. Warranty as per applicable policy. Subject to local jurisdiction.',
        thankYouMessage: 'THANK YOU FOR YOUR BUSINESS!',
        customFooter: 'VISIT AGAIN',
        fields: { ...base.fields, productImage: false }
      }
    }
  ];

  if (docType === 'sales_invoice') {
    common.push(
      {
        id: 'builtin-vyapar-sales_invoice',
        name: 'Portrait',
        docType: 'sales_invoice',
        builtIn: true,
        updatedAt: 0,
        config: {
          ...base,
          layoutStyle: 'vyapar_grid',
          titleLabel: 'Tax Invoice',
          primaryColor: '#111111',
          secondaryColor: '#444444',
          fontFamily: 'sans',
          paperSize: 'A4',
          orientation: 'portrait',
          tableStyle: 'grid',
          borderStyle: 'strong',
          marginSize: 'compact',
          termsText: 'Goods once sold will not be taken back. Subject to local jurisdiction.',
          thankYouMessage: 'Thank you for shopping with us!'
        }
      },
      {
        id: 'builtin-retail-landscape-sales_invoice',
        name: 'Landscape',
        docType: 'sales_invoice',
        builtIn: true,
        updatedAt: 0,
        config: {
          ...base,
          layoutStyle: 'retail_landscape',
          titleLabel: 'TAX INVOICE',
          primaryColor: '#111111',
          secondaryColor: '#4B5563',
          fontFamily: 'sans',
          paperSize: 'A4',
          orientation: 'landscape',
          tableStyle: 'grid',
          borderStyle: 'strong',
          marginSize: 'compact',
          tagline: 'Corporate / Retail Electronics & Mobiles',
          termsText: 'Goods once sold cannot be taken back or exchanged. Subject to local jurisdiction.',
          thankYouMessage: 'Thank you for choosing us!'
        }
      }
    );
  }
  return common;
}

export function formatSampleInvoiceNumber(cfg: InvoiceTemplateConfig, branch?: Branch): string {
  const num = String(Math.max(1, Math.round(cfg.startingNumber || 1))).padStart(4, '0');
  const prefix = (cfg.numberPrefix || 'INV').trim().toUpperCase();
  const branchCode = branch?.code ? branch.code.trim().toUpperCase() : '';
  if (cfg.branchWiseNumbering && branchCode) {
    return `${branchCode}-${prefix}-${num}`;
  }
  return `${prefix}-${num}`;
}

export function resolveInvoiceTemplate(
  shop: ShopConfig,
  docType: InvoiceDocType,
  branchId?: string,
  branches: Branch[] = []
): InvoiceTemplateConfig {
  const studio = shop.invoiceStudio;
  const branch = branchId && branchId !== 'ALL' ? branches.find((b) => b.id === branchId) : undefined;
  const base = buildBaseTemplateConfig(shop, docType, branch);

  if (studio) {
    // 1. Direct branch-specific saved config
    const branchCfg = branchId && branchId !== 'ALL' ? studio.branchConfigs?.[branchId]?.[docType] : undefined;
    if (branchCfg) {
      return mergeConfig(base, branchCfg);
    }
    // 2. Template assigned to branch
    const assignedTplId = branchId && branchId !== 'ALL' ? studio.branchAssignments?.[branchId]?.[docType] : undefined;
    const allTemplates = [...getPredefinedTemplates(shop, docType), ...(studio.templates || [])];
    if (assignedTplId) {
      const tpl = allTemplates.find((t) => t.id === assignedTplId);
      if (tpl) return mergeConfig(base, tpl.config);
    }
    // 3. Global saved config for docType
    const globalCfg = studio.defaultConfigs?.[docType];
    if (globalCfg) {
      return mergeConfig(base, globalCfg);
    }
    // 4. Default template assigned for docType
    const defTplId = studio.defaultTemplateByDoc?.[docType];
    if (defTplId) {
      const tpl = allTemplates.find((t) => t.id === defTplId);
      if (tpl) return mergeConfig(base, tpl.config);
    }
  }

  // Fallback to legacy ShopConfig.invoiceDesign
  if (shop.invoiceDesign) {
    return {
      ...base,
      titleLabel: shop.invoiceDesign.titleLabel || base.titleLabel,
      primaryColor: shop.invoiceDesign.accentColor || base.primaryColor,
      tagline: shop.invoiceDesign.headerNote || base.tagline,
      termsText: shop.invoiceDesign.termsText || base.termsText,
      paperSize:
        shop.defaultPrintFormat === 'Thermal 80mm'
          ? shop.invoiceDesign.thermalWidthMm === 58
            ? 'Thermal 58mm'
            : 'Thermal 80mm'
          : 'A4',
      fields: {
        ...base.fields,
        skuImei: shop.invoiceDesign.showImei !== false,
        warranty: shop.invoiceDesign.showWarranty !== false
      }
    };
  }
  return base;
}

function mergeConfig(base: InvoiceTemplateConfig, override: Partial<InvoiceTemplateConfig>): InvoiceTemplateConfig {
  return {
    ...base,
    ...override,
    fields: { ...base.fields, ...(override.fields || {}) },
    payment: { ...base.payment, ...(override.payment || {}) },
    columnWidths: { ...base.columnWidths, ...(override.columnWidths || {}) },
    thermal: override.thermal ? { ...DEFAULT_THERMAL_SETTINGS, ...override.thermal } : base.thermal,
    sectionOrder: override.sectionOrder?.length ? override.sectionOrder : base.sectionOrder
  };
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#171717').replace('#', '');
  if (clean.length !== 6) return [23, 23, 23];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0
  ];
}

export interface PrintableInvoiceData {
  docType: InvoiceDocType;
  invoiceNumber: string;
  dateMs: number;
  branchName?: string;
  placeOfSupply?: string;
  salespersonName?: string;
  partyName: string;
  partyPhone: string;
  partyAddress?: string;
  partyGstin?: string;
  items: {
    name: string;
    brand?: string;
    model?: string;
    ram?: string;
    storage?: string;
    color?: string;
    imei?: string;
    hsn?: string;
    qty: number;
    rate: number;
    gstRate?: number;
    amount: number;
    imageUrl?: string;
  }[];
  subtotal: number;
  discount: number;
  additionalCharges?: number;
  gstAmount: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  gstLabel?: string;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  cashAmount?: number;
  upiAmount?: number;
  cardAmount?: number;
  paymentMode: string;
  paymentStatus: string;
  warrantyDays?: number;
}

export function getSampleInvoiceData(docType: InvoiceDocType, cfg: InvoiceTemplateConfig, branch?: Branch): PrintableInvoiceData {
  const invNum = formatSampleInvoiceNumber(cfg, branch);
  if (docType === 'purchase_receipt') {
    return {
      docType,
      invoiceNumber: invNum,
      dateMs: Date.now(),
      partyName: 'Ravi Kumar (Seller)',
      partyPhone: '+91 98765 11223',
      items: [{ name: 'Apple iPhone 14 (6/128 GB · Midnight)', imei: '354829140012345', qty: 1, rate: 34000, amount: 34000 }],
      subtotal: 34000,
      discount: 0,
      gstAmount: 0,
      grandTotal: 34000,
      paidAmount: 34000,
      dueAmount: 0,
      paymentMode: 'UPI',
      paymentStatus: 'PAID',
      warrantyDays: 0
    };
  }
  if (docType === 'service_invoice') {
    return {
      docType,
      invoiceNumber: invNum,
      dateMs: Date.now(),
      partyName: 'Ananya Rao',
      partyPhone: '+91 98450 22334',
      items: [
        { name: 'AMOLED Display Assembly Replacement', imei: '359821240098765', qty: 1, rate: 6500, amount: 6500 },
        { name: 'Service & Calibration Labour', qty: 1, rate: 800, amount: 800 }
      ],
      subtotal: 7300,
      discount: 300,
      gstAmount: 1068,
      gstLabel: 'GST (18% incl.)',
      grandTotal: 7000,
      paidAmount: 7000,
      dueAmount: 0,
      paymentMode: 'Cash',
      paymentStatus: 'PAID',
      warrantyDays: 30
    };
  }
  if (docType === 'service_quotation') {
    return {
      docType,
      invoiceNumber: invNum,
      dateMs: Date.now(),
      partyName: 'Kiran Shetty',
      partyPhone: '+91 99001 44556',
      items: [
        { name: 'Battery Replacement (Original Grade)', imei: '356789110055443', qty: 1, rate: 2200, amount: 2200 },
        { name: 'Charging Port Flex Repair', qty: 1, rate: 1100, amount: 1100 }
      ],
      subtotal: 3300,
      discount: 0,
      gstAmount: 503,
      gstLabel: 'Est. GST (18% incl.)',
      grandTotal: 3300,
      paidAmount: 0,
      dueAmount: 3300,
      paymentMode: 'Estimate',
      paymentStatus: 'QUOTATION',
      warrantyDays: 30
    };
  }
  return {
    docType: 'sales_invoice',
    invoiceNumber: invNum,
    dateMs: Date.now(),
    branchName: branch?.name || cfg.businessName,
    placeOfSupply: cfg.stateCode ? `${cfg.stateCode}` : '29 (Karnataka)',
    salespersonName: 'Rahul',
    partyName: 'Rahul Sharma',
    partyPhone: '+91 98765 43210',
    partyAddress: 'KB Extension, Davanagere',
    partyGstin: '',
    items: [
      {
        name: 'Apple iPhone 15 Pro (8/256 GB · Natural Titanium)',
        brand: 'Apple',
        model: 'iPhone 15 Pro',
        ram: '8 GB',
        storage: '256 GB',
        color: 'Natural Titanium',
        imei: '356789110001234',
        hsn: '8517',
        qty: 1,
        rate: 76000,
        gstRate: 18,
        amount: 76000
      }
    ],
    subtotal: 76000,
    discount: 1100,
    additionalCharges: 0,
    gstAmount: 1678,
    cgstAmount: 839,
    sgstAmount: 839,
    igstAmount: 0,
    gstLabel: 'GST (Sec 32(5) Margin Scheme)',
    grandTotal: 74900,
    paidAmount: 74900,
    dueAmount: 0,
    cashAmount: 24900,
    upiAmount: 50000,
    cardAmount: 0,
    paymentMode: 'Split (Cash+UPI)',
    paymentStatus: 'PAID',
    warrantyDays: 7
  };
}

export function resolvePaymentStatusLabel(data: PrintableInvoiceData): 'PAID' | 'PARTIALLY PAID' | 'UNPAID' {
  const total = Number(data.grandTotal || 0);
  const paid = Number(data.paidAmount || 0);
  const due = Number(data.dueAmount || Math.max(0, total - paid));
  if (total > 0 && paid <= 0) return 'UNPAID';
  if (due > 0.5 && paid > 0) return 'PARTIALLY PAID';
  return 'PAID';
}

export function buildInvoiceFromTransaction(txn: Transaction, dev?: PhoneDevice): PrintableInvoiceData {
  const subtotal = (txn.amount || 0) + (txn.discount || 0);
  const gstAmt = txn.gstAmount || 0;
  const igst = txn.igstAmount || 0;
  const cgst = txn.cgstAmount ?? (igst > 0 ? 0 : gstAmt / 2);
  const sgst = txn.sgstAmount ?? (igst > 0 ? 0 : gstAmt / 2);
  return {
    docType: 'sales_invoice',
    invoiceNumber: txn.invoiceNumber,
    dateMs: txn.timestamp,
    branchName: dev?.DefaultLocation || undefined,
    placeOfSupply: txn.placeOfSupply || undefined,
    salespersonName: txn.staffName || undefined,
    partyName: txn.partyName || 'Walk-in Customer',
    partyPhone: txn.partyPhone || '',
    partyGstin: txn.partyGstin || '',
    items: [
      {
        name: dev ? `${dev.brand} ${dev.model}${dev.storage ? ` (${dev.ram ? `${dev.ram}/` : ''}${dev.storage})` : ''}` : txn.itemTitle,
        brand: dev?.brand,
        model: dev?.model,
        ram: dev?.ram,
        storage: dev?.storage,
        color: dev?.color,
        imei: txn.imei,
        hsn: txn.hsnCode || '8517',
        qty: txn.itemCount || 1,
        rate: subtotal / Math.max(1, txn.itemCount || 1),
        gstRate: txn.gstTreatment === 'margin_scheme' ? 18 : gstAmt > 0 ? 18 : 0,
        amount: subtotal,
        imageUrl: dev?.devicePhotoUrls?.[0]
      }
    ],
    subtotal,
    discount: txn.discount || 0,
    additionalCharges: 0,
    gstAmount: gstAmt,
    cgstAmount: cgst,
    sgstAmount: sgst,
    igstAmount: igst,
    gstLabel: txn.gstTreatment === 'margin_scheme' ? 'GST (Sec 32(5) Margin Scheme)' : 'GST (18%)',
    grandTotal: txn.amount || 0,
    paidAmount: txn.paidAmount || 0,
    dueAmount: txn.dueAmount || 0,
    cashAmount: txn.cashAmount || 0,
    upiAmount: txn.upiAmount || 0,
    cardAmount: txn.cardAmount || 0,
    paymentMode: txn.paymentMode || '',
    paymentStatus: txn.paymentStatus || (txn.dueAmount > 0 ? (txn.paidAmount > 0 ? 'PARTIALLY PAID' : 'UNPAID') : 'PAID'),
    warrantyDays: txn.warrantyDays
  };
}

export function getEffectiveOrientation(cfg: InvoiceTemplateConfig): 'portrait' | 'landscape' {
  if (cfg.paperSize === 'Thermal 80mm' || cfg.paperSize === 'Thermal 58mm') return 'portrait';
  if (cfg.orientation) return cfg.orientation;
  return cfg.layoutStyle === 'retail_landscape' ? 'landscape' : 'portrait';
}

export function getPaperDimensionsLabel(cfg: InvoiceTemplateConfig): string {
  if (cfg.paperSize === 'Thermal 58mm') return '58 mm roll';
  if (cfg.paperSize === 'Thermal 80mm') return '80 mm roll';
  const orient = getEffectiveOrientation(cfg);
  const map: Record<'A4' | 'A5' | 'Letter', [number, number, string]> = {
    A4: [210, 297, 'mm'],
    A5: [148, 210, 'mm'],
    Letter: [8.5, 11, 'in']
  };
  const [w, h, unit] = map[cfg.paperSize] || map.A4;
  return orient === 'landscape' ? `${h} × ${w} ${unit}` : `${w} × ${h} ${unit}`;
}

function getPrintPageSizeCss(cfg: InvoiceTemplateConfig): string {
  if (cfg.paperSize === 'Thermal 58mm') return '58mm auto';
  if (cfg.paperSize === 'Thermal 80mm') return '80mm auto';
  const orient = getEffectiveOrientation(cfg);
  const paper = cfg.paperSize === 'A5' ? 'A5' : cfg.paperSize === 'Letter' ? 'Letter' : 'A4';
  return `${paper} ${orient}`;
}

function buildVyaparGridHtml(cfg: InvoiceTemplateConfig, data: PrintableInvoiceData): string {
  const isA5 = cfg.paperSize === 'A5';
  const orient = getEffectiveOrientation(cfg);
  const totalQty = data.items.reduce((a, it) => a + (it.qty || 1), 0);
  const taxableAmt = Math.max(0, data.grandTotal - data.gstAmount);
  const halfGst = data.gstAmount / 2;
  const gstPct = taxableAmt > 0 && data.gstAmount > 0 ? Math.round((data.gstAmount / taxableAmt) * 1000) / 10 : 0;
  const halfRate = gstPct / 2;
  const stateLabel = cfg.stateCode ? cfg.stateCode : '29 (Karnataka)';
  const logoHtml = cfg.logoUrl
    ? `<img src="${escapeHtml(cfg.logoUrl)}" style="width:${isA5 ? '40px' : '54px'};height:${isA5 ? '40px' : '54px'};object-fit:contain;border:1px solid #333;padding:2px;" />`
    : `<div style="width:${isA5 ? '40px' : '54px'};height:${isA5 ? '40px' : '54px'};border:1px solid #333;display:flex;align-items:center;justify-content:center;font-size:8px;font-weight:700;color:#555;flex-shrink:0;">LOGO</div>`;
  const minSheetH = isA5 ? (orient === 'landscape' ? '118mm' : '176mm') : (orient === 'landscape' ? '174mm' : '256mm');
  const fillerH = isA5 ? (orient === 'landscape' ? '16mm' : '50mm') : (orient === 'landscape' ? '40mm' : '88mm');

  return `<!doctype html><html><head><meta charset="utf-8" /><title>${escapeHtml(data.invoiceNumber)} - Tax Invoice</title>
  <style>
    @page { size: ${getPrintPageSizeCss(cfg)}; margin: ${isA5 ? '6mm' : '8mm'}; }
    * { box-sizing: border-box; }
    html, body { width: 100%; max-width: 100%; overflow: hidden; margin: 0; padding: 0; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; background: #fff; font-size: ${isA5 ? '8.5px' : '10.5px'}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    h1 { text-align: center; font-size: ${isA5 ? '13px' : '16px'}; margin: 0 0 ${isA5 ? '4px' : '6px'}; letter-spacing: 0.4px; }
    .frame { width: 100%; border: 1.5px solid #111; display: flex; flex-direction: column; min-height: ${minSheetH}; }
    table { width: 100%; table-layout: fixed; border-collapse: collapse; }
    th, td { border: 1px solid #222; padding: ${isA5 ? '2.5px 3.5px' : '4px 5px'}; vertical-align: top; overflow-wrap: anywhere; word-break: break-word; }
    .bt0 { border-top: 0 !important; }
    .bl0 { border-left: 0 !important; }
    .br0 { border-right: 0 !important; }
    .bb0 { border-bottom: 0 !important; }
    .gray { background: #ebebeb; font-weight: 700; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .center { text-align: center; }
    .b { font-weight: 700; }
    .sm { font-size: ${isA5 ? '8px' : '9.5px'}; }
    .xs { font-size: ${isA5 ? '7px' : '8.5px'}; color: #222; }
    .items-grow { flex: 1; display: flex; flex-direction: column; }
    .items-filler td { height: ${fillerH}; border-top: 0; border-bottom: 0; }
    .stamp { width: ${isA5 ? '52px' : '68px'}; height: ${isA5 ? '52px' : '68px'}; border: 1.5px dashed #444; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: ${isA5 ? '7px' : '8.5px'}; font-weight: 700; color: #555; }
  </style></head><body>
  <h1>${escapeHtml(cfg.titleLabel || 'Tax Invoice')}</h1>
  <div class="frame">
    <table>
      <tr>
        <td style="width:58%;" class="bt0 bl0" rowspan="2">
          <div style="display:flex;gap:8px;align-items:flex-start;">
            ${logoHtml}
            <div style="line-height:1.35;">
              <div class="b" style="font-size:${isA5 ? '11px' : '14px'};text-transform:uppercase;">${escapeHtml(cfg.businessName)}</div>
              ${cfg.address ? `<div class="sm">${escapeHtml(cfg.address)}</div>` : ''}
              ${cfg.phone ? `<div class="sm"><strong>Phone No.:</strong> ${escapeHtml(cfg.phone)}</div>` : ''}
              ${cfg.email ? `<div class="sm"><strong>Email:</strong> ${escapeHtml(cfg.email)}</div>` : ''}
              ${cfg.gstin ? `<div class="sm"><strong>GSTIN:</strong> ${escapeHtml(cfg.gstin)}</div>` : ''}
              <div class="sm"><strong>State:</strong> ${escapeHtml(stateLabel)}</div>
            </div>
          </div>
        </td>
        <td style="width:21%;" class="bt0">
          <div class="xs">Invoice No</div>
          <div class="b" style="margin-top:2px;font-family:monospace;">${escapeHtml(data.invoiceNumber)}</div>
        </td>
        <td style="width:21%;" class="bt0 br0">
          <div class="xs">Date</div>
          <div class="b" style="margin-top:2px;">${escapeHtml(formatDate(data.dateMs))}</div>
        </td>
      </tr>
      <tr>
        <td colspan="2" class="br0 sm">
          <div><strong>Place of Supply:</strong> ${escapeHtml(stateLabel)}</div>
          ${cfg.termsText ? `<div class="xs" style="margin-top:3px;">${escapeHtml(cfg.termsText)}</div>` : ''}
        </td>
      </tr>
      <tr>
        <td colspan="3" class="bl0 br0">
          <div class="xs b" style="text-transform:uppercase;">Bill To</div>
          <div class="b" style="font-size:${isA5 ? '10px' : '12px'};margin-top:1px;">${escapeHtml(data.partyName)}</div>
          <div class="sm">Contact No.: ${escapeHtml(data.partyPhone || '-')}${data.partyGstin ? ` &nbsp;|&nbsp; GSTIN: ${escapeHtml(data.partyGstin)}` : ''}</div>
        </td>
      </tr>
    </table>

    <table class="items-grow" style="display:table;width:100%;">
      <thead>
        <tr class="gray sm">
          <th class="bt0 bl0" style="width:4%;">#</th>
          <th class="bt0" style="width:34%;text-align:left;">Item Name</th>
          <th class="bt0" style="width:9%;">HSN/SAC</th>
          <th class="bt0" style="width:7%;">Qty</th>
          <th class="bt0" style="width:6%;">Unit</th>
          <th class="bt0 num" style="width:12%;">Price/ Unit</th>
          <th class="bt0 num" style="width:14%;">GST</th>
          <th class="bt0 br0 num" style="width:14%;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${data.items
          .map(
            (it, idx) => `<tr class="sm">
              <td class="bl0 center">${idx + 1}</td>
              <td>
                <div class="b">${escapeHtml(it.name)}</div>
                ${it.imei ? `<div class="xs" style="font-family:monospace;">IMEI/Serial: ${escapeHtml(it.imei)}</div>` : ''}
              </td>
              <td class="center">8517</td>
              <td class="center">${it.qty}</td>
              <td class="center">PCS</td>
              <td class="num">${escapeHtml(formatCurrency(it.rate))}</td>
              <td class="num">${escapeHtml(formatCurrency(data.items.length === 1 ? data.gstAmount : 0))}<br/><span class="xs">(${gstPct}%)</span></td>
              <td class="br0 num b">${escapeHtml(formatCurrency(it.amount))}</td>
            </tr>`
          )
          .join('')}
        <tr class="items-filler">
          <td class="bl0"></td><td></td><td></td><td></td><td></td><td></td><td></td><td class="br0"></td>
        </tr>
        <tr class="gray sm">
          <td colspan="3" class="bl0 num">Total</td>
          <td class="center">${totalQty}</td>
          <td></td>
          <td></td>
          <td class="num">${escapeHtml(formatCurrency(data.gstAmount))}</td>
          <td class="br0 num">${escapeHtml(formatCurrency(data.grandTotal))}</td>
        </tr>
      </tbody>
    </table>

    <div style="margin-top:auto;">
      <table>
        <tr>
          <td style="width:58%;padding:0;" class="bt0 bl0">
            <div style="padding:5px 7px;border-bottom:1px solid #222;">
              <div class="xs b">Invoice Amount in Words</div>
              <div class="sm b" style="margin-top:2px;">${escapeHtml(numberToIndianWords(data.grandTotal))}</div>
            </div>
            <div style="padding:5px 7px;">
              <div class="xs b">Payment mode</div>
              <div class="sm" style="margin-top:2px;">${escapeHtml(data.paymentMode || 'Cash')} &nbsp;|&nbsp; Status: <strong>${escapeHtml(data.paymentStatus)}</strong></div>
            </div>
          </td>
          <td style="width:42%;padding:0;" class="bt0 br0">
            <table class="sm">
              <tr><td class="bt0 bl0">Sub Total</td><td class="bt0 br0 num">${escapeHtml(formatCurrency(data.subtotal))}</td></tr>
              ${data.discount > 0 ? `<tr><td class="bl0">Discount</td><td class="br0 num">-${escapeHtml(formatCurrency(data.discount))}</td></tr>` : ''}
              <tr class="gray"><td class="bl0">Total</td><td class="br0 num b">${escapeHtml(formatCurrency(data.grandTotal))}</td></tr>
              <tr><td class="bl0">Received</td><td class="br0 num">${escapeHtml(formatCurrency(data.paidAmount))}</td></tr>
              <tr><td class="bl0 bb0 b">Balance</td><td class="br0 bb0 num b">${escapeHtml(formatCurrency(data.dueAmount))}</td></tr>
            </table>
          </td>
        </tr>
      </table>

      <table>
        <tr>
          <td style="width:62%;padding:0;" class="bt0 bl0 bb0">
            <table class="sm">
              <thead>
                <tr class="gray center">
                  <th rowspan="2" class="bt0 bl0">HSN/ SAC</th>
                  <th rowspan="2" class="bt0">Taxable Amount</th>
                  <th colspan="2" class="bt0">CGST</th>
                  <th colspan="2" class="bt0">SGST</th>
                  <th rowspan="2" class="bt0 br0">Total Tax Amount</th>
                </tr>
                <tr class="gray center xs">
                  <th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr class="center">
                  <td class="bl0">8517</td>
                  <td class="num">${escapeHtml(formatCurrency(taxableAmt))}</td>
                  <td>${halfRate}%</td>
                  <td class="num">${escapeHtml(formatCurrency(halfGst))}</td>
                  <td>${halfRate}%</td>
                  <td class="num">${escapeHtml(formatCurrency(halfGst))}</td>
                  <td class="br0 num b">${escapeHtml(formatCurrency(data.gstAmount))}</td>
                </tr>
                <tr class="gray center">
                  <td class="bl0 bb0">Total</td>
                  <td class="bb0 num">${escapeHtml(formatCurrency(taxableAmt))}</td>
                  <td class="bb0"></td>
                  <td class="bb0 num">${escapeHtml(formatCurrency(halfGst))}</td>
                  <td class="bb0"></td>
                  <td class="bb0 num">${escapeHtml(formatCurrency(halfGst))}</td>
                  <td class="br0 bb0 num">${escapeHtml(formatCurrency(data.gstAmount))}</td>
                </tr>
              </tbody>
            </table>
          </td>
          <td style="width:38%;text-align:center;" class="bt0 br0 bb0">
            <div class="xs b">For ${escapeHtml(cfg.businessName)}</div>
            <div style="margin:6px 0;display:flex;align-items:center;justify-content:center;gap:10px;">
              ${cfg.sealUrl ? `<img src="${escapeHtml(cfg.sealUrl)}" style="height:${isA5 ? '42px' : '54px'};width:${isA5 ? '42px' : '54px'};object-fit:contain;" />` : `<div class="stamp">STAMP</div>`}
              ${cfg.signatureUrl ? `<img src="${escapeHtml(cfg.signatureUrl)}" style="height:${isA5 ? '30px' : '40px'};max-width:90px;object-fit:contain;" />` : ''}
            </div>
            <div class="xs b" style="border-top:1px solid #333;padding-top:3px;display:inline-block;min-width:120px;">Authorized Signatory</div>
          </td>
        </tr>
      </table>
    </div>
  </div>
  <div class="center xs" style="margin-top:6px;">${escapeHtml(cfg.thankYouMessage)}${cfg.customFooter ? ` • ${escapeHtml(cfg.customFooter)}` : ''}</div>
  </body></html>`;
}

function buildRetailLandscapeHtml(cfg: InvoiceTemplateConfig, data: PrintableInvoiceData): string {
  const isA5 = cfg.paperSize === 'A5';
  const orient = getEffectiveOrientation(cfg);
  const taxableAmt = Math.max(0, data.grandTotal - data.gstAmount);
  const halfGst = data.gstAmount / 2;
  const gstPct = taxableAmt > 0 && data.gstAmount > 0 ? Math.round((data.gstAmount / taxableAmt) * 1000) / 10 : 0;
  const halfPct = gstPct / 2;
  const roundedTotal = Math.round(data.grandTotal);
  const roundOff = roundedTotal - data.grandTotal;
  const stateLabel = cfg.stateCode ? cfg.stateCode : 'Karnataka 29';
  const dateTimeStr = new Date(data.dateMs).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
  const minSheetH = isA5 ? (orient === 'landscape' ? '120mm' : '180mm') : (orient === 'landscape' ? '176mm' : '256mm');
  const fillerH = isA5 ? '18mm' : '44mm';

  return `<!doctype html><html><head><meta charset="utf-8" /><title>${escapeHtml(data.invoiceNumber)} - Retail Tax Invoice</title>
  <style>
    @page { size: ${getPrintPageSizeCss(cfg)}; margin: ${isA5 ? '5mm' : '7mm'}; }
    * { box-sizing: border-box; }
    html, body { width: 100%; max-width: 100%; overflow: hidden; margin: 0; padding: 0; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; background: #fff; font-size: ${isA5 ? '7.5px' : '9.5px'}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .frame { width: 100%; border: 1.5px solid #222; display: flex; flex-direction: column; min-height: ${minSheetH}; }
    table { width: 100%; table-layout: fixed; border-collapse: collapse; }
    th, td { border: 1px solid #374151; padding: ${isA5 ? '2.5px 3px' : '4px 5px'}; vertical-align: top; overflow-wrap: anywhere; word-break: break-word; }
    .hdr-tbl td { border: 0; padding: 1px 3px; font-size: ${isA5 ? '7px' : '9px'}; }
    .bt0 { border-top: 0 !important; }
    .bl0 { border-left: 0 !important; }
    .br0 { border-right: 0 !important; }
    .bb0 { border-bottom: 0 !important; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .b { font-weight: 700; }
    .badge { display: inline-block; border: 1px solid #111; padding: 1px 5px; font-size: ${isA5 ? '6px' : '7.5px'}; font-weight: 700; border-radius: 3px; margin-right: 3px; }
    .filler td { height: ${fillerH}; border-top: 0; border-bottom: 0; }
  </style></head><body>
  <div class="frame">
    <div style="display:flex;justify-content:space-between;align-items:stretch;border-bottom:1px solid #374151;">
      <div style="width:20%;padding:${isA5 ? '5px' : '8px'};border-right:1px solid #374151;display:flex;flex-direction:column;justify-content:center;">
        ${cfg.logoUrl ? `<img src="${escapeHtml(cfg.logoUrl)}" style="max-height:${isA5 ? '30px' : '42px'};max-width:130px;object-fit:contain;" />` : `<div style="font-size:${isA5 ? '10px' : '13px'};font-weight:900;letter-spacing:0.3px;">${escapeHtml(cfg.businessName)}</div>`}
        <div style="margin-top:4px;"><span class="badge">ELECTRONICS</span><span class="badge" style="background:#111;color:#fff;">MOBILES</span></div>
      </div>
      <div style="flex:1;padding:${isA5 ? '5px' : '8px'};text-align:center;display:flex;flex-direction:column;justify-content:center;">
        <div style="font-size:${isA5 ? '11.5px' : '15px'};font-weight:900;text-transform:uppercase;">${escapeHtml(cfg.businessName)}</div>
        ${cfg.address ? `<div style="font-size:${isA5 ? '7.5px' : '9px'};color:#222;margin-top:2px;">${escapeHtml(cfg.address)}</div>` : ''}
        <div style="font-size:${isA5 ? '7px' : '8.5px'};color:#333;margin-top:2px;">
          ${[cfg.phone ? `Helpline: ${cfg.phone}` : '', cfg.website ? `Web: ${cfg.website}` : '', cfg.email ? `Email: ${cfg.email}` : ''].filter(Boolean).join('  |  ')}
        </div>
      </div>
      <div style="width:31%;border-left:1px solid #374151;padding:${isA5 ? '4px 6px' : '6px 8px'};">
        <div style="font-size:${isA5 ? '9.5px' : '12px'};font-weight:900;text-align:right;margin-bottom:3px;border-bottom:1px solid #d1d5db;padding-bottom:2px;">${escapeHtml(cfg.titleLabel || 'TAX INVOICE')}</div>
        <table class="hdr-tbl">
          <tr><td class="b">GSTIN No:</td><td>${escapeHtml(cfg.gstin || '-')}</td></tr>
          ${cfg.cinNo ? `<tr><td class="b">CIN No:</td><td>${escapeHtml(cfg.cinNo)}</td></tr>` : ''}
          <tr><td class="b">State Code:</td><td>${escapeHtml(stateLabel)}</td></tr>
          <tr><td class="b">Invoice No:</td><td class="b" style="font-family:monospace;">${escapeHtml(data.invoiceNumber)}</td></tr>
          <tr><td class="b">Date &amp; Time:</td><td>${escapeHtml(dateTimeStr)}</td></tr>
          <tr><td class="b">Branch:</td><td>${escapeHtml(cfg.businessName)}</td></tr>
          <tr><td class="b">Ref No:</td><td>${escapeHtml(data.paymentMode || '-')}</td></tr>
        </table>
      </div>
    </div>

    <div style="display:flex;border-bottom:1px solid #374151;">
      <div style="width:50%;padding:${isA5 ? '4px 6px' : '6px 8px'};border-right:1px solid #374151;">
        <div class="b" style="text-transform:uppercase;font-size:${isA5 ? '6.5px' : '8px'};color:#444;margin-bottom:2px;">Bill Address</div>
        <div class="b">${escapeHtml(data.partyName)}</div>
        <div>Phone: ${escapeHtml(data.partyPhone || '-')}${data.partyGstin ? ` | GSTIN: ${escapeHtml(data.partyGstin)}` : ''}</div>
        <div>Place of Supply: ${escapeHtml(stateLabel)}</div>
      </div>
      <div style="width:50%;padding:${isA5 ? '4px 6px' : '6px 8px'};">
        <div class="b" style="text-transform:uppercase;font-size:${isA5 ? '6.5px' : '8px'};color:#444;margin-bottom:2px;">Ship To Address</div>
        <div class="b">${escapeHtml(data.partyName)}</div>
        <div>Phone: ${escapeHtml(data.partyPhone || '-')}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr style="background:#f3f4f6;font-size:${isA5 ? '7.5px' : '9px'};">
          <th class="bt0 bl0" style="width:4%;">Sl.</th>
          <th class="bt0" style="width:31%;text-align:left;">Item Name</th>
          <th class="bt0" style="width:7%;">HSN</th>
          <th class="bt0" style="width:5%;">Qty</th>
          <th class="bt0 num" style="width:9%;">Price</th>
          <th class="bt0 num" style="width:9%;">Total</th>
          <th class="bt0 num" style="width:6%;">GST %</th>
          <th class="bt0 num" style="width:9%;">SGST</th>
          <th class="bt0 num" style="width:9%;">CGST</th>
          <th class="bt0 br0 num" style="width:11%;">Total</th>
        </tr>
      </thead>
      <tbody>
        ${data.items
          .map((it, idx) => {
            const itemTaxable = Math.max(0, it.amount - (data.items.length === 1 ? data.gstAmount : 0));
            return `<tr>
              <td class="bl0" style="text-align:center;">${idx + 1}</td>
              <td>
                <div class="b">${escapeHtml(it.name)}</div>
                ${it.imei ? `<div style="font-family:monospace;font-size:${isA5 ? '7px' : '8.5px'};color:#333;">IMEI / S.No: ${escapeHtml(it.imei)}</div>` : ''}
              </td>
              <td style="text-align:center;">8517</td>
              <td style="text-align:center;">${it.qty}</td>
              <td class="num">${escapeHtml(formatCurrency(itemTaxable / (it.qty || 1)))}</td>
              <td class="num">${escapeHtml(formatCurrency(itemTaxable))}</td>
              <td class="num">${gstPct}%</td>
              <td class="num">${escapeHtml(formatCurrency(halfGst))}<br/><span style="font-size:7px;color:#555;">(${halfPct}%)</span></td>
              <td class="num">${escapeHtml(formatCurrency(halfGst))}<br/><span style="font-size:7px;color:#555;">(${halfPct}%)</span></td>
              <td class="br0 num b">${escapeHtml(formatCurrency(it.amount))}</td>
            </tr>`;
          })
          .join('')}
        <tr class="filler">
          <td class="bl0"></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td class="br0"></td>
        </tr>
      </tbody>
    </table>

    <div style="margin-top:auto;">
      <table style="background:#f9fafb;">
        <tr>
          <td class="bl0" style="width:17%;"><strong>Taxable Amt:</strong> ${escapeHtml(formatCurrency(taxableAmt))}</td>
          <td style="width:15%;"><strong>SGST Amt:</strong> ${escapeHtml(formatCurrency(halfGst))}</td>
          <td style="width:15%;"><strong>CGST Amt:</strong> ${escapeHtml(formatCurrency(halfGst))}</td>
          <td style="width:16%;"><strong>Total GST:</strong> ${escapeHtml(formatCurrency(data.gstAmount))}</td>
          <td style="width:14%;"><strong>Round Off:</strong> ${roundOff >= 0 ? '+' : ''}${roundOff.toFixed(2)}</td>
          <td class="br0 num" style="width:23%;font-size:${isA5 ? '10px' : '12px'};font-weight:900;">Total: ${escapeHtml(formatCurrency(roundedTotal))}</td>
        </tr>
      </table>

      <table>
        <tr>
          <td class="bt0 bl0" style="width:55%;padding:${isA5 ? '4px 6px' : '6px 8px'};">
            <div class="b">Payment Breakdown</div>
            <div>Mode: ${escapeHtml(data.paymentMode)} &nbsp;|&nbsp; Paid: <strong>${escapeHtml(formatCurrency(data.paidAmount))}</strong> &nbsp;|&nbsp; Due: <strong>${escapeHtml(formatCurrency(data.dueAmount))}</strong></div>
            <div style="margin-top:2px;font-size:${isA5 ? '7px' : '8.5px'};color:#333;">In Words: <strong>${escapeHtml(numberToIndianWords(roundedTotal))}</strong></div>
          </td>
          <td class="bt0 br0" style="width:45%;text-align:right;padding:${isA5 ? '4px 6px' : '6px 8px'};">
            <div class="b">${escapeHtml(cfg.businessName)}</div>
            <div>${escapeHtml(cfg.address)}</div>
            <div>GSTIN: ${escapeHtml(cfg.gstin || '-')}</div>
          </td>
        </tr>
      </table>

      <div style="display:flex;justify-content:space-between;align-items:flex-end;padding:${isA5 ? '6px' : '10px'};font-size:${isA5 ? '7.5px' : '9px'};">
        <div style="width:55%;color:#222;">
          <div class="b">Terms &amp; Conditions:</div>
          <div>${escapeHtml(cfg.termsText || 'Goods once sold cannot be taken back or exchanged. Subject to local jurisdiction.')}</div>
        </div>
        <div style="width:42%;text-align:right;">
          <div style="font-size:7.5px;color:#555;">Page 1 of 1</div>
          <div class="b" style="margin-bottom:${isA5 ? '14px' : '22px'};">For ${escapeHtml(cfg.businessName)}</div>
          <div style="display:flex;justify-content:space-between;gap:14px;align-items:flex-end;">
            <span style="border-top:1px solid #333;padding-top:2px;flex:1;text-align:center;">Customer&apos;s Signature</span>
            <span style="border-top:1px solid #333;padding-top:2px;flex:1;text-align:center;">
              ${cfg.signatureUrl ? `<img src="${escapeHtml(cfg.signatureUrl)}" style="height:24px;display:block;margin:0 auto 2px;" />` : ''}
              Authorised Signatory
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
  </body></html>`;
}

export function buildThermalReceiptHtml(cfg: InvoiceTemplateConfig, data: PrintableInvoiceData): string {
  const th = getThermalSettings(cfg);
  const wMm = th.paperWidthMm;
  const is58 = wMm === 58;
  const padMm = is58 ? 2.5 : 3.5;
  const basePx =
    th.fontSize === 'compact' ? (is58 ? 8.5 : 9.5) : th.fontSize === 'large' ? (is58 ? 10.5 : 12) : is58 ? 9.5 : 10.5;
  const logoPx = th.logoSize === 'small' ? 28 : th.logoSize === 'large' ? 52 : 38;
  const dateTimeStr = new Date(data.dateMs).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
  const statusLabel = resolvePaymentStatusLabel(data);
  const totalTax = Math.max(0, data.gstAmount || 0);
  const igstAmt = Math.max(0, data.igstAmount || 0);
  const cgstAmt = data.cgstAmount ?? (igstAmt > 0 ? 0 : totalTax / 2);
  const sgstAmt = data.sgstAmount ?? (igstAmt > 0 ? 0 : totalTax / 2);
  const taxableAmt = Math.max(0, data.grandTotal - totalTax);
  const fullRate = taxableAmt > 0 && totalTax > 0 ? Math.round((totalTax / taxableAmt) * 1000) / 10 : 0;
  const halfRate = Math.round((fullRate / 2) * 100) / 100;
  const cashAmt = Math.max(0, data.cashAmount || 0);
  const upiAmt = Math.max(0, data.upiAmount || 0);
  const cardAmt = Math.max(0, data.cardAmount || 0);
  const hasSplitDetail = cashAmt > 0 || upiAmt > 0 || cardAmt > 0;
  const stateText = data.placeOfSupply || (cfg.stateCode ? `${cfg.stateCode}` : '');

  const itemsHtml = data.items
    .map((it, idx) => {
      const specs = [it.ram && it.storage ? `${it.ram}/${it.storage}` : it.storage || it.ram || '', it.color || '']
        .filter(Boolean)
        .join(' | ');
      const titleLine = it.brand && it.model ? `${it.brand} ${it.model}` : it.name;
      return `<div class="item">
        <div class="b">${idx + 1}. ${escapeHtml(titleLine)}</div>
        ${specs ? `<div class="sub">${escapeHtml(specs)}</div>` : ''}
        ${th.showImei && it.imei ? `<div class="sub mono">IMEI: ${escapeHtml(it.imei)}</div>` : ''}
        <div class="sub">HSN: ${escapeHtml(it.hsn || '8517')}${it.gstRate ? ` · GST ${it.gstRate}%` : ''}</div>
        <div class="row b">
          <span>${it.qty} × ${escapeHtml(formatCurrency(it.rate))}</span>
          <span>${escapeHtml(formatCurrency(it.amount))}</span>
        </div>
      </div>`;
    })
    .join('<div class="dash"></div>');

  return `<!doctype html><html><head><meta charset="utf-8" /><title>${escapeHtml(data.invoiceNumber)} - Receipt</title>
  <style>
    @page { size: ${wMm}mm auto; margin: 0; }
    * { box-sizing: border-box; }
    html, body {
      width: ${wMm}mm;
      max-width: ${wMm}mm;
      margin: 0;
      padding: 0;
      background: #fff;
      color: #000;
      font-family: "Courier New", Courier, monospace;
      font-size: ${basePx}px;
      line-height: 1.32;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .receipt { width: ${wMm}mm; padding: ${padMm}mm ${padMm}mm ${padMm + 2}mm; overflow-wrap: anywhere; word-break: break-word; }
    .c { text-align: center; }
    .r { text-align: right; }
    .b { font-weight: 700; }
    .mono { font-family: "Courier New", Courier, monospace; }
    .sub { font-size: ${Math.max(7.5, basePx - 1)}px; padding-left: 10px; }
    .dash { border-top: 1px dashed #000; margin: 5px 0; }
    .solid { border-top: 1.5px solid #000; margin: 5px 0; }
    .row { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; }
    .row > span:last-child { white-space: nowrap; text-align: right; }
    .title { font-size: ${basePx + 2.5}px; font-weight: 800; letter-spacing: 0.4px; }
    .grand { font-size: ${basePx + 3}px; font-weight: 900; padding: 3px 0; }
    .item { padding: 2px 0; }
    .logo { max-height: ${logoPx}px; max-width: ${wMm - padMm * 2 - 4}mm; object-fit: contain; filter: grayscale(100%) contrast(150%); display: block; margin: 0 auto 3px; }
    .copy { font-size: ${Math.max(7, basePx - 1.5)}px; font-weight: 700; letter-spacing: 0.6px; border: 1px solid #000; display: inline-block; padding: 0 5px; margin-bottom: 3px; }
    .sig { margin-top: 18px; border-top: 1px dashed #000; display: inline-block; min-width: 70%; padding-top: 2px; font-size: ${Math.max(7.5, basePx - 1)}px; }
  </style></head><body>
  <div class="receipt">
    ${
      th.showBusinessDetails
        ? `<div class="c">
            ${th.showLogo && cfg.logoUrl ? `<img src="${escapeHtml(cfg.logoUrl)}" class="logo" alt="Logo" />` : ''}
            <div class="b" style="font-size:${basePx + 2}px;text-transform:uppercase;">${escapeHtml(cfg.businessName)}</div>
            ${cfg.address ? `<div>${escapeHtml(cfg.address)}</div>` : ''}
            ${cfg.phone ? `<div>Ph: ${escapeHtml(cfg.phone)}</div>` : ''}
            ${cfg.email ? `<div>${escapeHtml(cfg.email)}</div>` : ''}
            ${cfg.gstin ? `<div class="b">GSTIN: ${escapeHtml(cfg.gstin)}</div>` : ''}
            ${cfg.stateCode ? `<div>State Code: ${escapeHtml(cfg.stateCode)}</div>` : ''}
          </div><div class="dash"></div>`
        : ''
    }

    <div class="c">
      ${th.copyTitle ? `<div class="copy">${escapeHtml(th.copyTitle)}</div><br/>` : ''}
      <div class="title">TAX INVOICE</div>
    </div>
    <div style="margin-top:3px;">
      <div class="row"><span>Inv No:</span><span class="b">${escapeHtml(data.invoiceNumber)}</span></div>
      <div class="row"><span>Date:</span><span>${escapeHtml(dateTimeStr)}</span></div>
      ${data.branchName ? `<div class="row"><span>Branch:</span><span>${escapeHtml(data.branchName)}</span></div>` : ''}
      ${stateText ? `<div class="row"><span>Place of Supply:</span><span>${escapeHtml(stateText)}</span></div>` : ''}
      ${data.salespersonName ? `<div class="row"><span>Salesperson:</span><span>${escapeHtml(data.salespersonName)}</span></div>` : ''}
    </div>

    ${
      th.showCustomerDetails && (data.partyName || data.partyPhone || data.partyAddress || data.partyGstin)
        ? `<div class="dash"></div>
           <div class="b">CUSTOMER</div>
           ${data.partyName ? `<div>${escapeHtml(data.partyName)}</div>` : ''}
           ${data.partyPhone ? `<div>Ph: ${escapeHtml(data.partyPhone)}</div>` : ''}
           ${data.partyAddress ? `<div>${escapeHtml(data.partyAddress)}</div>` : ''}
           ${data.partyGstin ? `<div>GSTIN: ${escapeHtml(data.partyGstin)}</div>` : ''}`
        : ''
    }

    <div class="solid"></div>
    ${itemsHtml}
    <div class="solid"></div>

    <div>
      <div class="row"><span>Subtotal</span><span>${escapeHtml(formatCurrency(data.subtotal))}</span></div>
      ${data.discount > 0 ? `<div class="row"><span>Discount</span><span>-${escapeHtml(formatCurrency(data.discount))}</span></div>` : ''}
      ${(data.additionalCharges || 0) > 0 ? `<div class="row"><span>Other Charges</span><span>${escapeHtml(formatCurrency(data.additionalCharges || 0))}</span></div>` : ''}
      <div class="dash"></div>
      <div class="row grand"><span>GRAND TOTAL</span><span>${escapeHtml(formatCurrency(data.grandTotal))}</span></div>
      <div class="dash"></div>
      <div class="row"><span>Received</span><span>${escapeHtml(formatCurrency(data.paidAmount))}</span></div>
      <div class="row b"><span>Balance</span><span>${escapeHtml(formatCurrency(data.dueAmount))}</span></div>
    </div>

    ${
      th.showAmountInWords
        ? `<div class="dash"></div><div style="font-size:${Math.max(7.5, basePx - 1)}px;"><strong>In Words:</strong> ${escapeHtml(numberToIndianWords(data.grandTotal))}</div>`
        : ''
    }

    ${
      th.showPaymentDetails
        ? `<div class="dash"></div>
           <div class="b">PAYMENT DETAILS</div>
           <div class="row"><span>Mode</span><span>${escapeHtml(data.paymentMode || 'Cash')}</span></div>
           ${hasSplitDetail && cashAmt > 0 ? `<div class="row"><span>Cash</span><span>${escapeHtml(formatCurrency(cashAmt))}</span></div>` : ''}
           ${hasSplitDetail && upiAmt > 0 ? `<div class="row"><span>Wallet / UPI</span><span>${escapeHtml(formatCurrency(upiAmt))}</span></div>` : ''}
           ${hasSplitDetail && cardAmt > 0 ? `<div class="row"><span>Card</span><span>${escapeHtml(formatCurrency(cardAmt))}</span></div>` : ''}
           <div class="row b"><span>Status</span><span>${statusLabel}</span></div>`
        : ''
    }

    ${
      th.showGstBreakdown && totalTax > 0
        ? `<div class="dash"></div>
           <div class="b">GST SUMMARY</div>
           <div class="row"><span>Taxable Amt</span><span>${escapeHtml(formatCurrency(taxableAmt))}</span></div>
           ${
             igstAmt > 0
               ? `<div class="row"><span>IGST (${fullRate}%)</span><span>${escapeHtml(formatCurrency(igstAmt))}</span></div>`
               : `<div class="row"><span>CGST (${halfRate}%)</span><span>${escapeHtml(formatCurrency(cgstAmt))}</span></div>
                  <div class="row"><span>SGST (${halfRate}%)</span><span>${escapeHtml(formatCurrency(sgstAmt))}</span></div>`
           }
           <div class="row b"><span>Total Tax</span><span>${escapeHtml(formatCurrency(totalTax))}</span></div>`
        : ''
    }

    ${
      th.showTerms && cfg.termsText
        ? `<div class="dash"></div>
           <div style="font-size:${Math.max(7, basePx - 1.5)}px;">
             <div class="b">TERMS &amp; CONDITIONS</div>
             <div>${escapeHtml(cfg.termsText)}</div>
           </div>`
        : ''
    }

    ${
      th.showSignature
        ? `<div class="dash"></div>
           <div class="c">
             <div style="font-size:${Math.max(7.5, basePx - 1)}px;">For ${escapeHtml(cfg.businessName)}</div>
             ${cfg.signatureUrl ? `<img src="${escapeHtml(cfg.signatureUrl)}" style="max-height:28px;max-width:60%;margin:4px auto 0;display:block;filter:grayscale(100%) contrast(150%);" />` : ''}
             <div class="sig">Authorised Signatory</div>
           </div>`
        : ''
    }

    <div class="dash"></div>
    <div class="c" style="font-size:${Math.max(7.5, basePx - 0.5)}px;">
      <div class="b">${escapeHtml(cfg.thankYouMessage || 'THANK YOU FOR YOUR BUSINESS!')}</div>
      ${cfg.customFooter ? `<div class="b">${escapeHtml(cfg.customFooter)}</div>` : ''}
      ${th.showFooterContact && cfg.phone ? `<div style="margin-top:2px;">${escapeHtml(cfg.phone)}</div>` : ''}
    </div>
  </div>
  </body></html>`;
}

export function printInvoiceFromTemplate(cfg: InvoiceTemplateConfig, data: PrintableInvoiceData) {
  const isThermal = cfg.layoutStyle === 'thermal' || cfg.paperSize === 'Thermal 80mm' || cfg.paperSize === 'Thermal 58mm';
  const thermalMm = cfg.layoutStyle === 'thermal' ? getThermalSettings(cfg).paperWidthMm : cfg.paperSize === 'Thermal 58mm' ? 58 : 80;
  const customHtml =
    cfg.layoutStyle === 'thermal'
      ? buildThermalReceiptHtml(cfg, data)
      : cfg.layoutStyle === 'vyapar_grid'
        ? buildVyaparGridHtml(cfg, data)
        : cfg.layoutStyle === 'retail_landscape'
          ? buildRetailLandscapeHtml(cfg, data)
          : null;
  if (customHtml) {
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(iframe);
    const win = iframe.contentWindow;
    if (win) {
      win.document.open();
      win.document.write(customHtml);
      win.document.close();
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } finally {
          setTimeout(() => iframe.remove(), 1200);
        }
      }, 300);
    }
    return;
  }
  const pageSizeCss = getPrintPageSizeCss(cfg);
  const marginMm = cfg.marginSize === 'compact' ? 8 : cfg.marginSize === 'spacious' ? 18 : 13;
  const fontCss =
    cfg.fontFamily === 'serif'
      ? 'Georgia, "Times New Roman", serif'
      : cfg.fontFamily === 'mono'
        ? '"Courier New", monospace'
        : 'Arial, Helvetica, sans-serif';
  const gapPx = cfg.sectionSpacing === 'compact' ? 8 : cfg.sectionSpacing === 'relaxed' ? 18 : 12;
  const borderCss =
    cfg.borderStyle === 'none'
      ? 'none'
      : cfg.borderStyle === 'strong'
        ? `1.5px solid ${escapeHtml(cfg.primaryColor)}`
        : '1px solid #d4d4d4';
  const qrPayload =
    cfg.payment.showUpiQr && cfg.payment.upiId
      ? `upi://pay?pa=${encodeURIComponent(cfg.payment.upiId)}&pn=${encodeURIComponent(cfg.businessName)}&am=${data.grandTotal}&cu=INR`
      : `${data.invoiceNumber}|${cfg.businessName}|${data.grandTotal}`;

  const renderSection = (sec: InvoiceSectionKey): string => {
    if (sec === 'customer' && cfg.fields.customerDetails) {
      return `<div class="box" style="margin-top:${gapPx}px;text-align:${cfg.textAlign};">
        <strong>${data.docType === 'purchase_receipt' ? 'Seller' : 'Customer'}:</strong> ${escapeHtml(data.partyName)}
        ${data.partyPhone ? ` &nbsp;|&nbsp; <strong>Phone:</strong> ${escapeHtml(data.partyPhone)}` : ''}
        ${data.partyGstin ? ` &nbsp;|&nbsp; <strong>GSTIN:</strong> ${escapeHtml(data.partyGstin)}` : ''}
      </div>`;
    }
    if (sec === 'items') {
      const thStyle = `background:${cfg.tableStyle === 'minimal' ? 'transparent' : escapeHtml(cfg.primaryColor)};color:${cfg.tableStyle === 'minimal' ? escapeHtml(cfg.primaryColor) : '#fff'};border-bottom:${cfg.tableStyle === 'minimal' ? `2px solid ${escapeHtml(cfg.primaryColor)}` : 'none'};`;
      return `<table style="margin-top:${gapPx}px;" class="${cfg.tableStyle}">
        <thead><tr>
          ${cfg.fields.productName ? `<th style="${thStyle}width:${cfg.columnWidths.item}%;">Item</th>` : ''}
          ${cfg.fields.skuImei && !isThermal ? `<th style="${thStyle}width:${cfg.columnWidths.imei}%;">SKU / IMEI</th>` : ''}
          ${cfg.fields.quantity ? `<th style="${thStyle}width:${cfg.columnWidths.qty}%;text-align:right;">Qty</th>` : ''}
          ${cfg.fields.price ? `<th style="${thStyle}width:${cfg.columnWidths.price}%;text-align:right;">Rate</th>` : ''}
          <th style="${thStyle}width:${cfg.columnWidths.amount}%;text-align:right;">Amount</th>
        </tr></thead>
        <tbody>${data.items
          .map(
            (it) => `<tr>
              ${cfg.fields.productName ? `<td>${escapeHtml(it.name)}${isThermal && cfg.fields.skuImei && it.imei ? `<div style="font-size:9px;color:#555;">IMEI: ${escapeHtml(it.imei)}</div>` : ''}</td>` : ''}
              ${cfg.fields.skuImei && !isThermal ? `<td style="font-family:monospace;">${escapeHtml(it.imei || '—')}</td>` : ''}
              ${cfg.fields.quantity ? `<td style="text-align:right;">${it.qty}</td>` : ''}
              ${cfg.fields.price ? `<td style="text-align:right;">${escapeHtml(formatCurrency(it.rate))}</td>` : ''}
              <td style="text-align:right;font-weight:700;">${escapeHtml(formatCurrency(it.amount))}</td>
            </tr>`
          )
          .join('')}</tbody>
      </table>`;
    }
    if (sec === 'totals') {
      return `<div class="totals" style="margin-top:${gapPx}px;">
        <div>
          ${cfg.fields.paymentStatus ? `<div><strong>Status:</strong> ${escapeHtml(data.paymentStatus)} (${escapeHtml(data.paymentMode)})</div>` : ''}
          ${cfg.fields.warranty && data.warrantyDays ? `<div><strong>Warranty:</strong> ${data.warrantyDays} Days</div>` : ''}
        </div>
        <div style="text-align:right;min-width:${isThermal ? '100%' : '210px'};">
          ${cfg.fields.subtotal ? `<div>Subtotal: ${escapeHtml(formatCurrency(data.subtotal))}</div>` : ''}
          ${cfg.fields.discount && data.discount > 0 ? `<div>Discount: -${escapeHtml(formatCurrency(data.discount))}</div>` : ''}
          ${cfg.fields.gst && data.gstAmount > 0 ? `<div>${escapeHtml(data.gstLabel || 'GST')}: ${escapeHtml(formatCurrency(data.gstAmount))}</div>` : ''}
          ${cfg.fields.grandTotal ? `<div style="font-size:${isThermal ? '12px' : '15px'};font-weight:800;color:${escapeHtml(cfg.primaryColor)};margin-top:4px;">Total: ${escapeHtml(formatCurrency(data.grandTotal))}</div>` : ''}
          ${data.dueAmount > 0 ? `<div style="color:#a52a2a;font-weight:700;">Due: ${escapeHtml(formatCurrency(data.dueAmount))}</div>` : ''}
        </div>
      </div>`;
    }
    if (sec === 'payment' && (cfg.payment.showBankDetails || cfg.payment.upiId || cfg.fields.qrCode)) {
      const bankLines = [
        cfg.payment.bankName ? `Bank: ${escapeHtml(cfg.payment.bankName)}` : '',
        cfg.payment.accountHolder ? `A/C Name: ${escapeHtml(cfg.payment.accountHolder)}` : '',
        cfg.payment.accountNumber ? `A/C No: ${escapeHtml(cfg.payment.accountNumber)}` : '',
        cfg.payment.ifscCode ? `IFSC: ${escapeHtml(cfg.payment.ifscCode)}` : '',
        cfg.payment.upiId ? `UPI: ${escapeHtml(cfg.payment.upiId)}` : ''
      ].filter(Boolean);
      if (!bankLines.length && !cfg.fields.qrCode) return '';
      return `<div class="box" style="margin-top:${gapPx}px;display:flex;justify-content:space-between;align-items:center;gap:12px;">
        <div style="font-size:10px;line-height:1.5;">${bankLines.join('<br/>') || escapeHtml(qrPayload)}</div>
        ${cfg.fields.qrCode ? `<div style="font-size:8.5px;text-align:center;border:1px solid #d4d4d4;padding:4px 6px;border-radius:4px;">${cfg.payment.upiId ? 'UPI QR' : 'QR'}<br/>${escapeHtml(cfg.payment.upiId || data.invoiceNumber)}</div>` : ''}
      </div>`;
    }
    if (sec === 'terms') {
      const parts = [
        cfg.warrantyTerms ? `<strong>Warranty:</strong> ${escapeHtml(cfg.warrantyTerms)}` : '',
        cfg.returnPolicy ? `<strong>Return Policy:</strong> ${escapeHtml(cfg.returnPolicy)}` : '',
        cfg.termsText ? `<strong>Terms:</strong> ${escapeHtml(cfg.termsText)}` : ''
      ].filter(Boolean);
      if (!parts.length) return '';
      return `<div style="margin-top:${gapPx}px;font-size:${isThermal ? '8.5px' : '10px'};color:${escapeHtml(cfg.secondaryColor)};line-height:1.45;text-align:${cfg.textAlign};">${parts.join('<br/>')}</div>`;
    }
    if (sec === 'signatures' && !isThermal) {
      return `<div style="margin-top:${gapPx + 18}px;display:flex;justify-content:space-between;align-items:flex-end;font-size:10.5px;">
        <div><div>_____________________</div><div>Customer Signature</div></div>
        <div style="text-align:right;">
          ${cfg.sealUrl ? `<img src="${escapeHtml(cfg.sealUrl)}" style="height:44px;margin-right:8px;" />` : ''}
          ${cfg.signatureUrl ? `<img src="${escapeHtml(cfg.signatureUrl)}" style="height:36px;" />` : '<div>_____________________</div>'}
          <div>Authorized Signatory</div>
        </div>
      </div>`;
    }
    return '';
  };

  const logoImg = cfg.logoUrl ? `<img src="${escapeHtml(cfg.logoUrl)}" style="max-height:46px;max-width:120px;object-fit:contain;" />` : '';
  const headerHtml =
    cfg.headerStyle === 'banner'
      ? `<div style="background:${escapeHtml(cfg.primaryColor)};color:#fff;padding:14px 16px;border-radius:8px;display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:10px;">${cfg.logoPosition === 'left' ? logoImg : ''}<div><div style="font-size:18px;font-weight:800;">${escapeHtml(cfg.businessName)}</div>${cfg.tagline ? `<div style="font-size:10px;opacity:0.85;">${escapeHtml(cfg.tagline)}</div>` : ''}<div style="font-size:10px;opacity:0.9;">${escapeHtml(cfg.address)}${cfg.phone ? ` · ${escapeHtml(cfg.phone)}` : ''}${cfg.gstin ? ` · GSTIN: ${escapeHtml(cfg.gstin)}` : ''}</div></div></div>
          <div style="text-align:right;"><div style="font-weight:800;font-size:13px;">${escapeHtml(cfg.titleLabel)}</div><div style="font-size:11px;">${escapeHtml(data.invoiceNumber)}</div><div style="font-size:10px;">${escapeHtml(formatDate(data.dateMs))}</div></div>
        </div>`
      : cfg.headerStyle === 'centered'
        ? `<div style="text-align:center;border-bottom:2px solid ${escapeHtml(cfg.primaryColor)};padding-bottom:10px;">
            ${logoImg ? `<div style="margin-bottom:6px;">${logoImg}</div>` : ''}
            <div style="font-size:19px;font-weight:800;color:${escapeHtml(cfg.primaryColor)};">${escapeHtml(cfg.businessName)}</div>
            ${cfg.tagline ? `<div style="font-size:10px;color:${escapeHtml(cfg.secondaryColor)};">${escapeHtml(cfg.tagline)}</div>` : ''}
            <div style="font-size:10px;">${escapeHtml(cfg.address)}${cfg.phone ? ` | Ph: ${escapeHtml(cfg.phone)}` : ''}${cfg.gstin ? ` | GSTIN: ${escapeHtml(cfg.gstin)}` : ''}</div>
            <div style="margin-top:6px;font-weight:800;font-size:12px;">${escapeHtml(cfg.titleLabel)} — ${escapeHtml(data.invoiceNumber)} (${escapeHtml(formatDate(data.dateMs))})</div>
          </div>`
        : `<div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid ${escapeHtml(cfg.primaryColor)};padding-bottom:10px;">
            <div style="display:flex;align-items:flex-start;gap:10px;">${cfg.logoPosition === 'left' ? logoImg : ''}<div><div style="font-size:18px;font-weight:800;color:${escapeHtml(cfg.primaryColor)};">${escapeHtml(cfg.businessName)}</div>${cfg.tagline ? `<div style="font-size:10px;color:${escapeHtml(cfg.secondaryColor)};">${escapeHtml(cfg.tagline)}</div>` : ''}<div style="font-size:10px;">${escapeHtml(cfg.address)}</div><div style="font-size:10px;">${escapeHtml(cfg.phone)}${cfg.email ? ` · ${escapeHtml(cfg.email)}` : ''}${cfg.gstin ? ` · GSTIN: ${escapeHtml(cfg.gstin)}` : ''}</div></div></div>
            <div style="text-align:right;">${cfg.logoPosition === 'right' ? logoImg : ''}<div style="font-weight:800;font-size:13px;">${escapeHtml(cfg.titleLabel)}</div><div style="font-size:11px;">No: ${escapeHtml(data.invoiceNumber)}</div><div style="font-size:10px;">Date: ${escapeHtml(formatDate(data.dateMs))}</div></div>
          </div>`;

  const footerHtml = `<div style="margin-top:${gapPx + 10}px;padding-top:8px;text-align:center;font-size:10px;color:${escapeHtml(cfg.secondaryColor)};${
    cfg.footerStyle === 'accent'
      ? `border-top:3px solid ${escapeHtml(cfg.primaryColor)};`
      : cfg.footerStyle === 'bordered'
        ? 'border-top:1px dashed #bdbdbd;'
        : ''
  }">
    <div style="font-weight:700;color:${escapeHtml(cfg.primaryColor)};">${escapeHtml(cfg.thankYouMessage)}</div>
    ${cfg.customFooter ? `<div>${escapeHtml(cfg.customFooter)}</div>` : ''}
  </div>`;

  const html = `<!doctype html><html><head><meta charset="utf-8" /><title>${escapeHtml(data.invoiceNumber)}</title>
    <style>
      @page { size: ${pageSizeCss}; margin: ${isThermal ? '3mm' : `${marginMm}mm`}; }
      body { font-family: ${fontCss}; font-size: ${isThermal ? '10px' : '11.5px'}; color: #171717; margin: 0; ${isThermal ? `width:${thermalMm === 58 ? '50mm' : '72mm'};margin:0 auto;` : ''} }
      .box { border: ${borderCss}; border-radius: 6px; padding: 8px 10px; background: #fafafa; }
      table { width: 100%; border-collapse: collapse; }
      th, td { padding: ${isThermal ? '4px 3px' : '7px 8px'}; font-size: ${isThermal ? '9.5px' : '11px'}; }
      table.striped tbody tr:nth-child(even) { background: #f5f5f5; }
      table.grid td, table.grid th { border: 1px solid ${cfg.borderStyle === 'strong' ? '#222' : '#737373'}; }
      table.minimal td { border-bottom: 1px solid #d4d4d4; }
      .totals { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; border-top: ${borderCss}; padding-top: 8px; }
    </style></head><body>${headerHtml}${cfg.sectionOrder.map(renderSection).join('')}${footerHtml}</body></html>`;

  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(iframe);
  const win = iframe.contentWindow;
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
    setTimeout(() => {
      try {
        win.focus();
        win.print();
      } finally {
        setTimeout(() => iframe.remove(), 1200);
      }
    }, 300);
  }
}

function buildInvoiceSampleJsPdf(cfg: InvoiceTemplateConfig, data: PrintableInvoiceData): { doc: jsPDF; filename: string } {
  if (cfg.layoutStyle === 'thermal') {
    const th = getThermalSettings(cfg);
    const wMm = th.paperWidthMm;
    const pad = wMm === 58 ? 2.5 : 3.5;
    const contentW = wMm - pad * 2;
    const fs = th.fontSize === 'compact' ? 6.5 : th.fontSize === 'large' ? 8.2 : 7.3;
    const lh = fs * 0.48 + 1.2;

    // Pre-calculate dynamic receipt height so PDF fits cleanly on a single roll page
    const estHeight = Math.max(
      110,
      78 +
        data.items.length * 22 +
        (th.showBusinessDetails ? 26 : 0) +
        (th.showCustomerDetails ? 18 : 0) +
        (th.showAmountInWords ? 14 : 0) +
        (th.showPaymentDetails ? 20 : 0) +
        (th.showGstBreakdown && data.gstAmount > 0 ? 20 : 0) +
        (th.showTerms && cfg.termsText ? 18 : 0) +
        (th.showSignature ? 18 : 0)
    );

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [wMm, estHeight] });
    doc.setFont('courier', 'normal');
    doc.setTextColor(0, 0, 0);
    let y = pad + 3;

    const dash = () => {
      doc.setLineDashPattern([1, 1], 0);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.2);
      doc.line(pad, y, wMm - pad, y);
      doc.setLineDashPattern([], 0);
      y += 3;
    };
    const row = (l: string, r: string, bold = false, size = fs) => {
      doc.setFont('courier', bold ? 'bold' : 'normal');
      doc.setFontSize(size);
      doc.text(l, pad, y);
      doc.text(r, wMm - pad, y, { align: 'right' });
      y += lh;
    };
    const wrapCenter = (txt: string, bold = false, size = fs) => {
      if (!txt) return;
      doc.setFont('courier', bold ? 'bold' : 'normal');
      doc.setFontSize(size);
      const lines = doc.splitTextToSize(txt, contentW) as string[];
      lines.forEach((ln) => {
        doc.text(ln, wMm / 2, y, { align: 'center' });
        y += lh;
      });
    };

    if (th.showBusinessDetails) {
      wrapCenter((cfg.businessName || '').toUpperCase(), true, fs + 1.4);
      if (cfg.address) wrapCenter(cfg.address, false, fs - 0.5);
      if (cfg.phone) wrapCenter(`Ph: ${cfg.phone}`, false, fs - 0.5);
      if (cfg.email) wrapCenter(cfg.email, false, fs - 0.5);
      if (cfg.gstin) wrapCenter(`GSTIN: ${cfg.gstin}`, true, fs - 0.4);
      if (cfg.stateCode) wrapCenter(`State Code: ${cfg.stateCode}`, false, fs - 0.5);
      dash();
    }

    if (th.copyTitle) wrapCenter(th.copyTitle, true, fs - 0.6);
    wrapCenter('TAX INVOICE', true, fs + 1.6);
    y += 0.5;
    row('Inv No:', data.invoiceNumber, true, fs - 0.3);
    row('Date:', new Date(data.dateMs).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }), false, fs - 0.6);
    if (data.branchName) row('Branch:', data.branchName.slice(0, 22), false, fs - 0.5);
    if (data.salespersonName) row('Salesperson:', data.salespersonName, false, fs - 0.5);

    if (th.showCustomerDetails && (data.partyName || data.partyPhone)) {
      dash();
      doc.setFont('courier', 'bold');
      doc.setFontSize(fs);
      doc.text('CUSTOMER', pad, y);
      y += lh;
      doc.setFont('courier', 'normal');
      if (data.partyName) {
        doc.text(doc.splitTextToSize(data.partyName, contentW) as string[], pad, y);
        y += lh;
      }
      if (data.partyPhone) {
        doc.text(`Ph: ${data.partyPhone}`, pad, y);
        y += lh;
      }
    }

    dash();
    data.items.forEach((it, idx) => {
      const title = it.brand && it.model ? `${it.brand} ${it.model}` : it.name;
      doc.setFont('courier', 'bold');
      doc.setFontSize(fs);
      const tLines = doc.splitTextToSize(`${idx + 1}. ${title}`, contentW) as string[];
      tLines.forEach((ln) => {
        doc.text(ln, pad, y);
        y += lh;
      });
      doc.setFont('courier', 'normal');
      doc.setFontSize(fs - 0.5);
      const specs = [it.ram && it.storage ? `${it.ram}/${it.storage}` : it.storage || it.ram || '', it.color || ''].filter(Boolean).join(' | ');
      if (specs) {
        doc.text(`  ${specs}`, pad, y);
        y += lh * 0.9;
      }
      if (th.showImei && it.imei) {
        const imeiLines = doc.splitTextToSize(`  IMEI: ${it.imei}`, contentW) as string[];
        imeiLines.forEach((ln) => {
          doc.text(ln, pad, y);
          y += lh * 0.9;
        });
      }
      doc.text(`  HSN: ${it.hsn || '8517'}${it.gstRate ? ` · GST ${it.gstRate}%` : ''}`, pad, y);
      y += lh * 0.9;
      row(`  ${it.qty} x ${formatCurrency(it.rate)}`, formatCurrency(it.amount), true, fs);
      if (idx < data.items.length - 1) dash();
    });

    dash();
    row('Subtotal', formatCurrency(data.subtotal));
    if (data.discount > 0) row('Discount', `-${formatCurrency(data.discount)}`);
    if ((data.additionalCharges || 0) > 0) row('Other Charges', formatCurrency(data.additionalCharges || 0));
    dash();
    row('GRAND TOTAL', formatCurrency(data.grandTotal), true, fs + 1.4);
    dash();
    row('Received', formatCurrency(data.paidAmount));
    row('Balance', formatCurrency(data.dueAmount), true);

    if (th.showAmountInWords) {
      dash();
      doc.setFont('courier', 'normal');
      doc.setFontSize(fs - 0.6);
      const wLines = doc.splitTextToSize(`In Words: ${numberToIndianWords(data.grandTotal)}`, contentW) as string[];
      wLines.forEach((ln) => {
        doc.text(ln, pad, y);
        y += lh * 0.9;
      });
    }

    if (th.showPaymentDetails) {
      dash();
      row('Mode', data.paymentMode || 'Cash');
      if ((data.cashAmount || 0) > 0) row('Cash', formatCurrency(data.cashAmount || 0));
      if ((data.upiAmount || 0) > 0) row('Wallet/UPI', formatCurrency(data.upiAmount || 0));
      if ((data.cardAmount || 0) > 0) row('Card', formatCurrency(data.cardAmount || 0));
      row('Status', resolvePaymentStatusLabel(data), true);
    }

    if (th.showGstBreakdown && data.gstAmount > 0) {
      const taxableAmt = Math.max(0, data.grandTotal - data.gstAmount);
      const fullRate = taxableAmt > 0 ? Math.round((data.gstAmount / taxableAmt) * 1000) / 10 : 0;
      const halfRate = Math.round((fullRate / 2) * 100) / 100;
      const igstAmt = Math.max(0, data.igstAmount || 0);
      dash();
      row('Taxable Amt', formatCurrency(taxableAmt));
      if (igstAmt > 0) {
        row(`IGST (${fullRate}%)`, formatCurrency(igstAmt));
      } else {
        row(`CGST (${halfRate}%)`, formatCurrency(data.cgstAmount ?? data.gstAmount / 2));
        row(`SGST (${halfRate}%)`, formatCurrency(data.sgstAmount ?? data.gstAmount / 2));
      }
      row('Total Tax', formatCurrency(data.gstAmount), true);
    }

    if (th.showTerms && cfg.termsText) {
      dash();
      doc.setFont('courier', 'normal');
      doc.setFontSize(fs - 0.8);
      const termLines = doc.splitTextToSize(`Terms: ${cfg.termsText}`, contentW) as string[];
      termLines.forEach((ln) => {
        doc.text(ln, pad, y);
        y += lh * 0.85;
      });
    }

    if (th.showSignature) {
      dash();
      wrapCenter(`For ${cfg.businessName}`, false, fs - 0.6);
      y += 7;
      wrapCenter('---------------------', false, fs - 0.6);
      wrapCenter('Authorised Signatory', false, fs - 0.6);
    }

    dash();
    wrapCenter(cfg.thankYouMessage || 'THANK YOU FOR YOUR BUSINESS!', true, fs - 0.3);
    if (cfg.customFooter) wrapCenter(cfg.customFooter, true, fs - 0.4);
    if (th.showFooterContact && cfg.phone) wrapCenter(cfg.phone, false, fs - 0.6);

    return { doc, filename: `${data.invoiceNumber}_Thermal_${wMm}mm.pdf` };
  }

  const isThermal = cfg.paperSize === 'Thermal 80mm' || cfg.paperSize === 'Thermal 58mm';
  const thermalMm = cfg.paperSize === 'Thermal 58mm' ? 58 : 80;
  const format = isThermal
    ? [thermalMm, 210]
    : cfg.paperSize === 'A5'
      ? 'a5'
      : cfg.paperSize === 'Letter'
        ? 'letter'
        : 'a4';
  const isLandscape = getEffectiveOrientation(cfg) === 'landscape';
  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: isThermal ? 'mm' : 'pt',
    format: format as string | number[]
  });
  const [r, g, b] = hexToRgb(cfg.primaryColor);
  const isA5 = cfg.paperSize === 'A5';
  const margin = isThermal ? 4 : isA5 ? 22 : cfg.marginSize === 'compact' ? 26 : cfg.marginSize === 'spacious' ? 48 : 36;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  if (!isThermal && (cfg.borderStyle !== 'none' || cfg.layoutStyle === 'vyapar_grid' || cfg.layoutStyle === 'retail_landscape')) {
    doc.setDrawColor(cfg.borderStyle === 'strong' || cfg.layoutStyle === 'vyapar_grid' ? 25 : 150);
    doc.setLineWidth(cfg.layoutStyle === 'vyapar_grid' || cfg.layoutStyle === 'retail_landscape' ? 1.1 : 0.7);
    doc.rect(margin - 6, margin - 6, pageW - (margin - 6) * 2, pageH - (margin - 6) * 2);
  }

  let y = isThermal ? 10 : margin + 12;
  doc.setTextColor(r, g, b);
  doc.setFontSize(isThermal ? 10.5 : 17);
  doc.text(cfg.businessName, isThermal ? pageW / 2 : margin, y, isThermal ? { align: 'center' } : undefined);
  y += isThermal ? 5 : 16;
  doc.setTextColor(50, 50, 50);
  doc.setFontSize(isThermal ? 7.5 : 9.5);
  if (cfg.address) {
    doc.text(cfg.address, isThermal ? pageW / 2 : margin, y, isThermal ? { align: 'center', maxWidth: pageW - 8 } : { maxWidth: pageW - margin * 2 });
    y += isThermal ? 5 : 14;
  }
  const contact = [cfg.phone ? `Ph: ${cfg.phone}` : '', cfg.gstin ? `GSTIN: ${cfg.gstin}` : ''].filter(Boolean).join(' | ');
  if (contact) {
    doc.text(contact, isThermal ? pageW / 2 : margin, y, isThermal ? { align: 'center' } : undefined);
    y += isThermal ? 6 : 18;
  }
  doc.setTextColor(r, g, b);
  doc.setFontSize(isThermal ? 8.5 : 11.5);
  doc.text(`${cfg.titleLabel} — ${data.invoiceNumber}`, isThermal ? margin : margin, y);
  y += isThermal ? 4.5 : 15;
  doc.setTextColor(60, 60, 60);
  doc.setFontSize(isThermal ? 7.5 : 9.5);
  if (cfg.fields.customerDetails) {
    doc.text(`${data.docType === 'purchase_receipt' ? 'Seller' : 'Customer'}: ${data.partyName} (${data.partyPhone})`, margin, y);
    y += isThermal ? 5 : 14;
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [isThermal ? ['Item', 'Amount'] : ['Item', 'SKU / IMEI', 'Qty', 'Rate', 'Amount']],
    body: data.items.map((it) =>
      isThermal
        ? [it.name, formatCurrency(it.amount)]
        : [it.name, cfg.fields.skuImei ? it.imei || '—' : '—', String(it.qty), formatCurrency(it.rate), formatCurrency(it.amount)]
    ),
    styles: { fontSize: isThermal ? 6.5 : isA5 ? 7.5 : 9, lineColor: [60, 60, 60], lineWidth: cfg.tableStyle === 'grid' || cfg.layoutStyle === 'vyapar_grid' || cfg.layoutStyle === 'retail_landscape' ? 0.6 : 0 },
    headStyles: { fillColor: [r, g, b], lineColor: [40, 40, 40], lineWidth: 0.6 },
    theme: cfg.tableStyle === 'grid' || cfg.layoutStyle === 'vyapar_grid' || cfg.layoutStyle === 'retail_landscape' ? 'grid' : cfg.tableStyle === 'minimal' ? 'plain' : 'striped'
  });

  let fy = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + (isThermal ? 6 : 18);
  doc.setFontSize(isThermal ? 8 : 10);
  doc.setTextColor(r, g, b);
  if (cfg.fields.grandTotal) {
    doc.text(`Grand Total: ${formatCurrency(data.grandTotal)}`, margin, fy);
    fy += isThermal ? 4.5 : 15;
  }
  doc.setTextColor(70, 70, 70);
  doc.setFontSize(isThermal ? 6.5 : 8.5);
  if (cfg.fields.paymentStatus) {
    doc.text(`Status: ${data.paymentStatus} (${data.paymentMode})`, margin, fy);
    fy += isThermal ? 4 : 13;
  }
  if (cfg.termsText) {
    doc.text(`Terms: ${cfg.termsText}`, margin, fy, { maxWidth: pageW - margin * 2 });
    fy += isThermal ? 6 : 18;
  }
  doc.text(cfg.thankYouMessage || 'Thank you!', isThermal ? pageW / 2 : margin, fy, isThermal ? { align: 'center' } : undefined);
  return { doc, filename: `${data.invoiceNumber}_${cfg.paperSize.replace(/\s+/g, '')}.pdf` };
}

export function buildInvoiceSamplePdfBlob(cfg: InvoiceTemplateConfig, data: PrintableInvoiceData): Blob {
  const { doc } = buildInvoiceSampleJsPdf(cfg, data);
  return doc.output('blob');
}

export function downloadInvoiceSamplePdf(cfg: InvoiceTemplateConfig, data: PrintableInvoiceData) {
  const { doc, filename } = buildInvoiceSampleJsPdf(cfg, data);
  doc.save(filename);
}
