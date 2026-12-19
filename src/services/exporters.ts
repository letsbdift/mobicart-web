import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PhoneDevice, RepairTicket, ShopConfig, Transaction } from '../types/models';
import { formatCurrency, formatDate } from './gstAndMath';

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

export function exportSaleInvoicePdf(
  txn: Transaction,
  dev: PhoneDevice | undefined,
  shop: ShopConfig,
  isThermal80mm = false
) {
  const doc = isThermal80mm
    ? new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, 210] })
    : new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  const shopTitle = shop.shopName || 'M K COMMUNICATION';
  if (isThermal80mm) {
    let y = 10;
    doc.setFontSize(11);
    doc.text(shopTitle, 40, y, { align: 'center' });
    y += 5;
    doc.setFontSize(7.5);
    if (shop.gstin) {
      doc.text(`GSTIN: ${shop.gstin}`, 40, y, { align: 'center' });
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
    doc.text(`IMEI: ${txn.imei}`, 4, y);
    y += 5;
    doc.text(`Selling Price: ${formatCurrency(txn.amount)}`, 4, y);
    y += 4;
    doc.text(`Mode: ${txn.paymentMode} | Paid: ${formatCurrency(txn.paidAmount)}`, 4, y);
    y += 4;
    if (txn.dueAmount > 0) {
      doc.text(`Balance Due: ${formatCurrency(txn.dueAmount)}`, 4, y);
      y += 4;
    }
    doc.text(`Warranty: ${txn.warrantyDays} Days`, 4, y);
    y += 6;
    doc.text(shop.invoiceFooter || 'Thank you!', 40, y, { align: 'center' });
    doc.save(`${txn.invoiceNumber}_80mm.pdf`);
    return;
  }

  doc.setFontSize(18);
  doc.text(shopTitle, 40, 44);
  doc.setFontSize(9.5);
  doc.text(`${shop.address} | Ph: ${shop.phone}`, 40, 60);
  if (shop.gstin || txn.gstNumber) {
    doc.text(`GSTIN: ${txn.gstNumber || shop.gstin}`, 40, 74);
  }
  doc.setFontSize(12);
  doc.text(`TAX / RETAIL INVOICE: ${txn.invoiceNumber}`, 40, 100);
  doc.setFontSize(10);
  doc.text(`Date: ${formatDate(txn.timestamp)}   |   Warranty: ${txn.warrantyDays} Days`, 40, 116);

  autoTable(doc, {
    startY: 132,
    head: [['Customer Name', 'Mobile Number', 'IMEI Number', 'Model Name', 'Storage', 'RAM', 'Selling Price']],
    body: [
      [
        txn.partyName,
        txn.partyPhone || '-',
        txn.imei,
        dev ? `${dev.brand} ${dev.model}` : txn.itemTitle,
        dev?.storage || '-',
        dev?.ram || '-',
        formatCurrency(txn.amount)
      ]
    ],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [19, 78, 53] }
  });

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
  doc.setFontSize(10);
  doc.text(`Payment Mode: ${txn.paymentMode}   |   Paid: ${formatCurrency(txn.paidAmount)}   |   Due: ${formatCurrency(txn.dueAmount)}`, 40, finalY);
  if (txn.gstAmount) {
    doc.text(
      `GST (${txn.gstTreatment === 'margin_scheme' ? 'Sec 32(5) Margin Scheme' : 'Standard 18%'}): ${formatCurrency(txn.gstAmount)}`,
      40,
      finalY + 16
    );
  }
  doc.setFontSize(9);
  doc.text(shop.invoiceFooter || 'Thank you for your business!', 40, finalY + 42);
  doc.save(`${txn.invoiceNumber}_A4.pdf`);
}

export function exportShapathPatraPdf(
  dev: PhoneDevice,
  shop: ShopConfig,
  lang: 'English' | 'Hindi' | 'Bilingual' = 'Bilingual'
) {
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
  if (dev.sellerSignatureUrl && dev.sellerSignatureUrl.startsWith('data:image')) {
    try {
      doc.addImage(dev.sellerSignatureUrl, 'PNG', 140, y - 5, 130, 50);
    } catch {
      // ignore invalid image
    }
  }
  doc.save(`Shapath_Patra_${dev.imei}.pdf`);
}

export function exportRepairServicePdf(ticket: RepairTicket, shop: ShopConfig) {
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
  doc.save(`${ticket.ticketNumber}.pdf`);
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

export function shareWhatsAppText(text: string) {
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}
