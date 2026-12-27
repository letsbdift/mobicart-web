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
  Transaction
} from '../types/models';
import { formatCurrency, formatDate } from './gstAndMath';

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
      name: 'Compact',
      docType,
      builtIn: true,
      updatedAt: 0,
      config: {
        ...base,
        layoutStyle: 'standard',
        primaryColor: '#1E2E42',
        secondaryColor: '#64748B',
        fontFamily: 'mono',
        headerStyle: 'split',
        logoPosition: 'left',
        tableStyle: 'minimal',
        borderStyle: 'light',
        footerStyle: 'minimal',
        marginSize: 'compact',
        sectionSpacing: 'compact',
        paperSize: 'A5',
        fields: { ...base.fields, productImage: false }
      }
    }
  ];

  if (docType === 'sales_invoice') {
    common.push(
      {
        id: 'builtin-vyapar-sales_invoice',
        name: 'Vyapar GST Grid',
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
          tableStyle: 'grid',
          borderStyle: 'strong',
          marginSize: 'compact',
          termsText: 'Goods once sold will not be taken back. Subject to local jurisdiction.',
          thankYouMessage: 'Thank you for shopping with us!'
        }
      },
      {
        id: 'builtin-retail-landscape-sales_invoice',
        name: 'Retail Wide (Landscape)',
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
          tableStyle: 'grid',
          borderStyle: 'light',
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
  partyName: string;
  partyPhone: string;
  partyGstin?: string;
  items: { name: string; imei?: string; qty: number; rate: number; amount: number; imageUrl?: string }[];
  subtotal: number;
  discount: number;
  gstAmount: number;
  gstLabel?: string;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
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
    partyName: 'Rahul Sharma',
    partyPhone: '+91 98765 43210',
    partyGstin: '',
    items: [{ name: 'Apple iPhone 15 Pro (8/256 GB · Natural Titanium)', imei: '356789110001234', qty: 1, rate: 76000, amount: 76000 }],
    subtotal: 76000,
    discount: 1100,
    gstAmount: 1678,
    gstLabel: 'GST (Sec 32(5) Margin Scheme)',
    grandTotal: 74900,
    paidAmount: 74900,
    dueAmount: 0,
    paymentMode: 'Split (Cash+UPI)',
    paymentStatus: 'PAID',
    warrantyDays: 7
  };
}

export function buildInvoiceFromTransaction(txn: Transaction, dev?: PhoneDevice): PrintableInvoiceData {
  const subtotal = (txn.amount || 0) + (txn.discount || 0);
  return {
    docType: 'sales_invoice',
    invoiceNumber: txn.invoiceNumber,
    dateMs: txn.timestamp,
    partyName: txn.partyName || 'Walk-in Customer',
    partyPhone: txn.partyPhone || '-',
    partyGstin: txn.partyGstin || '',
    items: [
      {
        name: dev ? `${dev.brand} ${dev.model}${dev.storage ? ` (${dev.ram ? `${dev.ram}/` : ''}${dev.storage})` : ''}` : txn.itemTitle,
        imei: txn.imei,
        qty: txn.itemCount || 1,
        rate: subtotal,
        amount: subtotal,
        imageUrl: dev?.devicePhotoUrls?.[0]
      }
    ],
    subtotal,
    discount: txn.discount || 0,
    gstAmount: txn.gstAmount || 0,
    gstLabel: txn.gstTreatment === 'margin_scheme' ? 'GST (Sec 32(5) Margin Scheme)' : 'GST (18%)',
    grandTotal: txn.amount || 0,
    paidAmount: txn.paidAmount || 0,
    dueAmount: txn.dueAmount || 0,
    paymentMode: txn.paymentMode || '',
    paymentStatus: txn.paymentStatus || (txn.dueAmount > 0 ? 'DUE' : 'PAID'),
    warrantyDays: txn.warrantyDays
  };
}

function buildVyaparGridHtml(cfg: InvoiceTemplateConfig, data: PrintableInvoiceData): string {
  const totalQty = data.items.reduce((a, it) => a + (it.qty || 1), 0);
  const taxableAmt = Math.max(0, data.grandTotal - data.gstAmount);
  const halfGst = data.gstAmount / 2;
  const gstPct = taxableAmt > 0 && data.gstAmount > 0 ? Math.round((data.gstAmount / taxableAmt) * 1000) / 10 : 0;
  const halfRate = gstPct / 2;
  const stateLabel = cfg.stateCode ? `${cfg.stateCode} (Karnataka)` : '29 (Karnataka)';
  const logoHtml = cfg.logoUrl
    ? `<img src="${escapeHtml(cfg.logoUrl)}" style="width:54px;height:54px;object-fit:contain;border:1px solid #d4d4d4;" />`
    : `<div style="width:54px;height:54px;border:1px solid #999;display:flex;align-items:center;justify-content:center;font-size:9px;color:#666;">LOGO</div>`;

  return `<!doctype html><html><head><meta charset="utf-8" /><title>${escapeHtml(data.invoiceNumber)} - Tax Invoice</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; margin: 0; font-size: 11px; }
    h1 { text-align: center; font-size: 18px; margin: 0 0 8px; letter-spacing: 0.4px; }
    .grid { width: 100%; border-collapse: collapse; }
    .grid th, .grid td { border: 1px solid #222; padding: 5px 6px; vertical-align: top; }
    .gray { background: #ebebeb; font-weight: 700; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .center { text-align: center; }
    .b { font-weight: 700; }
    .sm { font-size: 9.5px; }
    .xs { font-size: 8.5px; color: #333; }
    .items-body td { height: 280px; }
    .stamp { width: 72px; height: 72px; border: 1.5px dashed #777; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 8.5px; color: #666; }
  </style></head><body>
  <h1>${escapeHtml(cfg.titleLabel || 'Tax Invoice')}</h1>
  <table class="grid">
    <tr>
      <td style="width:58%;" rowspan="2">
        <div style="display:flex;gap:10px;align-items:flex-start;">
          ${logoHtml}
          <div style="line-height:1.4;">
            <div class="b" style="font-size:14px;text-transform:uppercase;">${escapeHtml(cfg.businessName)}</div>
            ${cfg.address ? `<div class="sm">${escapeHtml(cfg.address)}</div>` : ''}
            ${cfg.phone ? `<div class="sm"><strong>Phone No.:</strong> ${escapeHtml(cfg.phone)}</div>` : ''}
            ${cfg.email ? `<div class="sm"><strong>Email:</strong> ${escapeHtml(cfg.email)}</div>` : ''}
            ${cfg.gstin ? `<div class="sm"><strong>GSTIN:</strong> ${escapeHtml(cfg.gstin)}</div>` : ''}
            <div class="sm"><strong>State:</strong> ${escapeHtml(stateLabel)}</div>
          </div>
        </div>
      </td>
      <td style="width:21%;">
        <div class="xs">Invoice No</div>
        <div class="b" style="margin-top:3px;">${escapeHtml(data.invoiceNumber)}</div>
      </td>
      <td style="width:21%;">
        <div class="xs">Date</div>
        <div class="b" style="margin-top:3px;">${escapeHtml(formatDate(data.dateMs))}</div>
      </td>
    </tr>
    <tr>
      <td colspan="2" class="sm">
        <div><strong>Place of Supply:</strong> ${escapeHtml(stateLabel)}</div>
        ${cfg.termsText ? `<div class="xs" style="margin-top:4px;">${escapeHtml(cfg.termsText)}</div>` : ''}
      </td>
    </tr>
    <tr>
      <td colspan="3">
        <div class="xs b" style="text-transform:uppercase;">Bill To</div>
        <div class="b" style="font-size:12px;margin-top:2px;">${escapeHtml(data.partyName)}</div>
        <div class="sm">Contact No.: ${escapeHtml(data.partyPhone || '-')} ${data.partyGstin ? ` &nbsp;|&nbsp; GSTIN: ${escapeHtml(data.partyGstin)}` : ''}</div>
      </td>
    </tr>
  </table>

  <table class="grid" style="margin-top:-1px;">
    <thead>
      <tr class="gray sm">
        <th style="width:4%;">#</th>
        <th style="width:34%;">Item Name</th>
        <th style="width:9%;">HSN/SAC</th>
        <th style="width:7%;">Qty</th>
        <th style="width:6%;">Unit</th>
        <th style="width:12%;" class="num">Price/ Unit</th>
        <th style="width:14%;" class="num">GST</th>
        <th style="width:14%;" class="num">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${data.items
        .map(
          (it, idx) => `<tr class="sm">
            <td class="center">${idx + 1}</td>
            <td>
              <div class="b">${escapeHtml(it.name)}</div>
              ${it.imei ? `<div class="xs" style="font-family:monospace;">IMEI/Serial: ${escapeHtml(it.imei)}</div>` : ''}
            </td>
            <td class="center">8517</td>
            <td class="center">${it.qty}</td>
            <td class="center">PCS</td>
            <td class="num">${escapeHtml(formatCurrency(it.rate))}</td>
            <td class="num">${escapeHtml(formatCurrency(data.items.length === 1 ? data.gstAmount : 0))}<br/><span class="xs">(${gstPct}%)</span></td>
            <td class="num b">${escapeHtml(formatCurrency(it.amount))}</td>
          </tr>`
        )
        .join('')}
      <tr class="items-body"><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
      <tr class="gray sm">
        <td colspan="3" class="num">Total</td>
        <td class="center">${totalQty}</td>
        <td></td>
        <td></td>
        <td class="num">${escapeHtml(formatCurrency(data.gstAmount))}</td>
        <td class="num">${escapeHtml(formatCurrency(data.grandTotal))}</td>
      </tr>
    </tbody>
  </table>

  <table class="grid" style="margin-top:-1px;">
    <tr>
      <td style="width:58%;padding:0;">
        <div style="padding:6px 8px;border-bottom:1px solid #222;">
          <div class="xs b">Invoice Amount in Words</div>
          <div class="sm b" style="margin-top:2px;">${escapeHtml(numberToIndianWords(data.grandTotal))}</div>
        </div>
        <div style="padding:6px 8px;">
          <div class="xs b">Payment mode</div>
          <div class="sm" style="margin-top:2px;">${escapeHtml(data.paymentMode || 'Cash')} &nbsp;|&nbsp; Status: <strong>${escapeHtml(data.paymentStatus)}</strong></div>
        </div>
      </td>
      <td style="width:42%;padding:0;">
        <table style="width:100%;border-collapse:collapse;" class="sm">
          <tr><td style="border:0;border-bottom:1px solid #ccc;">Sub Total</td><td style="border:0;border-bottom:1px solid #ccc;" class="num">${escapeHtml(formatCurrency(data.subtotal))}</td></tr>
          ${data.discount > 0 ? `<tr><td style="border:0;border-bottom:1px solid #ccc;">Discount</td><td style="border:0;border-bottom:1px solid #ccc;" class="num">-${escapeHtml(formatCurrency(data.discount))}</td></tr>` : ''}
          <tr class="gray"><td style="border:0;border-bottom:1px solid #222;">Total</td><td style="border:0;border-bottom:1px solid #222;" class="num b">${escapeHtml(formatCurrency(data.grandTotal))}</td></tr>
          <tr><td style="border:0;border-bottom:1px solid #ccc;">Received</td><td style="border:0;border-bottom:1px solid #ccc;" class="num">${escapeHtml(formatCurrency(data.paidAmount))}</td></tr>
          <tr><td style="border:0;">Balance</td><td style="border:0;" class="num b">${escapeHtml(formatCurrency(data.dueAmount))}</td></tr>
        </table>
      </td>
    </tr>
  </table>

  <table class="grid" style="margin-top:-1px;">
    <tr>
      <td style="width:62%;padding:0;">
        <table style="width:100%;border-collapse:collapse;" class="sm">
          <thead>
            <tr class="gray center">
              <th rowspan="2" style="border-top:0;border-left:0;">HSN/ SAC</th>
              <th rowspan="2" style="border-top:0;">Taxable Amount</th>
              <th colspan="2" style="border-top:0;">CGST</th>
              <th colspan="2" style="border-top:0;">SGST</th>
              <th rowspan="2" style="border-top:0;border-right:0;">Total Tax Amount</th>
            </tr>
            <tr class="gray center xs">
              <th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr class="center">
              <td style="border-left:0;">8517</td>
              <td class="num">${escapeHtml(formatCurrency(taxableAmt))}</td>
              <td>${halfRate}%</td>
              <td class="num">${escapeHtml(formatCurrency(halfGst))}</td>
              <td>${halfRate}%</td>
              <td class="num">${escapeHtml(formatCurrency(halfGst))}</td>
              <td class="num b" style="border-right:0;">${escapeHtml(formatCurrency(data.gstAmount))}</td>
            </tr>
            <tr class="gray center">
              <td style="border-left:0;border-bottom:0;">Total</td>
              <td class="num" style="border-bottom:0;">${escapeHtml(formatCurrency(taxableAmt))}</td>
              <td style="border-bottom:0;"></td>
              <td class="num" style="border-bottom:0;">${escapeHtml(formatCurrency(halfGst))}</td>
              <td style="border-bottom:0;"></td>
              <td class="num" style="border-bottom:0;">${escapeHtml(formatCurrency(halfGst))}</td>
              <td class="num" style="border-right:0;border-bottom:0;">${escapeHtml(formatCurrency(data.gstAmount))}</td>
            </tr>
          </tbody>
        </table>
      </td>
      <td style="width:38%;text-align:center;">
        <div class="xs b">For ${escapeHtml(cfg.businessName)}</div>
        <div style="margin:6px 0;display:flex;align-items:center;justify-content:center;gap:12px;">
          ${cfg.sealUrl ? `<img src="${escapeHtml(cfg.sealUrl)}" style="height:56px;width:56px;object-fit:contain;" />` : `<div class="stamp">STAMP</div>`}
          ${cfg.signatureUrl ? `<img src="${escapeHtml(cfg.signatureUrl)}" style="height:40px;max-width:95px;object-fit:contain;" />` : ''}
        </div>
        <div class="xs b" style="border-top:1px solid #999;padding-top:3px;display:inline-block;min-width:130px;">Authorized Signatory</div>
      </td>
    </tr>
  </table>
  <div class="center xs" style="margin-top:8px;">${escapeHtml(cfg.thankYouMessage)} ${cfg.customFooter ? `• ${escapeHtml(cfg.customFooter)}` : ''}</div>
  </body></html>`;
}

function buildRetailLandscapeHtml(cfg: InvoiceTemplateConfig, data: PrintableInvoiceData): string {
  const taxableAmt = Math.max(0, data.grandTotal - data.gstAmount);
  const halfGst = data.gstAmount / 2;
  const gstPct = taxableAmt > 0 && data.gstAmount > 0 ? Math.round((data.gstAmount / taxableAmt) * 1000) / 10 : 0;
  const halfPct = gstPct / 2;
  const roundedTotal = Math.round(data.grandTotal);
  const roundOff = roundedTotal - data.grandTotal;
  const stateLabel = cfg.stateCode ? `${cfg.stateCode} (Karnataka)` : 'Karnataka 29';
  const dateTimeStr = new Date(data.dateMs).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });

  return `<!doctype html><html><head><meta charset="utf-8" /><title>${escapeHtml(data.invoiceNumber)} - Retail Tax Invoice</title>
  <style>
    @page { size: A4 landscape; margin: 8mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; background: #fff; margin: 0; font-size: 10px; }
    .box { border: 1px solid #9ca3af; padding: 6px 8px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #9ca3af; padding: 4px 5px; }
    .hdr-tbl td { border: 0; padding: 1px 3px; font-size: 9px; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .b { font-weight: 700; }
    .badge { display: inline-block; border: 1px solid #333; padding: 1px 5px; font-size: 7.5px; font-weight: 700; border-radius: 3px; margin-right: 3px; }
  </style></head><body>
  <div class="box" style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
    <div style="width:20%;">
      ${cfg.logoUrl ? `<img src="${escapeHtml(cfg.logoUrl)}" style="max-height:42px;max-width:130px;object-fit:contain;" />` : `<div style="font-size:13px;font-weight:900;letter-spacing:0.3px;">${escapeHtml(cfg.businessName)}</div>`}
      <div style="margin-top:4px;"><span class="badge">ELECTRONICS</span><span class="badge" style="background:#111;color:#fff;">MOBILES</span></div>
    </div>
    <div style="flex:1;text-align:center;">
      <div style="font-size:15px;font-weight:900;text-transform:uppercase;">${escapeHtml(cfg.businessName)}</div>
      ${cfg.address ? `<div style="font-size:9px;color:#333;margin-top:2px;">${escapeHtml(cfg.address)}</div>` : ''}
      <div style="font-size:8.5px;color:#444;margin-top:2px;">
        ${[cfg.phone ? `Helpline: ${cfg.phone}` : '', cfg.website ? `Web: ${cfg.website}` : '', cfg.email ? `Email: ${cfg.email}` : ''].filter(Boolean).join('  |  ')}
      </div>
    </div>
    <div style="width:31%;border-left:1px solid #d1d5db;padding-left:8px;">
      <div style="font-size:12px;font-weight:900;text-align:right;margin-bottom:3px;">${escapeHtml(cfg.titleLabel || 'TAX INVOICE')}</div>
      <table class="hdr-tbl">
        <tr><td class="b">GSTIN No:</td><td>${escapeHtml(cfg.gstin || '-')}</td></tr>
        ${cfg.cinNo ? `<tr><td class="b">CIN No:</td><td>${escapeHtml(cfg.cinNo)}</td></tr>` : ''}
        <tr><td class="b">State Code:</td><td>${escapeHtml(stateLabel)}</td></tr>
        <tr><td class="b">Invoice No:</td><td class="b">${escapeHtml(data.invoiceNumber)}</td></tr>
        <tr><td class="b">Date &amp; Time:</td><td>${escapeHtml(dateTimeStr)}</td></tr>
        <tr><td class="b">Branch:</td><td>${escapeHtml(cfg.businessName)}</td></tr>
        <tr><td class="b">Ref No:</td><td>${escapeHtml(data.paymentMode || '-')}</td></tr>
      </table>
    </div>
  </div>

  <div style="display:flex;border:1px solid #9ca3af;border-top:0;">
    <div style="width:50%;padding:6px 8px;border-right:1px solid #9ca3af;font-size:9.5px;">
      <div class="b" style="margin-bottom:2px;">Bill Address</div>
      <div class="b">${escapeHtml(data.partyName)}</div>
      <div>Phone: ${escapeHtml(data.partyPhone || '-')} ${data.partyGstin ? ` | GSTIN: ${escapeHtml(data.partyGstin)}` : ''}</div>
      <div>Place of Supply: ${escapeHtml(stateLabel)}</div>
    </div>
    <div style="width:50%;padding:6px 8px;font-size:9.5px;">
      <div class="b" style="margin-bottom:2px;">Ship To Address</div>
      <div class="b">${escapeHtml(data.partyName)}</div>
      <div>Phone: ${escapeHtml(data.partyPhone || '-')}</div>
    </div>
  </div>

  <table style="margin-top:6px;">
    <thead>
      <tr style="background:#f3f4f6;font-size:9px;">
        <th style="width:4%;">Sl.</th>
        <th style="width:31%;">Item Name</th>
        <th style="width:7%;">HSN</th>
        <th style="width:5%;">Qty</th>
        <th style="width:9%;" class="num">Price</th>
        <th style="width:9%;" class="num">Total</th>
        <th style="width:6%;" class="num">GST %</th>
        <th style="width:9%;" class="num">SGST</th>
        <th style="width:9%;" class="num">CGST</th>
        <th style="width:11%;" class="num">Total</th>
      </tr>
    </thead>
    <tbody>
      ${data.items
        .map((it, idx) => {
          const itemTaxable = Math.max(0, it.amount - (data.items.length === 1 ? data.gstAmount : 0));
          return `<tr style="font-size:9.5px;">
            <td style="text-align:center;">${idx + 1}</td>
            <td>
              <div class="b">${escapeHtml(it.name)}</div>
              ${it.imei ? `<div style="font-family:monospace;font-size:8.5px;color:#444;">IMEI / S.No: ${escapeHtml(it.imei)}</div>` : ''}
            </td>
            <td style="text-align:center;">8517</td>
            <td style="text-align:center;">${it.qty}</td>
            <td class="num">${escapeHtml(formatCurrency(itemTaxable / (it.qty || 1)))}</td>
            <td class="num">${escapeHtml(formatCurrency(itemTaxable))}</td>
            <td class="num">${gstPct}%</td>
            <td class="num">${escapeHtml(formatCurrency(halfGst))}<br/><span style="font-size:7.5px;color:#555;">(${halfPct}%)</span></td>
            <td class="num">${escapeHtml(formatCurrency(halfGst))}<br/><span style="font-size:7.5px;color:#555;">(${halfPct}%)</span></td>
            <td class="num b">${escapeHtml(formatCurrency(it.amount))}</td>
          </tr>`;
        })
        .join('')}
    </tbody>
  </table>

  <div style="display:flex;justify-content:space-between;align-items:center;border:1px solid #9ca3af;border-top:0;background:#f9fafb;padding:5px 8px;font-size:9.5px;">
    <div><strong>Taxable Amt:</strong> ${escapeHtml(formatCurrency(taxableAmt))}</div>
    <div><strong>SGST Amt:</strong> ${escapeHtml(formatCurrency(halfGst))}</div>
    <div><strong>CGST Amt:</strong> ${escapeHtml(formatCurrency(halfGst))}</div>
    <div><strong>Total GST:</strong> ${escapeHtml(formatCurrency(data.gstAmount))}</div>
    <div><strong>Round Off:</strong> ${roundOff >= 0 ? '+' : ''}${roundOff.toFixed(2)}</div>
    <div style="font-size:12px;font-weight:900;">Total: ${escapeHtml(formatCurrency(roundedTotal))}</div>
  </div>

  <div style="display:flex;justify-content:space-between;gap:10px;margin-top:6px;">
    <div class="box" style="width:55%;font-size:9.5px;">
      <div class="b">Payment Breakdown</div>
      <div>Mode: ${escapeHtml(data.paymentMode)} &nbsp;|&nbsp; Paid: <strong>${escapeHtml(formatCurrency(data.paidAmount))}</strong> &nbsp;|&nbsp; Due: <strong>${escapeHtml(formatCurrency(data.dueAmount))}</strong></div>
      <div style="margin-top:3px;font-size:8.5px;color:#444;">In Words: <strong>${escapeHtml(numberToIndianWords(roundedTotal))}</strong></div>
    </div>
    <div class="box" style="width:45%;font-size:9px;text-align:right;">
      <div class="b">${escapeHtml(cfg.businessName)}</div>
      <div>${escapeHtml(cfg.address)}</div>
      <div>GSTIN: ${escapeHtml(cfg.gstin || '-')}</div>
    </div>
  </div>

  <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:14px;font-size:9px;">
    <div style="width:55%;color:#333;">
      <div class="b">Terms &amp; Conditions:</div>
      <div>${escapeHtml(cfg.termsText || 'Goods once sold cannot be taken back or exchanged. Subject to local jurisdiction.')}</div>
    </div>
    <div style="width:42%;text-align:right;">
      <div style="font-size:8px;color:#666;">Page 1 of 1</div>
      <div class="b" style="margin-bottom:18px;">For ${escapeHtml(cfg.businessName)}</div>
      <div style="display:flex;justify-content:space-between;gap:14px;align-items:flex-end;">
        <span style="border-top:1px solid #666;padding-top:2px;flex:1;text-align:center;">Customer&apos;s Signature</span>
        <span style="border-top:1px solid #666;padding-top:2px;flex:1;text-align:center;">
          ${cfg.signatureUrl ? `<img src="${escapeHtml(cfg.signatureUrl)}" style="height:26px;display:block;margin:0 auto 2px;" />` : ''}
          Authorised Signatory
        </span>
      </div>
    </div>
  </div>
  </body></html>`;
}

export function printInvoiceFromTemplate(cfg: InvoiceTemplateConfig, data: PrintableInvoiceData) {
  const isThermal = cfg.paperSize === 'Thermal 80mm' || cfg.paperSize === 'Thermal 58mm';
  const customHtml =
    cfg.layoutStyle === 'vyapar_grid'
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
  const thermalMm = cfg.paperSize === 'Thermal 58mm' ? 58 : 80;
  const pageSizeCss =
    cfg.paperSize === 'A5'
      ? 'A5'
      : cfg.paperSize === 'Letter'
        ? 'Letter'
        : isThermal
          ? `${thermalMm}mm auto`
          : 'A4';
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
      table.grid td, table.grid th { border: 1px solid #d4d4d4; }
      table.minimal td { border-bottom: 1px solid #e5e5e5; }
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

export function downloadInvoiceSamplePdf(cfg: InvoiceTemplateConfig, data: PrintableInvoiceData) {
  const isThermal = cfg.paperSize === 'Thermal 80mm' || cfg.paperSize === 'Thermal 58mm';
  const thermalMm = cfg.paperSize === 'Thermal 58mm' ? 58 : 80;
  const format = isThermal
    ? [thermalMm, 210]
    : cfg.paperSize === 'A5'
      ? 'a5'
      : cfg.paperSize === 'Letter'
        ? 'letter'
        : 'a4';
  const isLandscape = cfg.layoutStyle === 'retail_landscape';
  const doc = new jsPDF({
    orientation: isLandscape ? 'landscape' : 'portrait',
    unit: isThermal ? 'mm' : 'pt',
    format: format as string | number[]
  });
  const [r, g, b] = hexToRgb(cfg.primaryColor);
  const margin = isThermal ? 4 : cfg.marginSize === 'compact' ? 28 : cfg.marginSize === 'spacious' ? 52 : 40;
  const pageW = doc.internal.pageSize.getWidth();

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
    styles: { fontSize: isThermal ? 6.5 : 9 },
    headStyles: { fillColor: [r, g, b] },
    theme: cfg.tableStyle === 'grid' ? 'grid' : cfg.tableStyle === 'minimal' ? 'plain' : 'striped'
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
  doc.save(`${data.invoiceNumber}_${cfg.paperSize.replace(/\s+/g, '')}.pdf`);
}
