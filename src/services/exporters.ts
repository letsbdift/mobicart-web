import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PhoneDevice, RepairTicket, ShopConfig, Transaction } from '../types/models';
import { STANDARD_STOCK_HEADERS, toStandardStockRecord } from '../data/standardStockSchema';
import { formatCurrency, formatDate } from './gstAndMath';
import {
  buildInvoiceFromTransaction,
  buildInvoiceSamplePdfBlob,
  downloadInvoiceSamplePdf,
  printInvoiceFromTemplate,
  resolveInvoiceTemplate
} from './invoiceTemplates';

/**
 * Exact 5-column Ready Stock Excel (.xlsx) export matching Android parity:
 * IMEI Number | Model Name | Storage | RAM | Selling Price
 */
export function exportReadyStockXlsx(devices: PhoneDevice[], filename = 'MobiCart_Ready_Stock.xlsx') {
  const rows = devices.map((d) => ({
    'IMEI Number': d.imei,
    'Model Name': `${d.brand} ${d.model}`.trim(),
    Storage: d.storage,
    RAM: d.ram,
    'Selling Price': Math.round(d.targetSellPrice || 0)
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 18 }, { wch: 24 }, { wch: 12 }, { wch: 10 }, { wch: 15 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ReadyStock');
  XLSX.writeFile(wb, filename);
}

/**
 * Standard 18-column Stock CSV export matching Bulk Import & DB format:
 * IMEI1 | IMEI2 | DefaultLocation | Brand | Model | RAM | Storage | Color |
 * Grade | Status | BuyingPrice | SellingPrice | WholesalePrice |
 * BatteryHealthPercent | CompanyWarranty | SellerName | SellerPhone | Notes
 */
export function exportStockStandardCsv(
  devices: PhoneDevice[],
  filename = `MobiCart_Stock_${new Date().toISOString().slice(0, 10)}.csv`,
  resolveBranchName?: (branchId: string) => string
) {
  const escCsv = (val: unknown) => {
    const s = String(val ?? '');
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [STANDARD_STOCK_HEADERS.join(',')];
  devices.forEach((d) => {
    const loc = resolveBranchName ? resolveBranchName(d.branchId) : d.DefaultLocation || d.branchId;
    const rec = toStandardStockRecord(d, loc);
    lines.push(STANDARD_STOCK_HEADERS.map((h) => escCsv(rec[h])).join(','));
  });
  const blob = new Blob(['\uFEFF' + lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function exportReadyStockPdf(devices: PhoneDevice[], shop: ShopConfig) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(15);
  doc.text(`${shop.shopName || 'M K COMMUNICATION'} — Ready to Sell Stock`, 40, 42);
  doc.setFontSize(9);
  doc.text(`Generated ${new Date().toLocaleString('en-IN')} | Units: ${devices.length}`, 40, 58);

  autoTable(doc, {
    startY: 72,
    head: [['IMEI Number', 'Model Name', 'Storage', 'RAM', 'Selling Price']],
    body: devices.map((d) => [
      d.imei,
      `${d.brand} ${d.model}`.trim(),
      d.storage,
      d.ram,
      formatCurrency(d.targetSellPrice)
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [19, 78, 53] }
  });
  doc.save(`Ready_Stock_${Date.now()}.pdf`);
}

function buildSaleInvoiceJsPdf(
  txn: Transaction,
  dev: PhoneDevice | undefined,
  shop: ShopConfig,
  isThermal80mm = false
): { doc: jsPDF; filename: string } | null {
  if (shop.invoiceStudio) {
    return null;
  }
  const d = shop.invoiceDesign || {};
  const thermalMm = d.thermalWidthMm === 58 ? 58 : 80;
  const accentHex = d.accentColor || '#171717';
  const hexToRgb = (hex: string): [number, number, number] => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return [23, 23, 23];
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0
    ];
  };
  const showGstin = d.showGstin !== false;
  const showAddress = d.showAddress !== false;
  const showPhone = d.showPhone !== false;
  const showImei = d.showImei !== false;
  const showWarranty = d.showWarranty !== false;
  const showTerms = d.showTerms !== false;
  const showSig = d.showSignatureBox !== false;
  const titleLabel = d.titleLabel || 'TAX / RETAIL INVOICE';

  const doc = isThermal80mm
    ? new jsPDF({ orientation: 'portrait', unit: 'mm', format: [thermalMm, 210] })
    : new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  const shopTitle = shop.shopName || 'M K COMMUNICATION';
  if (isThermal80mm) {
    const centerX = thermalMm / 2;
    let y = 10;
    doc.setFontSize(thermalMm === 58 ? 9.5 : 11);
    doc.text(shopTitle, centerX, y, { align: 'center' });
    y += 5;
    doc.setFontSize(7.5);
    if (d.headerNote) {
      doc.text(d.headerNote, centerX, y, { align: 'center' });
      y += 4;
    }
    if (showGstin && shop.gstin) {
      doc.text(`GSTIN: ${shop.gstin}`, centerX, y, { align: 'center' });
      y += 4;
    }
    doc.text(`Invoice: ${txn.invoiceNumber} | ${formatDate(txn.timestamp)}`, 4, y);
    y += 5;
    doc.text(`Customer: ${txn.partyName} (${txn.partyPhone})`, 4, y);
    y += 5;
    doc.text(`Model: ${txn.itemTitle}`, 4, y);
    y += 4;
    doc.text(`Specs: ${dev?.ram || '-'} / ${dev?.storage || '-'}`, 4, y);
    y += 4;
    if (showImei) {
      doc.text(`IMEI: ${txn.imei}`, 4, y);
      y += 5;
    }
    doc.text(`Selling Price: ${formatCurrency(txn.amount)}`, 4, y);
    y += 4;
    doc.text(`Mode: ${txn.paymentMode} | Paid: ${formatCurrency(txn.paidAmount)}`, 4, y);
    y += 4;
    if (txn.dueAmount > 0) {
      doc.text(`Balance Due: ${formatCurrency(txn.dueAmount)}`, 4, y);
      y += 4;
    }
    if (showWarranty) {
      doc.text(`Warranty: ${txn.warrantyDays} Days`, 4, y);
      y += 6;
    }
    doc.text(shop.invoiceFooter || 'Thank you!', centerX, y, { align: 'center' });
    return { doc, filename: `${txn.invoiceNumber}_${thermalMm}mm.pdf` };
  }

  doc.setFontSize(18);
  doc.setTextColor(...hexToRgb(accentHex));
  doc.text(shopTitle, 40, 44);
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  let headerY = 60;
  if (d.headerNote) {
    doc.text(d.headerNote, 40, headerY);
    headerY += 13;
  }
  const addrLine = [showAddress ? shop.address : '', showPhone && shop.phone ? `Ph: ${shop.phone}` : '']
    .filter(Boolean)
    .join(' | ');
  if (addrLine) {
    doc.text(addrLine, 40, headerY);
    headerY += 14;
  }
  if (showGstin && (shop.gstin || txn.gstNumber)) {
    doc.text(`GSTIN: ${txn.gstNumber || shop.gstin}`, 40, headerY);
    headerY += 14;
  }
  doc.setFontSize(12);
  doc.text(`${titleLabel}: ${txn.invoiceNumber}`, 40, Math.max(headerY + 12, 100));
  doc.setFontSize(10);
  doc.text(
    `Date: ${formatDate(txn.timestamp)}${showWarranty ? `   |   Warranty: ${txn.warrantyDays} Days` : ''}`,
    40,
    Math.max(headerY + 28, 116)
  );

  const headRow = showImei
    ? ['Customer Name', 'Mobile Number', 'IMEI Number', 'Model Name', 'Storage', 'RAM', 'Selling Price']
    : ['Customer Name', 'Mobile Number', 'Model Name', 'Storage', 'RAM', 'Selling Price'];
  const bodyRow = showImei
    ? [
        txn.partyName,
        txn.partyPhone || '-',
        txn.imei,
        dev ? `${dev.brand} ${dev.model}` : txn.itemTitle,
        dev?.storage || '-',
        dev?.ram || '-',
        formatCurrency(txn.amount)
      ]
    : [
        txn.partyName,
        txn.partyPhone || '-',
        dev ? `${dev.brand} ${dev.model}` : txn.itemTitle,
        dev?.storage || '-',
        dev?.ram || '-',
        formatCurrency(txn.amount)
      ];

  autoTable(doc, {
    startY: Math.max(headerY + 44, 132),
    head: [headRow],
    body: [bodyRow],
    styles: { fontSize: 9 },
    headStyles: { fillColor: hexToRgb(accentHex) }
  });

  let finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
  doc.setFontSize(10);
  doc.text(`Payment Mode: ${txn.paymentMode}   |   Paid: ${formatCurrency(txn.paidAmount)}   |   Due: ${formatCurrency(txn.dueAmount)}`, 40, finalY);
  if (txn.gstAmount) {
    finalY += 16;
    doc.text(
      `GST (${txn.gstTreatment === 'margin_scheme' ? 'Sec 32(5) Margin Scheme' : 'Standard 18%'}): ${formatCurrency(txn.gstAmount)}`,
      40,
      finalY
    );
  }
  if (showTerms && d.termsText) {
    finalY += 20;
    doc.setFontSize(8.5);
    doc.text(`Terms: ${d.termsText}`, 40, finalY, { maxWidth: 515 });
    finalY += 16;
  }
  if (showSig) {
    finalY += 32;
    doc.setFontSize(9);
    doc.text('Customer Signature', 40, finalY);
    doc.text('Authorized Signatory', 450, finalY);
  }
  doc.setFontSize(9);
  doc.text(shop.invoiceFooter || 'Thank you for your business!', 40, finalY + 26);
  return { doc, filename: `${txn.invoiceNumber}_A4.pdf` };
}

export function buildSaleInvoicePdfBlob(
  txn: Transaction,
  dev: PhoneDevice | undefined,
  shop: ShopConfig,
  isThermal80mm = false
): Blob {
  if (shop.invoiceStudio) {
    const tpl = resolveInvoiceTemplate(shop, 'sales_invoice', txn.branchId || dev?.branchId);
    const effective = isThermal80mm ? { ...tpl, paperSize: 'Thermal 80mm' as const } : tpl;
    return buildInvoiceSamplePdfBlob(effective, buildInvoiceFromTransaction(txn, dev));
  }
  const built = buildSaleInvoiceJsPdf(txn, dev, shop, isThermal80mm);
  if (!built) {
    const fallback = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    return fallback.output('blob');
  }
  return built.doc.output('blob');
}

export function exportSaleInvoicePdf(
  txn: Transaction,
  dev: PhoneDevice | undefined,
  shop: ShopConfig,
  isThermal80mm = false
) {
  if (shop.invoiceStudio) {
    const tpl = resolveInvoiceTemplate(shop, 'sales_invoice', txn.branchId || dev?.branchId);
    const effective = isThermal80mm ? { ...tpl, paperSize: 'Thermal 80mm' as const } : tpl;
    downloadInvoiceSamplePdf(effective, buildInvoiceFromTransaction(txn, dev));
    return;
  }
  const built = buildSaleInvoiceJsPdf(txn, dev, shop, isThermal80mm);
  if (built) built.doc.save(built.filename);
}

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function printSaleInvoiceDirectly(
  txn: Transaction,
  dev: PhoneDevice | undefined,
  shop: ShopConfig,
  isThermal80mm = false
) {
  if (shop.invoiceStudio) {
    const tpl = resolveInvoiceTemplate(shop, 'sales_invoice', txn.branchId || dev?.branchId);
    const effective = isThermal80mm ? { ...tpl, paperSize: 'Thermal 80mm' as const } : tpl;
    printInvoiceFromTemplate(effective, buildInvoiceFromTransaction(txn, dev));
    return;
  }
  const d = shop.invoiceDesign || {};
  const thermalMm = d.thermalWidthMm === 58 ? 58 : 80;
  const bodyMm = thermalMm === 58 ? 50 : 72;
  const accentColor = d.accentColor || '#171717';
  const titleLabel = d.titleLabel || 'RETAIL / TAX INVOICE';
  const showGstin = d.showGstin !== false;
  const showAddress = d.showAddress !== false;
  const showPhone = d.showPhone !== false;
  const showImei = d.showImei !== false;
  const showWarranty = d.showWarranty !== false;
  const showTerms = d.showTerms !== false;
  const showSig = d.showSignatureBox !== false;

  const shopTitle = shop.shopName || 'M K COMMUNICATION';
  const modelLabel = dev ? `${dev.brand} ${dev.model}` : txn.itemTitle;
  const gstLine =
    txn.gstAmount && txn.gstAmount > 0
      ? `GST (${txn.gstTreatment === 'margin_scheme' ? 'Sec 32(5) Margin Scheme' : 'Standard 18%'}): ${formatCurrency(txn.gstAmount)}`
      : '';

  const html = isThermal80mm
    ? `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(txn.invoiceNumber)} - Receipt</title>
<style>
  @page { size: ${thermalMm}mm auto; margin: 4mm; }
  body { font-family: monospace, sans-serif; width: ${bodyMm}mm; margin: 0 auto; font-size: ${thermalMm === 58 ? '9.5px' : '11px'}; color: #000; }
  h2 { margin: 0 0 4px; font-size: ${thermalMm === 58 ? '12px' : '14px'}; text-align: center; }
  .center { text-align: center; }
  .hr { border-top: 1px dashed #000; margin: 6px 0; }
  .row { display: flex; justify-content: space-between; gap: 6px; margin: 2px 0; }
  .bold { font-weight: bold; }
</style>
</head>
<body>
  <h2>${escapeHtml(shopTitle)}</h2>
  ${d.headerNote ? `<div class="center">${escapeHtml(d.headerNote)}</div>` : ''}
  ${showAddress && shop.address ? `<div class="center">${escapeHtml(shop.address)}</div>` : ''}
  ${showPhone && shop.phone ? `<div class="center">Ph: ${escapeHtml(shop.phone)}</div>` : ''}
  ${showGstin && (shop.gstin || txn.gstNumber) ? `<div class="center">GSTIN: ${escapeHtml(txn.gstNumber || shop.gstin)}</div>` : ''}
  <div class="hr"></div>
  <div class="row"><span>Invoice:</span><span class="bold">${escapeHtml(txn.invoiceNumber)}</span></div>
  <div class="row"><span>Date:</span><span>${escapeHtml(formatDate(txn.timestamp))}</span></div>
  <div class="row"><span>Customer:</span><span>${escapeHtml(txn.partyName)}</span></div>
  <div class="row"><span>Phone:</span><span>${escapeHtml(txn.partyPhone || '-')}</span></div>
  <div class="hr"></div>
  <div class="bold">${escapeHtml(modelLabel)}</div>
  <div>Specs: ${escapeHtml(dev?.ram || '-')} / ${escapeHtml(dev?.storage || '-')}</div>
  ${showImei ? `<div>IMEI: ${escapeHtml(txn.imei || '-')}</div>` : ''}
  <div class="hr"></div>
  <div class="row bold"><span>Total Payable:</span><span>${escapeHtml(formatCurrency(txn.amount))}</span></div>
  <div class="row"><span>Mode / Paid:</span><span>${escapeHtml(txn.paymentMode)} (${escapeHtml(formatCurrency(txn.paidAmount))})</span></div>
  ${txn.dueAmount > 0 ? `<div class="row bold"><span>Balance Due:</span><span>${escapeHtml(formatCurrency(txn.dueAmount))}</span></div>` : ''}
  ${gstLine ? `<div>${escapeHtml(gstLine)}</div>` : ''}
  ${showWarranty ? `<div>Warranty: ${txn.warrantyDays} Days</div>` : ''}
  ${showTerms && d.termsText ? `<div class="hr"></div><div style="font-size:9px;">${escapeHtml(d.termsText)}</div>` : ''}
  <div class="hr"></div>
  <div class="center">${escapeHtml(shop.invoiceFooter || 'Thank you for your business!')}</div>
</body>
</html>`
    : `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${escapeHtml(txn.invoiceNumber)} - ${escapeHtml(titleLabel)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 12px; }
  .header { display: flex; justify-content: space-between; border-bottom: 2px solid ${escapeHtml(accentColor)}; padding-bottom: 10px; margin-bottom: 14px; }
  .shop { font-size: 20px; font-weight: 800; color: ${escapeHtml(accentColor)}; margin: 0 0 4px; }
  .meta { text-align: right; font-size: 12px; }
  .box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin-bottom: 14px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
  th { background: ${escapeHtml(accentColor)}; color: #fff; text-align: left; padding: 8px 10px; font-size: 11px; }
  td { border-bottom: 1px solid #e2e8f0; padding: 9px 10px; font-size: 12px; }
  .num { text-align: right; }
  .summary { display: flex; justify-content: space-between; align-items: flex-start; border-top: 2px solid #e2e8f0; padding-top: 12px; }
  .badge { display: inline-block; background: #dcf2e4; color: #23613d; padding: 3px 10px; border-radius: 999px; font-weight: 700; font-size: 11px; }
  .sigs { display: flex; justify-content: space-between; margin-top: 42px; font-size: 11px; color: #475569; }
  .footer { margin-top: 24px; font-size: 11px; color: #475569; border-top: 1px dashed #cbd5e1; padding-top: 8px; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <p class="shop">${escapeHtml(shopTitle)}</p>
      ${d.headerNote ? `<div style="margin-bottom:2px;color:#475569;">${escapeHtml(d.headerNote)}</div>` : ''}
      ${showAddress && shop.address ? `<div>${escapeHtml(shop.address)}</div>` : ''}
      ${showPhone && shop.phone ? `<div>Phone: ${escapeHtml(shop.phone)}</div>` : ''}
      ${showGstin && (shop.gstin || txn.gstNumber) ? `<div><strong>GSTIN:</strong> ${escapeHtml(txn.gstNumber || shop.gstin)}</div>` : ''}
    </div>
    <div class="meta">
      <div style="font-size:15px;font-weight:800;">${escapeHtml(titleLabel)}</div>
      <div><strong>No:</strong> ${escapeHtml(txn.invoiceNumber)}</div>
      <div><strong>Date:</strong> ${escapeHtml(formatDate(txn.timestamp))}</div>
      <div style="margin-top:4px;"><span class="badge">SOLD</span></div>
    </div>
  </div>

  <div class="box">
    <strong>Customer / Party:</strong> ${escapeHtml(txn.partyName)} &nbsp;|&nbsp;
    <strong>Mobile:</strong> ${escapeHtml(txn.partyPhone || '-')}
    ${txn.partyGstin ? ` &nbsp;|&nbsp; <strong>Party GSTIN:</strong> ${escapeHtml(txn.partyGstin)}` : ''}
  </div>

  <table>
    <thead>
      <tr>
        <th>Model Name</th>
        ${showImei ? '<th>IMEI Number</th>' : ''}
        <th>Storage</th>
        <th>RAM</th>
        <th class="num">Selling Price</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>${escapeHtml(modelLabel)}</strong></td>
        ${showImei ? `<td style="font-family:monospace;">${escapeHtml(txn.imei || '-')}</td>` : ''}
        <td>${escapeHtml(dev?.storage || '-')}</td>
        <td>${escapeHtml(dev?.ram || '-')}</td>
        <td class="num"><strong>${escapeHtml(formatCurrency(txn.amount))}</strong></td>
      </tr>
    </tbody>
  </table>

  <div class="summary">
    <div>
      <div><strong>Payment Mode:</strong> ${escapeHtml(txn.paymentMode)}</div>
      ${showWarranty ? `<div><strong>Warranty:</strong> ${txn.warrantyDays} Days</div>` : ''}
      ${gstLine ? `<div>${escapeHtml(gstLine)}</div>` : ''}
    </div>
    <div style="text-align:right;font-size:13px;">
      <div><strong>Total Payable:</strong> ${escapeHtml(formatCurrency(txn.amount))}</div>
      <div><strong>Amount Paid:</strong> ${escapeHtml(formatCurrency(txn.paidAmount))}</div>
      ${txn.dueAmount > 0 ? `<div style="color:#a52a2a;"><strong>Balance Due:</strong> ${escapeHtml(formatCurrency(txn.dueAmount))}</div>` : ''}
    </div>
  </div>

  ${showTerms && d.termsText ? `<div style="margin-top:16px;font-size:10.5px;color:#475569;"><strong>Terms &amp; Conditions:</strong> ${escapeHtml(d.termsText)}</div>` : ''}
  ${showSig ? `<div class="sigs"><div>_______________________<br/>Customer Signature</div><div style="text-align:right;">_______________________<br/>Authorized Signatory</div></div>` : ''}
  <div class="footer">${escapeHtml(shop.invoiceFooter || 'Thank you for your business!')}</div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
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
        setTimeout(() => iframe.remove(), 2000);
      }
    }, 150);
  } else {
    iframe.remove();
    const popup = window.open('', '_blank', 'width=820,height=680');
    if (popup) {
      popup.document.write(html);
      popup.document.close();
      popup.focus();
      popup.print();
    }
  }
}

export interface ShapathBranchInfo {
  name?: string;
  address?: string;
  phone?: string;
}

interface ResolvedImageAsset {
  dataUrl: string;
  format: 'PNG' | 'JPEG' | 'WEBP';
  width: number;
  height: number;
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (/^data:image\/(jpe?g)/i.test(dataUrl)) return 'JPEG';
  if (/^data:image\/webp/i.test(dataUrl)) return 'WEBP';
  return 'PNG';
}

function loadImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 1, height: img.naturalHeight || 1 });
    img.onerror = () => resolve({ width: 1, height: 1 });
    img.src = dataUrl;
  });
}

async function resolveImageAsset(url?: string | null): Promise<ResolvedImageAsset | null> {
  if (!url) return null;
  let dataUrl: string | null = null;
  if (url.startsWith('data:image')) {
    dataUrl = url;
  } else if (url.startsWith('http://') || url.startsWith('https://')) {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const blob = await res.blob();
      dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }
  if (!dataUrl) return null;
  const dims = await loadImageDimensions(dataUrl);
  return {
    dataUrl,
    format: detectImageFormat(dataUrl),
    width: dims.width,
    height: dims.height
  };
}

function pickCustomerPhotoUrl(dev: PhoneDevice): string | null {
  const urls = Array.isArray(dev.kycImageUrls) ? dev.kycImageUrls.filter(Boolean) : [];
  if (urls.length === 0) return null;
  const bySlot = urls.find((u) => /customer[_-]?photo/i.test(u));
  if (bySlot) return bySlot;
  if (urls.length >= 3) return urls[2];
  return null;
}

function maskPhone(phone?: string): string {
  const digits = String(phone ?? '').replace(/\D/g, '');
  if (!digits) return '-';
  const tail = digits.length >= 10 ? digits.slice(-10) : digits;
  if (tail.length <= 4) return tail;
  return `${'X'.repeat(tail.length - 4)}${tail.slice(-4)}`;
}

function buildDeviceSpecsSummary(dev: PhoneDevice): string {
  const base = `${dev.brand || ''} ${dev.model || ''}`.trim() || '-';
  const parts = [
    dev.ram && dev.storage ? `${dev.ram}/${dev.storage}` : dev.ram || dev.storage || '',
    dev.color || ''
  ].filter(Boolean);
  return parts.length > 0 ? `${base} (${parts.join(', ')})` : base;
}

function buildShapathReference(dev: PhoneDevice): string {
  return dev.lotId || dev.sku || dev.id || '-';
}

function fitRectContain(srcW: number, srcH: number, boxW: number, boxH: number) {
  const safeW = Math.max(1, srcW);
  const safeH = Math.max(1, srcH);
  const scale = Math.min(boxW / safeW, boxH / safeH);
  const w = safeW * scale;
  const h = safeH * scale;
  return { w, h, offsetX: (boxW - w) / 2, offsetY: (boxH - h) / 2 };
}

function formatPdfCurrency(amount: number): string {
  return formatCurrency(amount).replace(/₹/g, 'Rs. ');
}

function buildShapathPatraJsPdf(
  dev: PhoneDevice,
  shop: ShopConfig,
  lang: 'English' | 'Hindi' | 'Bilingual' = 'Bilingual',
  sigAsset?: ResolvedImageAsset | null,
  photoAsset?: ResolvedImageAsset | null,
  branchInfo?: ShapathBranchInfo
): jsPDF {
  // Standard A4 portrait (210 x 297 mm), 12mm margins => 186mm content width
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const margin = 12;
  const contentW = pageW - margin * 2; // 186mm
  const rightX = pageW - margin;

  const branchName = (branchInfo?.name || shop.shopName || 'M K COMMUNICATION').trim();
  const branchAddress = (branchInfo?.address || shop.address || '').trim();
  const branchPhone = (branchInfo?.phone || shop.phone || '').trim();

  // ---- 1. HEADER: Centered shop/branch name, address, phone + Top-Right Customer Photo ----
  const photoW = 25;
  const photoH = 31;
  const photoX = rightX - photoW;
  const photoY = margin;

  // Draw photo box at top-right
  doc.setDrawColor(130, 130, 130);
  doc.setLineWidth(0.25);
  doc.rect(photoX, photoY, photoW, photoH);
  if (photoAsset) {
    try {
      const fit = fitRectContain(photoAsset.width, photoAsset.height, photoW - 1, photoH - 1);
      doc.addImage(
        photoAsset.dataUrl,
        photoAsset.format,
        photoX + 0.5 + fit.offsetX,
        photoY + 0.5 + fit.offsetY,
        fit.w,
        fit.h
      );
    } catch {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(120, 120, 120);
      doc.text('Customer Photo', photoX + photoW / 2, photoY + photoH / 2 + 1, { align: 'center' });
    }
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(130, 130, 130);
    doc.text('Customer', photoX + photoW / 2, photoY + photoH / 2 - 1, { align: 'center' });
    doc.text('Photo', photoX + photoW / 2, photoY + photoH / 2 + 2.5, { align: 'center' });
  }

  // Centered shop/branch text constrained so it never touches the top-right photo
  const centerX = pageW / 2;
  const maxHeaderTextW = contentW - (photoW + 4) * 2; // symmetric clearance around center
  let hy = margin + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18.5);
  doc.setTextColor(17, 17, 17);
  const nameLines = doc.splitTextToSize(branchName.toUpperCase(), Math.max(90, maxHeaderTextW)) as string[];
  doc.text(nameLines, centerX, hy, { align: 'center' });
  hy += nameLines.length * 6.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(65, 65, 65);
  if (branchAddress) {
    const addrLines = doc.splitTextToSize(branchAddress, Math.max(90, maxHeaderTextW)) as string[];
    doc.text(addrLines, centerX, hy, { align: 'center' });
    hy += addrLines.length * 4;
  }
  if (branchPhone) {
    doc.text(`Contact: ${branchPhone}`, centerX, hy + 0.5, { align: 'center' });
    hy += 4.5;
  }

  const headerBottomY = Math.max(photoY + photoH, hy) + 4;
  doc.setDrawColor(34, 34, 34);
  doc.setLineWidth(0.35);
  doc.line(margin, headerBottomY, rightX, headerBottomY);

  // ---- 2. DOCUMENT TITLE ----
  let y = headerBottomY + 10;
  const titleText = 'DECLARATION & UNDERTAKING';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(17, 17, 17);
  doc.text(titleText, centerX, y, { align: 'center' });
  const titleW = doc.getTextWidth(titleText);
  doc.setLineWidth(0.35);
  doc.line(centerX - titleW / 2, y + 1.3, centerX + titleW / 2, y + 1.3);
  y += 10;

  // ---- 3. CUSTOMER & DEVICE DETAILS TABLE (horizontal dividers only) ----
  const colHalf = contentW / 2;
  const colGap = 5;
  const leftValW = colHalf - colGap;
  const rightXStart = margin + colHalf;
  const dividerColor = [208, 208, 208] as const;

  const drawRowDivider = (ry: number, strong = false) => {
    doc.setDrawColor(strong ? 120 : dividerColor[0], strong ? 120 : dividerColor[1], strong ? 120 : dividerColor[2]);
    doc.setLineWidth(strong ? 0.28 : 0.18);
    doc.line(margin, ry, rightX, ry);
  };

  const drawSingleField = (
    x: number,
    baselineY: number,
    label: string,
    value: string,
    maxTotalW: number,
    options?: { boldValue?: boolean; monoValue?: boolean }
  ): number => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(34, 34, 34);
    const labelStr = `${label}:`;
    doc.text(labelStr, x, baselineY);
    const labelW = doc.getTextWidth(labelStr) + 2;
    const valMaxW = Math.max(20, maxTotalW - labelW);
    doc.setFont(options?.monoValue ? 'courier' : 'helvetica', options?.boldValue ? 'bold' : 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 17, 17);
    const wrapped = doc.splitTextToSize(value || '-', valMaxW) as string[];
    doc.text(wrapped, x + labelW, baselineY);
    return Math.max(1, wrapped.length);
  };

  const drawPairedRow = (
    leftLabel: string,
    leftValue: string,
    rightLabel: string,
    rightValue: string,
    rightBold = false
  ) => {
    const padTop = 5.2;
    const lLines = drawSingleField(margin, y + padTop, leftLabel, leftValue, leftValW);
    const rLines = rightLabel
      ? drawSingleField(rightXStart, y + padTop, rightLabel, rightValue, colHalf, { boldValue: rightBold })
      : 1;
    const rowLines = Math.max(lLines, rLines);
    y += padTop + (rowLines - 1) * 4.4 + 3.6;
    drawRowDivider(y);
  };

  const drawFullRow = (label: string, value: string, mono = false) => {
    const padTop = 5.2;
    const lines = drawSingleField(margin, y + padTop, label, value, contentW, { monoValue: mono });
    y += padTop + (lines - 1) * 4.4 + 3.6;
    drawRowDivider(y);
  };

  // Top table rule
  drawRowDivider(y, true);
  drawPairedRow('Date', formatDate(dev.purchasedAt), 'Reference No.', buildShapathReference(dev));
  drawPairedRow('Customer Name', dev.customerName || '-', 'Mobile Number', dev.customerPhone || '-');
  drawFullRow('Aadhaar/PAN or ID Proof', `${dev.kycDocType || 'ID Proof'} — ${dev.kycDocNumber || '-'}`);
  drawFullRow('Address', dev.customerAddress || '-');
  drawPairedRow(
    'Mobile Model & Specifications',
    buildDeviceSpecsSummary(dev),
    'Purchase Amount',
    `${formatPdfCurrency(dev.buyPrice)}${dev.paymentMode ? ` (${dev.paymentMode})` : ''}`,
    true
  );
  drawFullRow('IMEI 1', dev.imei || '-', true);
  if (dev.imei2) {
    drawFullRow('IMEI 2', dev.imei2, true);
  }
  drawRowDivider(y, true);

  // ---- 4. DECLARATION CONTENT (numbered paragraphs) ----
  y += 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(31, 31, 31);

  const paragraphs: string[] = [];
  if (lang === 'English' || lang === 'Bilingual') {
    paragraphs.push(
      'I hereby declare that I am the lawful owner of the above-mentioned mobile device and that it is free from theft, EMI lock, financing lien, or any legal dispute.'
    );
  }
  if (lang === 'Hindi' || lang === 'Bilingual') {
    paragraphs.push(
      'Main yeh ghoshna karta/karti hoon ki yeh mobile phone mera kanooni roop se hai aur kisi chori ya vivad se mukt hai.'
    );
  }

  paragraphs.forEach((p, idx) => {
    const numLabel = `${idx + 1}.`;
    doc.setFont('helvetica', 'bold');
    doc.text(numLabel, margin, y);
    doc.setFont('helvetica', 'normal');
    const wrapped = doc.splitTextToSize(p, contentW - 7) as string[];
    doc.text(wrapped, margin + 7, y);
    y += wrapped.length * 4.8 + 4.5;
  });

  // ---- 5. SIGNATURE SECTION (3 equal columns near bottom of single A4 page) ----
  const sigLineY = Math.max(y + 28, Math.min(pageH - margin - 26, 250));
  const sigBoxH = 17;
  const sigGap = 10;
  const sigColW = (contentW - sigGap * 2) / 3;

  const col1X = margin;
  const col2X = margin + sigColW + sigGap;
  const col3X = margin + (sigColW + sigGap) * 2;

  // Customer signature image (left column)
  if (sigAsset) {
    try {
      const fit = fitRectContain(sigAsset.width, sigAsset.height, sigColW - 4, sigBoxH);
      doc.addImage(
        sigAsset.dataUrl,
        sigAsset.format,
        col1X + 2 + fit.offsetX,
        sigLineY - 2 - sigBoxH + fit.offsetY,
        fit.w,
        fit.h
      );
    } catch {
      // ignore invalid signature image
    }
  }

  // Signature lines aligned horizontally
  doc.setDrawColor(34, 34, 34);
  doc.setLineWidth(0.28);
  doc.line(col1X, sigLineY, col1X + sigColW, sigLineY);
  doc.line(col2X, sigLineY, col2X + sigColW, sigLineY);
  doc.line(col3X, sigLineY, col3X + sigColW, sigLineY);

  const c1 = col1X + sigColW / 2;
  const c2 = col2X + sigColW / 2;
  const c3 = col3X + sigColW / 2;

  // Left labels
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(17, 17, 17);
  doc.text('Signature of Declarant', c1, sigLineY + 4.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(55, 55, 55);
  const custLines = doc.splitTextToSize(dev.customerName || '-', sigColW) as string[];
  doc.text(custLines[0] || '-', c1, sigLineY + 8.8, { align: 'center' });
  doc.setFontSize(8);
  doc.setTextColor(90, 90, 90);
  doc.text(`Mobile: ${maskPhone(dev.customerPhone)}`, c1, sigLineY + 12.6, { align: 'center' });

  // Centre labels
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(17, 17, 17);
  doc.text('Signature of Witness', c2, sigLineY + 4.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 80, 80);
  doc.text('Name: __________________', c2, sigLineY + 9.2, { align: 'center' });

  // Right labels
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(17, 17, 17);
  const forBranch = doc.splitTextToSize(`For ${branchName}`, sigColW) as string[];
  doc.text(forBranch.slice(0, 2), c3, sigLineY + 4.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(55, 55, 55);
  doc.text('Authorized Signatory', c3, sigLineY + 4.5 + Math.min(2, forBranch.length) * 4.2, { align: 'center' });

  return doc;
}

export async function buildShapathPatraPdfBlob(
  dev: PhoneDevice,
  shop: ShopConfig,
  lang: 'English' | 'Hindi' | 'Bilingual' = 'Bilingual',
  branchInfo?: ShapathBranchInfo
): Promise<Blob> {
  const [sigAsset, photoAsset] = await Promise.all([
    resolveImageAsset(dev.sellerSignatureUrl),
    resolveImageAsset(pickCustomerPhotoUrl(dev))
  ]);
  return buildShapathPatraJsPdf(dev, shop, lang, sigAsset, photoAsset, branchInfo).output('blob');
}

export async function exportShapathPatraPdf(
  dev: PhoneDevice,
  shop: ShopConfig,
  lang: 'English' | 'Hindi' | 'Bilingual' = 'Bilingual',
  branchInfo?: ShapathBranchInfo
) {
  const [sigAsset, photoAsset] = await Promise.all([
    resolveImageAsset(dev.sellerSignatureUrl),
    resolveImageAsset(pickCustomerPhotoUrl(dev))
  ]);
  const doc = buildShapathPatraJsPdf(dev, shop, lang, sigAsset, photoAsset, branchInfo);
  doc.save(`Shapath_Patra_${dev.imei}.pdf`);
}

export function printShapathPatra(
  dev: PhoneDevice,
  shop: ShopConfig,
  branchLabel?: string,
  branchInfo?: ShapathBranchInfo
) {
  const esc = (s: unknown) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const isRenderableImg = (url?: string | null) =>
    Boolean(url) &&
    (url!.startsWith('data:image') || url!.startsWith('https://') || url!.startsWith('http://'));

  const branchName = (branchInfo?.name || branchLabel || shop.shopName || 'M K COMMUNICATION').trim();
  const branchAddress = (branchInfo?.address || shop.address || '').trim();
  const branchPhone = (branchInfo?.phone || shop.phone || '').trim();

  const customerPhotoUrl = pickCustomerPhotoUrl(dev);
  const photoHtml = isRenderableImg(customerPhotoUrl)
    ? `<img src="${esc(customerPhotoUrl)}" alt="Customer Photograph" class="photo-img" />`
    : `<div class="photo-empty">Customer<br/>Photo</div>`;

  const sigHtml = isRenderableImg(dev.sellerSignatureUrl)
    ? `<img src="${esc(dev.sellerSignatureUrl)}" alt="Signature of Declarant" class="sig-img" />`
    : `<div class="sig-placeholder"></div>`;

  const imei2Row = dev.imei2
    ? `<tr class="row-full">
         <td colspan="2">
           <span class="lbl">IMEI 2:</span>
           <span class="val mono">${esc(dev.imei2)}</span>
         </td>
       </tr>`
    : '';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Declaration &amp; Undertaking - ${esc(dev.imei)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm;
    }
    * {
      box-sizing: border-box;
    }
    html, body {
      margin: 0;
      padding: 0;
      font-family: Arial, Helvetica, sans-serif;
      color: #111111;
      background: #ececec;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .preview-toolbar {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding: 10px 16px;
      background: #171717;
      color: #ffffff;
      font-size: 12px;
    }
    .preview-toolbar button {
      border: 0;
      border-radius: 6px;
      padding: 7px 14px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      background: #ffffff;
      color: #111111;
    }
    .preview-toolbar button.secondary {
      background: transparent;
      color: #ffffff;
      border: 1px solid #666666;
    }
    .preview-stage {
      display: flex;
      justify-content: center;
      padding: 20px 12px 32px;
    }
    .sheet {
      width: 210mm;
      min-height: 297mm;
      padding: 12mm;
      background: #ffffff;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.14);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    /* Header */
    .header {
      display: grid;
      grid-template-columns: 25mm 1fr 25mm;
      align-items: start;
      gap: 4mm;
      padding-bottom: 4mm;
      border-bottom: 1px solid #222222;
    }
    .header-spacer {
      width: 25mm;
    }
    .header-center {
      text-align: center;
      padding-top: 2mm;
    }
    .shop-name {
      margin: 0;
      font-size: 18.5pt;
      font-weight: 700;
      letter-spacing: 0.4px;
      text-transform: uppercase;
      line-height: 1.18;
      color: #111111;
      overflow-wrap: anywhere;
    }
    .shop-meta {
      margin: 1.6mm 0 0;
      font-size: 8.5pt;
      line-height: 1.38;
      color: #414141;
      overflow-wrap: anywhere;
    }
    .photo-box {
      width: 25mm;
      height: 31mm;
      border: 0.75pt solid #828282;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    .photo-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .photo-empty {
      font-size: 7pt;
      color: #828282;
      text-align: center;
      line-height: 1.3;
    }
    /* Title */
    .doc-title {
      text-align: center;
      margin: 6.5mm 0 6mm;
      font-size: 13pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #111111;
      text-decoration: underline;
      text-underline-offset: 2.5px;
    }
    /* Details Table: horizontal dividers only */
    table.details {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      border-top: 0.8pt solid #787878;
      border-bottom: 0.8pt solid #787878;
      margin-bottom: 8mm;
    }
    table.details tr {
      border-bottom: 0.5pt solid #d0d0d0;
    }
    table.details tr:last-child {
      border-bottom: none;
    }
    table.details td {
      padding: 2.6mm 0;
      vertical-align: top;
      font-size: 9.5pt;
      line-height: 1.4;
      word-wrap: break-word;
      overflow-wrap: anywhere;
      border: none;
    }
    table.details td.col-left {
      width: 50%;
      padding-right: 5mm;
    }
    table.details td.col-right {
      width: 50%;
      padding-left: 2mm;
    }
    .lbl {
      font-weight: 700;
      color: #222222;
      margin-right: 1.5mm;
    }
    .val {
      font-weight: 400;
      color: #111111;
    }
    .val.bold {
      font-weight: 700;
    }
    .val.mono {
      font-family: "Courier New", Courier, monospace;
      font-size: 9.5pt;
      letter-spacing: 0.3px;
    }
    /* Declaration paragraphs */
    .declaration {
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 9.5pt;
      line-height: 1.55;
      color: #1f1f1f;
    }
    .declaration li {
      display: grid;
      grid-template-columns: 7mm 1fr;
      margin-bottom: 4mm;
      text-align: justify;
      overflow-wrap: anywhere;
    }
    .declaration .para-num {
      font-weight: 700;
    }
    /* Signatures at bottom */
    .sig-section {
      margin-top: auto;
      padding-top: 16mm;
      padding-bottom: 6mm;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .sig-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10mm;
      align-items: end;
    }
    .sig-col {
      text-align: center;
    }
    .sig-slot {
      height: 17mm;
      margin-bottom: 1.5mm;
      display: flex;
      align-items: flex-end;
      justify-content: center;
    }
    .sig-img {
      max-height: 17mm;
      max-width: 100%;
      object-fit: contain;
      display: block;
    }
    .sig-placeholder {
      height: 17mm;
    }
    .sig-line {
      border-top: 0.75pt solid #222222;
      padding-top: 1.8mm;
    }
    .sig-role {
      font-size: 9pt;
      font-weight: 700;
      color: #111111;
      line-height: 1.3;
      overflow-wrap: anywhere;
    }
    .sig-name {
      margin-top: 0.8mm;
      font-size: 8.5pt;
      font-weight: 400;
      color: #373737;
      line-height: 1.3;
      overflow-wrap: anywhere;
    }
    .sig-sub {
      margin-top: 0.5mm;
      font-size: 8pt;
      color: #5a5a5a;
      line-height: 1.25;
    }
    @media print {
      html, body {
        background: #ffffff;
      }
      .preview-toolbar {
        display: none !important;
      }
      .preview-stage {
        padding: 0;
        display: block;
      }
      .sheet {
        width: 100%;
        min-height: 273mm; /* 297mm - 2*12mm margin */
        padding: 0;
        margin: 0;
        box-shadow: none;
        overflow: visible;
      }
    }
  </style>
</head>
<body>
  <div class="preview-toolbar">
    <span>A4 Portrait Preview — Declaration &amp; Undertaking</span>
    <button type="button" onclick="window.print()">Print / Save PDF</button>
    <button type="button" class="secondary" onclick="window.close()">Close</button>
  </div>
  <div class="preview-stage">
    <div class="sheet">
      <div class="header">
        <div class="header-spacer"></div>
        <div class="header-center">
          <h1 class="shop-name">${esc(branchName)}</h1>
          ${branchAddress ? `<p class="shop-meta">${esc(branchAddress)}</p>` : ''}
          ${branchPhone ? `<p class="shop-meta">Contact: ${esc(branchPhone)}</p>` : ''}
        </div>
        <div class="photo-box">${photoHtml}</div>
      </div>

      <h2 class="doc-title">DECLARATION &amp; UNDERTAKING</h2>

      <table class="details">
        <tr>
          <td class="col-left"><span class="lbl">Date:</span><span class="val">${esc(formatDate(dev.purchasedAt))}</span></td>
          <td class="col-right"><span class="lbl">Reference No.:</span><span class="val">${esc(buildShapathReference(dev))}</span></td>
        </tr>
        <tr>
          <td class="col-left"><span class="lbl">Customer Name:</span><span class="val">${esc(dev.customerName || '-')}</span></td>
          <td class="col-right"><span class="lbl">Mobile Number:</span><span class="val">${esc(dev.customerPhone || '-')}</span></td>
        </tr>
        <tr class="row-full">
          <td colspan="2"><span class="lbl">Aadhaar/PAN or ID Proof:</span><span class="val">${esc(dev.kycDocType || 'ID Proof')} — ${esc(dev.kycDocNumber || '-')}</span></td>
        </tr>
        <tr class="row-full">
          <td colspan="2"><span class="lbl">Address:</span><span class="val">${esc(dev.customerAddress || '-')}</span></td>
        </tr>
        <tr>
          <td class="col-left"><span class="lbl">Mobile Model &amp; Specifications:</span><span class="val">${esc(buildDeviceSpecsSummary(dev))}</span></td>
          <td class="col-right"><span class="lbl">Purchase Amount:</span><span class="val bold">${esc(formatCurrency(dev.buyPrice))}${dev.paymentMode ? ` (${esc(dev.paymentMode)})` : ''}</span></td>
        </tr>
        <tr class="row-full">
          <td colspan="2"><span class="lbl">IMEI 1:</span><span class="val mono">${esc(dev.imei || '-')}</span></td>
        </tr>
        ${imei2Row}
      </table>

      <ol class="declaration">
        <li>
          <span class="para-num">1.</span>
          <span>I hereby declare that I am the lawful owner of the above-mentioned mobile device and that it is free from theft, EMI lock, financing lien, or any legal dispute.</span>
        </li>
        <li>
          <span class="para-num">2.</span>
          <span>Main yeh ghoshna karta/karti hoon ki yeh mobile phone mera kanooni roop se hai aur kisi chori ya vivad se mukt hai.</span>
        </li>
      </ol>

      <div class="sig-section">
        <div class="sig-grid">
          <div class="sig-col">
            <div class="sig-slot">${sigHtml}</div>
            <div class="sig-line">
              <div class="sig-role">Signature of Declarant</div>
              <div class="sig-name">${esc(dev.customerName || '-')}</div>
              <div class="sig-sub">Mobile: ${esc(maskPhone(dev.customerPhone))}</div>
            </div>
          </div>
          <div class="sig-col">
            <div class="sig-slot"><div class="sig-placeholder"></div></div>
            <div class="sig-line">
              <div class="sig-role">Signature of Witness</div>
              <div class="sig-name">Name: __________________</div>
            </div>
          </div>
          <div class="sig-col">
            <div class="sig-slot"><div class="sig-placeholder"></div></div>
            <div class="sig-line">
              <div class="sig-role">For ${esc(branchName)}</div>
              <div class="sig-name">Authorized Signatory</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
  <script>
    window.addEventListener('load', function () {
      window.focus();
      setTimeout(function () { window.print(); }, 250);
    });
  </script>
</body>
</html>`;

  const popup = window.open('', '_blank', 'width=900,height=980');
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
  } else {
    // Fallback if browser blocks popups: print via hidden iframe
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
      }, 350);
    }
  }
}

function buildRepairServiceJsPdf(ticket: RepairTicket, shop: ShopConfig): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(15);
  doc.text(`${shop.shopName} — REPAIR SERVICE INVOICE (${ticket.ticketNumber})`, 40, 44);
  doc.setFontSize(10);
  autoTable(doc, {
    startY: 66,
    head: [['Ticket #', 'Device', 'IMEI', 'Customer', 'Warranty Type', 'Stage', 'Total']],
    body: [
      [
        ticket.ticketNumber,
        ticket.brandModel,
        ticket.imei,
        `${ticket.customerName} (${ticket.customerPhone})`,
        ticket.warrantyType,
        ticket.stage,
        formatCurrency(ticket.totalCharge)
      ]
    ]
  });
  return doc;
}

export function buildRepairServicePdfBlob(ticket: RepairTicket, shop: ShopConfig): Blob {
  return buildRepairServiceJsPdf(ticket, shop).output('blob');
}

export function exportRepairServicePdf(ticket: RepairTicket, shop: ShopConfig) {
  buildRepairServiceJsPdf(ticket, shop).save(`${ticket.ticketNumber}.pdf`);
}

export function exportKycRegisterPdf(devices: PhoneDevice[], shop: ShopConfig) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(14);
  doc.text(`${shop.shopName} — KYC Compliance Register`, 40, 38);
  autoTable(doc, {
    startY: 54,
    head: [['Purchase Date', 'IMEI', 'Device', 'Seller Name', 'Seller Phone', 'ID Proof', 'KYC', 'Buyer']],
    body: devices.map((d) => [
      formatDate(d.purchasedAt),
      d.imei,
      `${d.brand} ${d.model}`,
      d.customerName || d.dealerName || '-',
      d.customerPhone || '-',
      `${d.kycDocType} ${d.kycDocNumber}`,
      d.kycComplete ? 'Verified' : 'Pending',
      d.soldToCustomerName || '-'
    ]),
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [19, 78, 53] }
  });
  doc.save(`KYC_Register_${Date.now()}.pdf`);
}

export function exportGenericCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const csv = [
    headers.join(','),
    ...rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

export function shareWhatsAppText(text: string, phone?: string) {
  const digits = (phone || '').replace(/\D/g, '');
  const waNumber = digits.length === 10 ? `91${digits}` : digits.length > 10 ? digits : '';
  const base = waNumber ? `https://wa.me/${waNumber}` : 'https://wa.me/';
  const url = `${base}?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function maskImei(imei: string): string {
  const clean = (imei || '').trim();
  if (clean.length <= 6) return clean;
  return `${clean.slice(0, 4)}${'•'.repeat(Math.max(4, clean.length - 8))}${clean.slice(-4)}`;
}

export function resolveWholesalePrice(dev: PhoneDevice): number {
  if (dev.wholesalePrice && dev.wholesalePrice > 0) return Math.round(dev.wholesalePrice);
  const retail = Math.round(dev.targetSellPrice || 0);
  if (retail <= 0) return 0;
  return Math.max(dev.minSellingPrice || 0, Math.round(retail * 0.93));
}

export function exportDealerBulkStockXlsx(
  devices: PhoneDevice[],
  opts: { shareDate: string; expiryDate: string },
  filename = `MobiCart_Dealer_Stock_${Date.now()}.xlsx`
) {
  const rows = devices.map((d) => {
    const wholesale = resolveWholesalePrice(d);
    const retail = Math.round(d.targetSellPrice || 0);
    return {
      'IMEI Number': d.imei,
      'Model Name': `${d.brand} ${d.model}`.trim(),
      'Storage / RAM': `${d.storage} / ${d.ram}`,
      'Condition Grade': d.grade,
      'Wholesale Price': wholesale,
      'Suggested Retail': retail,
      'Dealer Margin': Math.max(0, retail - wholesale),
      'Share Date': opts.shareDate,
      'Offer Expiry': opts.expiryDate
    };
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 18 },
    { wch: 24 },
    { wch: 16 },
    { wch: 14 },
    { wch: 15 },
    { wch: 16 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 }
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'DealerCatalog');
  XLSX.writeFile(wb, filename);
}

export function exportSingleCustomerQuotePdf(
  dev: PhoneDevice,
  shop: ShopConfig,
  opts: {
    overridePrice: number;
    includeHardwareBadge: boolean;
    maskImeiFlag: boolean;
    download?: boolean;
  }
): { blob: Blob; filename: string } {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const shopTitle = shop.shopName || 'M K COMMUNICATION';
  const quotePrice = opts.overridePrice > 0 ? opts.overridePrice : dev.targetSellPrice;
  const ageDays = dev.purchasedAt > 0 ? Math.max(0, Math.floor((Date.now() - dev.purchasedAt) / 86400000)) : 0;
  const accessories = [
    dev.hasBox ? 'Original Box' : null,
    dev.hasCharger ? 'Original Charger' : null,
    dev.hasBill ? 'Original Bill' : null
  ]
    .filter(Boolean)
    .join(', ') || 'Device Only';

  doc.setFillColor(19, 78, 53);
  doc.rect(0, 0, 595, 76, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(shopTitle, 40, 34);
  doc.setFontSize(10);
  doc.text('DEVICE QUOTATION • READY TO SELL', 40, 54);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(16);
  doc.text(`${dev.brand} ${dev.model}`, 40, 110);
  doc.setFontSize(11);
  doc.setTextColor(19, 78, 53);
  doc.text(`Offered Price: ${formatCurrency(quotePrice)}`, 40, 132);

  doc.setTextColor(51, 65, 85);
  autoTable(doc, {
    startY: 150,
    head: [['Specification', 'Detail']],
    body: [
      ['Brand & Model', `${dev.brand} ${dev.model}`],
      ['RAM / Storage', `${dev.ram} / ${dev.storage}`],
      ['Color', dev.color || '-'],
      ['Condition Grade', dev.grade],
      ['IMEI Reference', opts.maskImeiFlag ? maskImei(dev.imei) : dev.imei],
      ['Stock Age', `${ageDays} day(s)`],
      ['Included Accessories', accessories],
      ...(opts.includeHardwareBadge
        ? [['Quality Verification', dev.diagnosticPassed ? '13-Point Hardware Check Passed' : 'Store QC Inspected']]
        : [])
    ],
    styles: { fontSize: 10 },
    headStyles: { fillColor: [19, 78, 53] }
  });

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 26;
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Store Contact: ${shop.phone || '-'} | ${shop.address || ''}`, 40, finalY);
  doc.text(shop.invoiceFooter || 'Prices valid while unit remains in ready stock.', 40, finalY + 16);

  const filename = `Quote_${dev.brand}_${dev.model}_${dev.imei.slice(-4)}.pdf`.replace(/\s+/g, '_');
  if (opts.download !== false) doc.save(filename);
  const blob = doc.output('blob');
  return { blob, filename };
}

export function exportDealerBulkStockPdf(
  devices: PhoneDevice[],
  shop: ShopConfig,
  opts: {
    shareDate: string;
    expiryDate: string;
    branchContact?: string;
    download?: boolean;
  }
): { blob: Blob; filename: string } {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const shopTitle = shop.shopName || 'M K COMMUNICATION';

  doc.setFillColor(19, 78, 53);
  doc.rect(0, 0, 842, 68, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(`${shopTitle} — DEALER STOCK DISTRIBUTION LIST`, 36, 30);
  doc.setFontSize(9.5);
  doc.text(
    `Share Date: ${opts.shareDate}   |   Offer Expiry: ${opts.expiryDate}   |   Units: ${devices.length}`,
    36,
    50
  );

  let totalWholesale = 0;
  let totalRetail = 0;
  const rows = devices.map((d) => {
    const wholesale = resolveWholesalePrice(d);
    const retail = Math.round(d.targetSellPrice || 0);
    const margin = Math.max(0, retail - wholesale);
    totalWholesale += wholesale;
    totalRetail += retail;
    return [
      d.imei,
      `${d.brand} ${d.model}`.trim(),
      `${d.storage} / ${d.ram}`,
      d.grade,
      formatCurrency(wholesale),
      formatCurrency(retail),
      formatCurrency(margin)
    ];
  });

  autoTable(doc, {
    startY: 84,
    head: [
      ['IMEI Number', 'Model Name', 'Storage / RAM', 'Condition Grade', 'Wholesale Price', 'Suggested Retail', 'Dealer Margin']
    ],
    body: [
      ...rows,
      [
        `TOTAL (${devices.length} Units)`,
        '',
        '',
        '',
        formatCurrency(totalWholesale),
        formatCurrency(totalRetail),
        formatCurrency(Math.max(0, totalRetail - totalWholesale))
      ]
    ],
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [19, 78, 53] },
    didParseCell: (data) => {
      if (data.row.index === rows.length) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fillColor = [236, 253, 245];
      }
    }
  });

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 22;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.text('STOCK TERMS & DISTRIBUTION CONDITIONS', 36, finalY);
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  const terms = [
    `• Stock List Valid: ${opts.shareDate} through ${opts.expiryDate}. Pricing & unit availability subject to prior confirmation.`,
    '• Grading & Warranty: Grade A/B/C reflects physical cosmetics. Store testing warranty applies strictly against hardware DOA.',
    '• Payment & Dispatch: 100% advance via UPI/NEFT/IMPS before dispatch; block holds expire automatically after 4 hours.',
    `• Branch Contact: ${opts.branchContact || shop.phone || '-'} | ${shop.address || ''}`
  ];
  terms.forEach((line, idx) => {
    doc.text(line, 36, finalY + 15 + idx * 13);
  });

  const filename = `Dealer_Stock_List_${opts.shareDate}.pdf`;
  if (opts.download !== false) doc.save(filename);
  const blob = doc.output('blob');
  return { blob, filename };
}

export async function dispatchWhatsAppWithPdf(params: {
  pdfBlob: Blob;
  filename: string;
  recipientDigits: string;
  caption: string;
}): Promise<'web_share' | 'whatsapp_link'> {
  const digits = params.recipientDigits.replace(/\D/g, '');
  const file = new File([params.pdfBlob], params.filename, { type: 'application/pdf' });

  const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
  if (typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
    try {
      await nav.share({
        title: params.filename,
        text: params.caption,
        files: [file]
      });
      return 'web_share';
    } catch {
      // User dismissed or browser fell back — continue to wa.me + PDF download
    }
  }

  // Trigger clean local PDF download so user has the file immediately ready to attach in WhatsApp
  const url = URL.createObjectURL(params.pdfBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);

  const waUrl = digits
    ? `https://wa.me/${digits}?text=${encodeURIComponent(params.caption)}`
    : `https://wa.me/?text=${encodeURIComponent(params.caption)}`;
  window.open(waUrl, '_blank', 'noopener,noreferrer');
  return 'whatsapp_link';
}
