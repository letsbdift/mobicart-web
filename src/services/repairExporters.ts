import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import JsBarcode from 'jsbarcode';
import { RepairTicket, ShopConfig } from '../types/models';
import { formatCurrency, formatDate, formatDateTime } from './gstAndMath';
import { formatBrandModelLabel, formatConfiguration } from '../utils/stockDisplay';

function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function openPrintHtml(html: string) {
  const popup = window.open('', '_blank', 'width=820,height=680');
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    return;
  }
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
    }, 200);
  }
}

export function getServiceTicketTitle(t: RepairTicket): string {
  if (t.brand || t.model) {
    return formatBrandModelLabel(t.brand, t.model);
  }
  return t.brandModel || 'Mobile Device';
}

export function getServiceInvoiceTotals(t: RepairTicket) {
  const subtotal = Math.max(0, Number(t.finalServiceCharge ?? t.totalCharge ?? 0));
  const taxRate = Math.max(0, Number(t.taxRatePercent ?? 0));
  const taxAmount = Math.round(((subtotal * taxRate) / 100) * 100) / 100;
  const total = Math.round((subtotal + taxAmount) * 100) / 100;
  const paid = Math.max(0, Number(t.paidAmount ?? 0));
  const balance = Math.max(0, Math.round((total - paid) * 100) / 100);
  return { subtotal, taxRate, taxAmount, total, paid, balance };
}

export function printServiceAcknowledgementSlip(ticket: RepairTicket, shop: ShopConfig) {
  const title = getServiceTicketTitle(ticket);
  const cfg = formatConfiguration(ticket.ram, ticket.storage, ticket.color);
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Service Acknowledgement ${esc(ticket.ticketNumber)}</title>
  <style>
    @page { size: A5 portrait; margin: 12mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 11px; }
    .hdr { display: flex; justify-content: space-between; border-bottom: 2px solid #134E35; padding-bottom: 8px; margin-bottom: 12px; }
    .shop { font-size: 16px; font-weight: 900; color: #134E35; text-transform: uppercase; }
    .ticket { font-family: monospace; font-size: 14px; font-weight: 800; }
    .grid { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    .grid td { padding: 6px 8px; border: 1px solid #e2e8f0; vertical-align: top; }
    .lbl { font-weight: 700; color: #475569; width: 34%; background: #f8fafc; }
    .note { border: 1px dashed #cbd5e1; padding: 8px; font-size: 10px; color: #475569; border-radius: 6px; margin-top: 12px; }
    .sig { display: flex; justify-content: space-between; margin-top: 32px; font-size: 10px; }
    .sig div { border-top: 1px solid #94a3b8; width: 42%; text-align: center; padding-top: 4px; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div class="shop">${esc(shop.shopName || 'M K COMMUNICATION')}</div>
      <div>${esc(shop.address || '')}</div>
      <div>${esc(shop.phone ? `Ph: ${shop.phone}` : '')}</div>
    </div>
    <div style="text-align:right">
      <div style="font-size:10px;color:#64748b;font-weight:700;">SERVICE ACKNOWLEDGEMENT SLIP</div>
      <div class="ticket">${esc(ticket.ticketNumber)}</div>
      <div>${esc(formatDateTime(ticket.createdAt))}</div>
    </div>
  </div>
  <table class="grid">
    <tr><td class="lbl">Customer Name</td><td>${esc(ticket.customerName)}</td></tr>
    <tr><td class="lbl">Mobile Number</td><td>${esc(ticket.customerPhone || '—')}</td></tr>
    <tr><td class="lbl">Device &amp; Specs</td><td><strong>${esc(title)}</strong>${cfg !== '—' ? ` (${esc(cfg)})` : ''}</td></tr>
    <tr><td class="lbl">IMEI</td><td style="font-family:monospace;">${esc(ticket.imei || '—')}</td></tr>
    <tr><td class="lbl">Reported Problem</td><td>${esc(ticket.issueDescription || '—')}</td></tr>
    <tr><td class="lbl">Physical Condition</td><td>${esc(ticket.physicalCondition || '—')}</td></tr>
  </table>
  <div class="note">
    Please bring this slip when collecting your device. Data backup is the customer's responsibility prior to servicing.
  </div>
  <div class="sig">
    <div>Customer Signature</div>
    <div>Authorized Receiver</div>
  </div>
  <script>window.onload = function(){ window.focus(); window.print(); };</script>
</body>
</html>`;
  openPrintHtml(html);
}

export function printRepairServiceLabel(ticket: RepairTicket, shop: ShopConfig) {
  let barcodeSvg = '';
  const code = (ticket.ticketNumber || ticket.imei || '').trim();
  if (code) {
    try {
      const svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      JsBarcode(svgEl, code, { format: 'CODE128', width: 1.2, height: 22, displayValue: false, margin: 0 });
      barcodeSvg = svgEl.outerHTML;
    } catch {
      barcodeSvg = '';
    }
  }
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Repair Label ${esc(ticket.ticketNumber)}</title>
  <style>
    @page { size: 50mm 25mm; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; font-family: Arial, Helvetica, sans-serif; }
    .lbl { width: 50mm; height: 25mm; padding: 1.3mm 2mm; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; }
    .top { font-size: 6pt; font-weight: 900; text-transform: uppercase; display: flex; justify-content: space-between; }
    .mid { font-size: 6.5pt; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sub { font-size: 5.5pt; color: #111; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .bar { display: flex; justify-content: center; overflow: hidden; }
    .bar svg { max-width: 100%; height: auto; }
    .code { font-family: monospace; font-size: 6pt; font-weight: 800; text-align: center; }
  </style>
</head>
<body>
  <div class="lbl">
    <div class="top"><span>${esc(shop.shopName || 'SERVICE')}</span><span>${esc(ticket.ticketNumber)}</span></div>
    <div class="mid">${esc(getServiceTicketTitle(ticket))}</div>
    <div class="sub">${esc(ticket.customerName)} • ${esc(ticket.customerPhone || '')}</div>
    ${barcodeSvg ? `<div class="bar">${barcodeSvg}</div>` : ''}
    <div class="code">${esc(ticket.imei ? `IMEI ${ticket.imei}` : ticket.ticketNumber)}</div>
  </div>
  <script>window.onload = function(){ window.focus(); window.print(); };</script>
</body>
</html>`;
  openPrintHtml(html);
}

export function printCustomerServiceInvoice(ticket: RepairTicket, shop: ShopConfig) {
  const totals = getServiceInvoiceTotals(ticket);
  const title = getServiceTicketTitle(ticket);
  const invNo = ticket.serviceInvoiceNumber || `SINV-${ticket.ticketNumber}`;
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Service Invoice ${esc(invNo)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 12px; }
    .hdr { display: flex; justify-content: space-between; border-bottom: 2px solid #134E35; padding-bottom: 10px; margin-bottom: 16px; }
    .shop { font-size: 18px; font-weight: 900; color: #134E35; text-transform: uppercase; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; letter-spacing: 0.4px; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .totals { width: 260px; margin-left: auto; border-collapse: collapse; }
    .totals td { border: none; border-bottom: 1px solid #e2e8f0; padding: 6px 4px; }
    .grand td { font-size: 14px; font-weight: 800; border-top: 2px solid #0f172a; border-bottom: 2px solid #0f172a; }
    .foot { margin-top: 24px; font-size: 10px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 8px; }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <div class="shop">${esc(shop.shopName || 'M K COMMUNICATION')}</div>
      <div>${esc(shop.address || '')}</div>
      <div>${esc([shop.phone ? `Ph: ${shop.phone}` : '', shop.gstin ? `GSTIN: ${shop.gstin}` : ''].filter(Boolean).join(' • '))}</div>
    </div>
    <div style="text-align:right">
      <div style="font-size:11px;color:#64748b;font-weight:700;">REPAIR SERVICE INVOICE</div>
      <div style="font-family:monospace;font-size:15px;font-weight:800;">${esc(invNo)}</div>
      <div>Ticket: <strong>${esc(ticket.ticketNumber)}</strong></div>
      <div>Date: ${esc(formatDate(ticket.completedAt || ticket.updatedAt))}</div>
    </div>
  </div>
  <table>
    <tr>
      <th style="width:50%">Customer Details</th>
      <th style="width:50%">Device Details</th>
    </tr>
    <tr>
      <td>
        <strong>${esc(ticket.customerName)}</strong><br/>
        Mobile: ${esc(ticket.customerPhone || '—')}<br/>
        Payment Mode: ${esc(ticket.paymentMode || 'Pending')}
      </td>
      <td>
        <strong>${esc(title)}</strong><br/>
        IMEI: <span style="font-family:monospace;">${esc(ticket.imei || '—')}</span><br/>
        Warranty: ${esc(ticket.repairWarranty || 'No Warranty')}
      </td>
    </tr>
  </table>
  <table>
    <thead>
      <tr>
        <th>Service Summary</th>
        <th class="num" style="width:130px;">Amount</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>
          <strong>Reported Problem:</strong> ${esc(ticket.issueDescription || '—')}<br/>
          <strong>Service Performed:</strong> ${esc(ticket.finalRepairDescription || ticket.repairDescription || '—')}<br/>
          <strong>Components / Parts Replaced:</strong> ${esc(ticket.componentsReplaced || ticket.sparePartsUsed || '—')}
        </td>
        <td class="num"><strong>${esc(formatCurrency(totals.subtotal))}</strong></td>
      </tr>
    </tbody>
  </table>
  <table class="totals">
    <tr><td>Service &amp; Parts Charge</td><td class="num">${esc(formatCurrency(totals.subtotal))}</td></tr>
    <tr><td>Tax (${esc(totals.taxRate)}%)</td><td class="num">${esc(formatCurrency(totals.taxAmount))}</td></tr>
    <tr class="grand"><td>Total Amount</td><td class="num">${esc(formatCurrency(totals.total))}</td></tr>
    <tr><td>Paid Amount</td><td class="num" style="color:#134E35;font-weight:700;">${esc(formatCurrency(totals.paid))}</td></tr>
    <tr><td>Balance Due</td><td class="num" style="color:${totals.balance > 0 ? '#e11d48' : '#334155'};font-weight:700;">${esc(formatCurrency(totals.balance))}</td></tr>
  </table>
  <div class="foot">Thank you for choosing ${esc(shop.shopName || 'M K Communication')}. This is a computer-generated repair service invoice.</div>
  <script>window.onload = function(){ window.focus(); window.print(); };</script>
</body>
</html>`;
  openPrintHtml(html);
}

function buildCustomerServiceInvoiceJsPdf(ticket: RepairTicket, shop: ShopConfig): { doc: jsPDF; filename: string } {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const totals = getServiceInvoiceTotals(ticket);
  const title = getServiceTicketTitle(ticket);
  const invNo = ticket.serviceInvoiceNumber || `SINV-${ticket.ticketNumber}`;

  doc.setFontSize(16);
  doc.setTextColor(19, 78, 53);
  doc.text(shop.shopName || 'M K COMMUNICATION', 40, 44);
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    [shop.address || '', shop.phone ? `Ph: ${shop.phone}` : '', shop.gstin ? `GSTIN: ${shop.gstin}` : '']
      .filter(Boolean)
      .join(' • '),
    40,
    58
  );

  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('REPAIR SERVICE INVOICE', 400, 44);
  doc.setFontSize(10);
  doc.text(`Invoice #: ${invNo}`, 400, 60);
  doc.text(`Ticket ID: ${ticket.ticketNumber}`, 400, 74);
  doc.text(`Date: ${formatDate(ticket.completedAt || ticket.updatedAt)}`, 400, 88);

  autoTable(doc, {
    startY: 112,
    head: [['Customer Details', 'Device Details']],
    body: [
      [
        `${ticket.customerName}\nMobile: ${ticket.customerPhone || '—'}\nPayment: ${ticket.paymentMode || 'Pending'}`,
        `${title}\nIMEI: ${ticket.imei || '—'}\nWarranty: ${ticket.repairWarranty || 'No Warranty'}`
      ]
    ]
  });

  const yAfterInfo = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 180;

  autoTable(doc, {
    startY: yAfterInfo + 16,
    head: [['Description', 'Details', 'Amount']],
    body: [
      ['Reported Problem', ticket.issueDescription || '—', ''],
      ['Service Performed', ticket.finalRepairDescription || ticket.repairDescription || '—', ''],
      ['Parts / Components', ticket.componentsReplaced || ticket.sparePartsUsed || '—', formatCurrency(totals.subtotal)],
      [`Tax (${totals.taxRate}%)`, '', formatCurrency(totals.taxAmount)],
      ['Total Amount', '', formatCurrency(totals.total)],
      ['Paid Amount', ticket.paymentMode || '—', formatCurrency(totals.paid)],
      ['Balance Due', '', formatCurrency(totals.balance)]
    ]
  });

  return { doc, filename: `${invNo}.pdf` };
}

export function buildCustomerServiceInvoicePdfBlob(ticket: RepairTicket, shop: ShopConfig): Blob {
  return buildCustomerServiceInvoiceJsPdf(ticket, shop).doc.output('blob');
}

export function exportCustomerServiceInvoicePdf(ticket: RepairTicket, shop: ShopConfig) {
  const { doc, filename } = buildCustomerServiceInvoiceJsPdf(ticket, shop);
  doc.save(filename);
}

export function buildCustomerServiceNotificationMessage(ticket: RepairTicket, shop: ShopConfig): string {
  const totals = getServiceInvoiceTotals(ticket);
  const title = getServiceTicketTitle(ticket);
  const invNo = ticket.serviceInvoiceNumber || `SINV-${ticket.ticketNumber}`;
  return [
    `Hello ${ticket.customerName},`,
    `Your device ${title} (Ticket: ${ticket.ticketNumber}) is repaired and ready for pickup at ${shop.shopName || 'M K Communication'}.`,
    `Invoice #: ${invNo}`,
    `Service: ${ticket.finalRepairDescription || ticket.repairDescription || ticket.issueDescription}`,
    `Total: ${formatCurrency(totals.total)} | Paid: ${formatCurrency(totals.paid)} | Balance Due: ${formatCurrency(totals.balance)}`,
    ticket.repairWarranty ? `Warranty: ${ticket.repairWarranty}` : '',
    shop.phone ? `Contact: ${shop.phone}` : ''
  ]
    .filter(Boolean)
    .join('\n');
}
