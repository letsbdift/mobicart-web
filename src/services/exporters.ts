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

async function resolveSignatureDataUrl(url?: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:image')) return url;
  if (url.startsWith('http://') || url.startsWith('https://')) {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const blob = await res.blob();
      return await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }
  return null;
}

function buildShapathPatraJsPdf(
  dev: PhoneDevice,
  shop: ShopConfig,
  lang: 'English' | 'Hindi' | 'Bilingual' = 'Bilingual',
  sigDataUrl?: string | null
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  doc.setFontSize(15);
  doc.text(`${shop.shopName || 'M K COMMUNICATION'} — SHAPATH PATRA / SELLER DECLARATION`, 40, 44);
  doc.setFontSize(10);
  const lines = [
    `Date: ${formatDate(dev.purchasedAt)} | Branch: ${dev.branchId}`,
    `Seller Name: ${dev.customerName} | Contact: ${dev.customerPhone}`,
    `Address: ${dev.customerAddress || '-'}`,
    `ID Proof: ${dev.kycDocType} — ${dev.kycDocNumber || '-'}`,
    `Device: ${dev.brand} ${dev.model} (${dev.ram}/${dev.storage}, ${dev.color})`,
    `IMEI 1: ${dev.imei} ${dev.imei2 ? '| IMEI 2: ' + dev.imei2 : ''}`,
    `Agreed Buyback Consideration: ${formatCurrency(dev.buyPrice)} (${dev.paymentMode})`
  ];
  let y = 74;
  lines.forEach((l) => {
    doc.text(l, 40, y);
    y += 18;
  });
  y += 10;
  if (lang === 'English' || lang === 'Bilingual') {
    doc.text(
      'ENGLISH DECLARATION: I hereby declare that I am the lawful owner of the above mobile device and it is free from theft, EMI lock, or legal dispute.',
      40,
      y,
      { maxWidth: 515 }
    );
    y += 38;
  }
  if (lang === 'Hindi' || lang === 'Bilingual') {
    doc.text(
      'HINDI DECLARATION (Shapath Patra): Main yeh ghoshna karta/karti hoon ki yeh mobile phone mera kanooni roop se hai aur kisi chori ya vivad se mukt hai.',
      40,
      y,
      { maxWidth: 515 }
    );
    y += 38;
  }
  doc.text('Seller Signature:', 40, y + 18);
  const resolvedSig =
    sigDataUrl || (dev.sellerSignatureUrl && dev.sellerSignatureUrl.startsWith('data:image') ? dev.sellerSignatureUrl : null);
  if (resolvedSig) {
    try {
      doc.addImage(resolvedSig, 'PNG', 140, y - 5, 130, 50);
    } catch {
      // ignore invalid image
    }
  }
  return doc;
}

export async function buildShapathPatraPdfBlob(
  dev: PhoneDevice,
  shop: ShopConfig,
  lang: 'English' | 'Hindi' | 'Bilingual' = 'Bilingual'
): Promise<Blob> {
  const sigDataUrl = await resolveSignatureDataUrl(dev.sellerSignatureUrl);
  return buildShapathPatraJsPdf(dev, shop, lang, sigDataUrl).output('blob');
}

export async function exportShapathPatraPdf(
  dev: PhoneDevice,
  shop: ShopConfig,
  lang: 'English' | 'Hindi' | 'Bilingual' = 'Bilingual'
) {
  const sigDataUrl = await resolveSignatureDataUrl(dev.sellerSignatureUrl);
  const doc = buildShapathPatraJsPdf(dev, shop, lang, sigDataUrl);
  doc.save(`Shapath_Patra_${dev.imei}.pdf`);
}

export function printShapathPatra(dev: PhoneDevice, shop: ShopConfig, branchLabel?: string) {
  const esc = (s: unknown) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const isRenderableSig =
    Boolean(dev.sellerSignatureUrl) &&
    (dev.sellerSignatureUrl.startsWith('data:image') ||
      dev.sellerSignatureUrl.startsWith('https://') ||
      dev.sellerSignatureUrl.startsWith('http://'));
  const sigHtml = isRenderableSig
    ? `<img src="${esc(dev.sellerSignatureUrl)}" alt="Seller Signature" style="max-height:70px;max-width:220px;display:block;margin:8px auto 0;object-fit:contain;" />`
    : '<div style="height:56px;"></div>';

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Shapath Patra - ${esc(dev.imei)}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 32px; line-height: 1.5; }
    .sheet { max-width: 720px; margin: 0 auto; border: 1.5px solid #cbd5e1; border-radius: 10px; padding: 28px 32px; }
    h1 { font-size: 20px; margin: 0 0 4px; color: #134E35; }
    .sub { font-size: 12px; color: #475569; margin: 0 0 20px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; width: 32%; font-weight: 700; }
    .decl { background: #f8fafc; border-left: 4px solid #134E35; padding: 12px 14px; font-size: 13px; margin: 16px 0 28px; }
    .sig-row { display: flex; justify-content: space-between; gap: 24px; margin-top: 24px; }
    .sig-box { flex: 1; text-align: center; border-top: 1px solid #334155; padding-top: 6px; font-size: 12px; font-weight: 700; }
    @media print { body { padding: 12px; } .sheet { border: none; padding: 0; } }
  </style>
</head>
<body>
  <div class="sheet">
    <h1>${esc(shop.shopName || 'M K COMMUNICATION')}</h1>
    <p class="sub">SHAPATH PATRA / SELLER DECLARATION${branchLabel ? ` • Branch: ${esc(branchLabel)}` : ''}</p>
    <table>
      <tr><th>Date</th><td>${esc(formatDate(dev.purchasedAt))}</td></tr>
      <tr><th>Seller Name</th><td>${esc(dev.customerName)}</td></tr>
      <tr><th>Contact Number</th><td>${esc(dev.customerPhone || '-')}</td></tr>
      <tr><th>Address</th><td>${esc(dev.customerAddress || '-')}</td></tr>
      <tr><th>ID Proof</th><td>${esc(dev.kycDocType)} — ${esc(dev.kycDocNumber || '-')}</td></tr>
      <tr><th>Device</th><td>${esc(dev.brand)} ${esc(dev.model)} (${esc(dev.ram)} / ${esc(dev.storage)}${dev.color ? `, ${esc(dev.color)}` : ''})</td></tr>
      <tr><th>IMEI 1</th><td style="font-family:monospace;">${esc(dev.imei)}</td></tr>
      ${dev.imei2 ? `<tr><th>IMEI 2</th><td style="font-family:monospace;">${esc(dev.imei2)}</td></tr>` : ''}
      <tr><th>Agreed Consideration</th><td>${esc(formatCurrency(dev.buyPrice))} (${esc(dev.paymentMode)})</td></tr>
    </table>
    <div class="decl">
      <strong>SELLER DECLARATION:</strong> I hereby declare that I am the lawful owner of the above-mentioned mobile device and that it is free from theft, EMI lock, financing lien, or any legal dispute.
    </div>
    <div class="sig-row">
      <div style="flex:1;text-align:center;">
        ${sigHtml}
        <div class="sig-box" style="margin-top:4px;">Seller Signature</div>
      </div>
      <div style="flex:1;text-align:center;">
        <div style="height:78px;"></div>
        <div class="sig-box" style="margin-top:4px;">Authorized Store Signatory</div>
      </div>
    </div>
  </div>
  <script>window.onload = function () { window.focus(); window.print(); };</script>
</body>
</html>`;

  const popup = window.open('', '_blank', 'width=820,height=920');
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
      }, 250);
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
