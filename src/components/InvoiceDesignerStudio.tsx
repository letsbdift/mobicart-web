import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Copy,
  Download,
  FileText,
  Layers,
  Palette,
  Pencil,
  Printer,
  RotateCcw,
  Save,
  Sliders,
  Trash2,
  Upload,
  Wallet
} from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import type {
  InvoiceDocType,
  InvoiceSectionKey,
  InvoiceStudioConfig,
  InvoiceTemplateConfig,
  SavedInvoiceTemplate
} from '../types/models';
import {
  INVOICE_DOC_TYPES,
  SECTION_LABELS,
  buildBaseTemplateConfig,
  downloadInvoiceSamplePdf,
  formatSampleInvoiceNumber,
  getEffectiveOrientation,
  getPaperDimensionsLabel,
  getPredefinedTemplates,
  getSampleInvoiceData,
  getThermalSettings,
  numberToIndianWords,
  printInvoiceFromTemplate,
  resolveInvoiceTemplate,
  resolvePaymentStatusLabel
} from '../services/invoiceTemplates';
import { formatCurrency, formatDate } from '../services/gstAndMath';

type EditorTab = 'business' | 'appearance' | 'numbering' | 'fields' | 'payment' | 'terms' | 'advanced';

const COLOR_PRESETS = [
  { label: 'Charcoal', hex: '#171717' },
  { label: 'Emerald', hex: '#134E35' },
  { label: 'Navy', hex: '#1E2E42' },
  { label: 'Espresso', hex: '#4A3728' },
  { label: 'Slate', hex: '#334155' },
  { label: 'Burgundy', hex: '#7C2D12' }
];

function compressImageToDataUrl(file: File, maxDim = 420): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/png', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const InvoiceDesignerStudio: React.FC = () => {
  const { shopConfig, branches, saveShopConfig, showToast } = useMobiCart();

  const [docType, setDocType] = useState<InvoiceDocType>('sales_invoice');
  const [selectedBranchId, setSelectedBranchId] = useState<string>('ALL');
  const [editorTab, setEditorTab] = useState<EditorTab>('business');
  const [saving, setSaving] = useState(false);

  // Template management state
  const [newTemplateName, setNewTemplateName] = useState('');
  const [showSaveTpl, setShowSaveTpl] = useState(false);
  const [renamingTplId, setRenamingTplId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);

  const selectedBranch = useMemo(
    () => (selectedBranchId !== 'ALL' ? branches.find((b) => b.id === selectedBranchId) : undefined),
    [selectedBranchId, branches]
  );

  const studio: InvoiceStudioConfig = useMemo(
    () =>
      shopConfig.invoiceStudio || {
        templates: [],
        defaultTemplateByDoc: {},
        branchAssignments: {},
        branchConfigs: {},
        defaultConfigs: {}
      },
    [shopConfig.invoiceStudio]
  );

  const builtInTemplates = useMemo(() => getPredefinedTemplates(shopConfig, docType), [shopConfig, docType]);
  const customTemplates = useMemo(
    () => (studio.templates || []).filter((t) => t.docType === docType),
    [studio.templates, docType]
  );
  const allTemplates = useMemo(() => [...builtInTemplates, ...customTemplates], [builtInTemplates, customTemplates]);

  const [cfg, setCfg] = useState<InvoiceTemplateConfig>(() =>
    resolveInvoiceTemplate(shopConfig, docType, selectedBranchId, branches)
  );

  // Reload active config whenever docType or selectedBranchId changes
  useEffect(() => {
    const resolved = resolveInvoiceTemplate(shopConfig, docType, selectedBranchId, branches);
    setCfg(resolved);
    const assignedId =
      selectedBranchId !== 'ALL'
        ? studio.branchAssignments?.[selectedBranchId]?.[docType]
        : studio.defaultTemplateByDoc?.[docType];
    setActiveTemplateId(assignedId || null);
    setRenamingTplId(null);
  }, [docType, selectedBranchId]);

  const persistStudio = async (nextStudio: InvoiceStudioConfig, extraShopPatch?: Partial<typeof shopConfig>) => {
    setSaving(true);
    try {
      await saveShopConfig({
        ...shopConfig,
        ...(extraShopPatch || {}),
        invoiceStudio: nextStudio
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveChanges = async () => {
    const nextStudio: InvoiceStudioConfig = {
      ...studio,
      branchConfigs: { ...(studio.branchConfigs || {}) },
      defaultConfigs: { ...(studio.defaultConfigs || {}) }
    };
    if (selectedBranchId !== 'ALL') {
      nextStudio.branchConfigs[selectedBranchId] = {
        ...(nextStudio.branchConfigs[selectedBranchId] || {}),
        [docType]: cfg
      };
    } else {
      nextStudio.defaultConfigs[docType] = cfg;
    }

    const legacyPatch =
      docType === 'sales_invoice' && selectedBranchId === 'ALL'
        ? {
            shopName: cfg.businessName || shopConfig.shopName,
            gstin: cfg.gstin || shopConfig.gstin,
            phone: cfg.phone || shopConfig.phone,
            email: cfg.email || shopConfig.email,
            address: cfg.address || shopConfig.address,
            invoiceFooter: cfg.thankYouMessage || shopConfig.invoiceFooter,
            defaultPrintFormat: cfg.paperSize.startsWith('Thermal') ? 'Thermal 80mm' : 'A4',
            invoiceDesign: {
              titleLabel: cfg.titleLabel,
              accentColor: cfg.primaryColor,
              headerNote: cfg.tagline,
              termsText: cfg.termsText,
              showGstin: Boolean(cfg.gstin),
              showAddress: Boolean(cfg.address),
              showPhone: Boolean(cfg.phone),
              showImei: cfg.fields.skuImei,
              showWarranty: cfg.fields.warranty,
              showTerms: Boolean(cfg.termsText),
              showSignatureBox: true,
              thermalWidthMm: cfg.paperSize === 'Thermal 58mm' ? (58 as const) : (80 as const)
            }
          }
        : undefined;

    await persistStudio(nextStudio, legacyPatch);
    showToast(
      `Saved ${INVOICE_DOC_TYPES.find((d) => d.key === docType)?.label} design for ${
        selectedBranch ? selectedBranch.name : 'All Branches (Default)'
      }`
    );
  };

  const handleResetToDefault = () => {
    const fresh = buildBaseTemplateConfig(shopConfig, docType, selectedBranch);
    setCfg(fresh);
    setActiveTemplateId(null);
    showToast('Reset editor to default layout — click Save Changes to apply');
  };

  const handlePreviewTemplate = (tpl: SavedInvoiceTemplate) => {
    setCfg({
      ...tpl.config,
      businessName: selectedBranch?.name || tpl.config.businessName || shopConfig.shopName,
      address: selectedBranch?.address || tpl.config.address || shopConfig.address,
      phone: selectedBranch?.phone || tpl.config.phone || shopConfig.phone,
      gstin: selectedBranch?.gstin || tpl.config.gstin || shopConfig.gstin
    });
    setActiveTemplateId(tpl.id);
    showToast(`Previewing "${tpl.name}" template`);
  };

  const handleSaveAsTemplate = async () => {
    const name = newTemplateName.trim();
    if (!name) {
      showToast('Enter a template name');
      return;
    }
    const newTpl: SavedInvoiceTemplate = {
      id: `tpl-${Date.now()}`,
      name,
      docType,
      builtIn: false,
      config: cfg,
      updatedAt: Date.now()
    };
    const nextStudio: InvoiceStudioConfig = {
      ...studio,
      templates: [...(studio.templates || []), newTpl]
    };
    await persistStudio(nextStudio);
    setActiveTemplateId(newTpl.id);
    setNewTemplateName('');
    setShowSaveTpl(false);
    showToast(`Saved reusable template "${name}"`);
  };

  const handleDuplicateTemplate = async (tpl: SavedInvoiceTemplate) => {
    const dup: SavedInvoiceTemplate = {
      ...tpl,
      id: `tpl-${Date.now()}`,
      name: `${tpl.name} (Copy)`,
      builtIn: false,
      updatedAt: Date.now()
    };
    await persistStudio({ ...studio, templates: [...(studio.templates || []), dup] });
    setActiveTemplateId(dup.id);
    showToast(`Duplicated "${tpl.name}"`);
  };

  const handleRenameTemplate = async (tplId: string) => {
    const nextName = renameText.trim();
    if (!nextName) return;
    const nextTemplates = (studio.templates || []).map((t) =>
      t.id === tplId ? { ...t, name: nextName, updatedAt: Date.now() } : t
    );
    await persistStudio({ ...studio, templates: nextTemplates });
    setRenamingTplId(null);
    setRenameText('');
    showToast('Template renamed');
  };

  const handleDeleteTemplate = async (tpl: SavedInvoiceTemplate) => {
    const nextTemplates = (studio.templates || []).filter((t) => t.id !== tpl.id);
    await persistStudio({ ...studio, templates: nextTemplates });
    if (activeTemplateId === tpl.id) setActiveTemplateId(null);
    showToast(`Deleted "${tpl.name}"`);
  };

  const handleSetDefaultTemplate = async (tplId: string) => {
    const nextStudio: InvoiceStudioConfig = {
      ...studio,
      defaultTemplateByDoc: { ...(studio.defaultTemplateByDoc || {}), [docType]: tplId }
    };
    await persistStudio(nextStudio);
    showToast('Default template updated');
  };

  const handleAssignToBranch = async (tplId: string) => {
    if (selectedBranchId === 'ALL') {
      showToast('Select a specific branch from the dropdown above first');
      return;
    }
    const nextStudio: InvoiceStudioConfig = {
      ...studio,
      branchAssignments: {
        ...(studio.branchAssignments || {}),
        [selectedBranchId]: {
          ...(studio.branchAssignments?.[selectedBranchId] || {}),
          [docType]: tplId
        }
      },
      branchConfigs: {
        ...(studio.branchConfigs || {}),
        [selectedBranchId]: {
          ...(studio.branchConfigs?.[selectedBranchId] || {})
        }
      }
    };
    // Clear direct override so the assigned template takes effect cleanly
    if (nextStudio.branchConfigs[selectedBranchId]) {
      delete nextStudio.branchConfigs[selectedBranchId]![docType];
    }
    await persistStudio(nextStudio);
    showToast(`Assigned template to ${selectedBranch?.name || selectedBranchId}`);
  };

  const handleUploadAsset = async (file: File | undefined, key: 'logoUrl' | 'signatureUrl' | 'sealUrl') => {
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, key === 'logoUrl' ? 420 : 320);
      setCfg((prev) => ({ ...prev, [key]: dataUrl }));
      showToast('Image added — click Save Changes to persist');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed');
    }
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    setCfg((prev) => {
      const arr = [...prev.sectionOrder];
      const target = index + delta;
      if (target < 0 || target >= arr.length) return prev;
      [arr[index], arr[target]] = [arr[target], arr[index]];
      return { ...prev, sectionOrder: arr };
    });
  };

  const sampleData = useMemo(() => getSampleInvoiceData(docType, cfg, selectedBranch), [docType, cfg, selectedBranch]);
  const thermalCfg = useMemo(() => getThermalSettings(cfg), [cfg]);
  const isThermalLayout = cfg.layoutStyle === 'thermal';
  const isThermal = isThermalLayout || cfg.paperSize === 'Thermal 80mm' || cfg.paperSize === 'Thermal 58mm';
  const orientation = getEffectiveOrientation(cfg);
  const paperDimLabel = isThermalLayout ? `${thermalCfg.paperWidthMm} mm roll (auto height)` : getPaperDimensionsLabel(cfg);
  const isLandscape = orientation === 'landscape';
  const paperAspectStyle: React.CSSProperties | undefined = isThermal
    ? undefined
    : (() => {
        const [w, h] =
          cfg.paperSize === 'A5' ? [148, 210] : cfg.paperSize === 'Letter' ? [8.5, 11] : [210, 297];
        return { minHeight: isLandscape ? '300px' : '460px', aspectRatio: isLandscape ? `${h} / ${w}` : `${w} / ${h}` };
      })();
  const paperSizeWidthClass =
    cfg.paperSize === 'Thermal 58mm' || (isThermalLayout && thermalCfg.paperWidthMm === 58)
      ? 'w-full max-w-[235px]'
      : cfg.paperSize === 'Thermal 80mm' || isThermalLayout
        ? 'w-full max-w-[310px]'
        : cfg.paperSize === 'A5'
          ? isLandscape
            ? 'w-full max-w-[490px]'
            : 'w-full max-w-[380px]'
          : 'w-full max-w-full';
  const updateThermal = <K extends keyof typeof thermalCfg>(key: K, value: (typeof thermalCfg)[K]) => {
    setCfg((prev) => ({
      ...prev,
      thermal: { ...getThermalSettings(prev), [key]: value },
      ...(key === 'paperWidthMm' ? { paperSize: value === 58 ? 'Thermal 58mm' : 'Thermal 80mm' } : {})
    }));
  };
  const fontClass = cfg.fontFamily === 'serif' ? 'font-serif' : cfg.fontFamily === 'mono' ? 'font-mono' : 'font-sans';
  const previewPaddingClass = cfg.marginSize === 'compact' ? 'p-3' : cfg.marginSize === 'spacious' ? 'p-7' : 'p-5';
  const sectionGapClass = cfg.sectionSpacing === 'compact' ? 'space-y-2' : cfg.sectionSpacing === 'relaxed' ? 'space-y-5' : 'space-y-3';
  const boxBorderStyle: React.CSSProperties =
    cfg.borderStyle === 'none'
      ? { border: '1px solid #e5e5e5' }
      : cfg.borderStyle === 'strong'
        ? { border: `1.5px solid ${cfg.primaryColor}` }
        : { border: '1px solid #a3a3a3' };
  const gridBorderColor = cfg.borderStyle === 'strong' ? '#222222' : '#737373';

  const qrPayload =
    cfg.payment.showUpiQr && cfg.payment.upiId
      ? `upi://pay?pa=${encodeURIComponent(cfg.payment.upiId)}&pn=${encodeURIComponent(cfg.businessName)}&am=${sampleData.grandTotal}&cu=INR`
      : `${sampleData.invoiceNumber}|${cfg.businessName}|${sampleData.grandTotal}`;

  const editorTabs: { key: EditorTab; label: string; icon: React.ReactNode }[] = [
    { key: 'business', label: 'Business', icon: <Building2 className="h-3.5 w-3.5" /> },
    { key: 'appearance', label: 'Appearance', icon: <Palette className="h-3.5 w-3.5" /> },
    { key: 'numbering', label: 'Numbering', icon: <FileText className="h-3.5 w-3.5" /> },
    { key: 'fields', label: 'Fields', icon: <Sliders className="h-3.5 w-3.5" /> },
    { key: 'payment', label: 'Payment', icon: <Wallet className="h-3.5 w-3.5" /> },
    { key: 'terms', label: 'Terms', icon: <FileText className="h-3.5 w-3.5" /> },
    { key: 'advanced', label: 'Advanced', icon: <Layers className="h-3.5 w-3.5" /> }
  ];

  const renderPreviewSection = (sec: InvoiceSectionKey) => {
    if (sec === 'customer' && cfg.fields.customerDetails) {
      return (
        <div
          key={sec}
          style={{ ...boxBorderStyle, textAlign: cfg.textAlign }}
          className="rounded-lg bg-[#FAFAFA] px-3 py-2 text-[9.5px] text-[#262626]"
        >
          <strong>{docType === 'purchase_receipt' ? 'Seller' : 'Customer'}:</strong> {sampleData.partyName} &nbsp;|&nbsp;{' '}
          <strong>Ph:</strong> {sampleData.partyPhone}
        </div>
      );
    }

    if (sec === 'items') {
      const isGrid = cfg.tableStyle === 'grid';
      const thStyle: React.CSSProperties =
        cfg.tableStyle === 'minimal'
          ? { color: cfg.primaryColor, borderBottom: `2px solid ${cfg.primaryColor}`, background: 'transparent' }
          : {
              color: '#FFFFFF',
              background: cfg.primaryColor,
              ...(isGrid ? { border: `1px solid ${gridBorderColor}` } : {})
            };
      const tdBorderStyle: React.CSSProperties | undefined = isGrid
        ? { border: `1px solid ${gridBorderColor}` }
        : undefined;
      return (
        <table key={sec} className="w-full border-collapse text-[9.5px]">
          <thead>
            <tr>
              {cfg.fields.productName && (
                <th style={{ ...thStyle, width: `${cfg.columnWidths.item}%` }} className="px-2 py-1.5 text-left">
                  Item
                </th>
              )}
              {cfg.fields.skuImei && !isThermal && (
                <th style={{ ...thStyle, width: `${cfg.columnWidths.imei}%` }} className="px-2 py-1.5 text-left">
                  SKU / IMEI
                </th>
              )}
              {cfg.fields.quantity && (
                <th style={{ ...thStyle, width: `${cfg.columnWidths.qty}%` }} className="px-2 py-1.5 text-right">
                  Qty
                </th>
              )}
              {cfg.fields.price && (
                <th style={{ ...thStyle, width: `${cfg.columnWidths.price}%` }} className="px-2 py-1.5 text-right">
                  Rate
                </th>
              )}
              <th style={{ ...thStyle, width: `${cfg.columnWidths.amount}%` }} className="px-2 py-1.5 text-right">
                Amt
              </th>
            </tr>
          </thead>
          <tbody>
            {sampleData.items.map((it, idx) => (
              <tr
                key={idx}
                className={
                  cfg.tableStyle === 'striped' && idx % 2 === 1
                    ? 'bg-[#F5F5F5]'
                    : isGrid
                      ? ''
                      : 'border-b border-[#D4D4D4]'
                }
              >
                {cfg.fields.productName && (
                  <td style={tdBorderStyle} className="px-2 py-2">
                    <div className="flex items-center gap-1.5">
                      {cfg.fields.productImage && (
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[#EAEAEA] text-[8px] text-[#737373]">IMG</span>
                      )}
                      <div>
                        <p className="font-semibold text-[#171717]">{it.name}</p>
                        {isThermal && cfg.fields.skuImei && it.imei && (
                          <p className="font-mono text-[8.5px] text-[#525252]">IMEI: {it.imei}</p>
                        )}
                      </div>
                    </div>
                  </td>
                )}
                {cfg.fields.skuImei && !isThermal && (
                  <td style={tdBorderStyle} className="px-2 py-2 font-mono text-[9px] text-[#525252]">
                    {it.imei || '—'}
                  </td>
                )}
                {cfg.fields.quantity && (
                  <td style={tdBorderStyle} className="px-2 py-2 text-right">{it.qty}</td>
                )}
                {cfg.fields.price && (
                  <td style={tdBorderStyle} className="px-2 py-2 text-right">{formatCurrency(it.rate)}</td>
                )}
                <td style={tdBorderStyle} className="px-2 py-2 text-right font-bold text-[#171717]">{formatCurrency(it.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    if (sec === 'totals') {
      return (
        <div key={sec} className="flex flex-wrap items-start justify-between gap-2 border-t border-[#E5E5E5] pt-2 text-[9.5px]">
          <div className="space-y-0.5 text-[#404040]">
            {cfg.fields.paymentStatus && (
              <p>
                <strong>Status:</strong>{' '}
                <span className="rounded-full bg-[#DCF2E4] px-2 py-0.5 text-[8.5px] font-bold text-[#23613D]">
                  {sampleData.paymentStatus}
                </span>{' '}
                <span className="text-[#646464]">({sampleData.paymentMode})</span>
              </p>
            )}
            {cfg.fields.warranty && Boolean(sampleData.warrantyDays) && (
              <p><strong>Warranty:</strong> {sampleData.warrantyDays} Days</p>
            )}
          </div>
          <div className="min-w-[140px] space-y-0.5 text-right">
            {cfg.fields.subtotal && <p className="text-[#525252]">Subtotal: {formatCurrency(sampleData.subtotal)}</p>}
            {cfg.fields.discount && sampleData.discount > 0 && (
              <p className="text-[#23613D]">Discount: -{formatCurrency(sampleData.discount)}</p>
            )}
            {cfg.fields.gst && sampleData.gstAmount > 0 && (
              <p className="text-[#525252]">{sampleData.gstLabel || 'GST'}: {formatCurrency(sampleData.gstAmount)}</p>
            )}
            {cfg.fields.grandTotal && (
              <p className="pt-0.5 text-xs font-extrabold" style={{ color: cfg.primaryColor }}>
                Total: {formatCurrency(sampleData.grandTotal)}
              </p>
            )}
          </div>
        </div>
      );
    }

    if (sec === 'payment' && (cfg.payment.showBankDetails || cfg.payment.upiId || cfg.fields.qrCode)) {
      const hasBank =
        cfg.payment.showBankDetails &&
        (cfg.payment.bankName || cfg.payment.accountNumber || cfg.payment.ifscCode || cfg.payment.accountHolder);
      if (!hasBank && !cfg.payment.upiId && !cfg.fields.qrCode) return null;
      return (
        <div
          key={sec}
          style={boxBorderStyle}
          className="flex items-center justify-between gap-3 rounded-lg bg-[#FAFAFA] px-3 py-2 text-[9px] text-[#404040]"
        >
          <div className="space-y-0.5">
            <p className="font-bold text-[#171717]">Payment Details</p>
            {cfg.payment.bankName && <p>Bank: {cfg.payment.bankName}{cfg.payment.bankBranch ? ` (${cfg.payment.bankBranch})` : ''}</p>}
            {cfg.payment.accountHolder && <p>A/C Name: {cfg.payment.accountHolder}</p>}
            {cfg.payment.accountNumber && <p>A/C No: <span className="font-mono">{cfg.payment.accountNumber}</span>{cfg.payment.ifscCode ? ` · IFSC: ${cfg.payment.ifscCode}` : ''}</p>}
            {cfg.payment.upiId && <p>UPI ID: <span className="font-mono font-semibold">{cfg.payment.upiId}</span></p>}
          </div>
          {(cfg.fields.qrCode || cfg.payment.showUpiQr) && (
            <div className="shrink-0 rounded bg-white p-1 border border-[#E2E2E2] text-center">
              <QRCodeSVG value={qrPayload} size={isThermal ? 44 : 52} />
              <p className="mt-0.5 text-[7.5px] font-semibold text-[#525252]">
                {cfg.payment.showUpiQr && cfg.payment.upiId ? 'Scan to Pay' : 'Verify Invoice'}
              </p>
            </div>
          )}
        </div>
      );
    }

    if (sec === 'terms') {
      const hasAny = cfg.warrantyTerms || cfg.returnPolicy || cfg.termsText;
      if (!hasAny) return null;
      return (
        <div key={sec} style={{ color: cfg.secondaryColor, textAlign: cfg.textAlign }} className="space-y-0.5 text-[8.5px] leading-snug">
          {cfg.warrantyTerms && <p><strong>Warranty:</strong> {cfg.warrantyTerms}</p>}
          {cfg.returnPolicy && <p><strong>Return Policy:</strong> {cfg.returnPolicy}</p>}
          {cfg.termsText && <p><strong>Terms:</strong> {cfg.termsText}</p>}
        </div>
      );
    }

    if (sec === 'signatures' && !isThermal) {
      return (
        <div key={sec} className="flex items-end justify-between gap-4 pt-4 text-[9px] text-[#525252]">
          <div>
            <div className="h-7" />
            <div className="border-t border-[#BDBDBD] pt-1">Customer Signature</div>
          </div>
          <div className="flex items-end gap-2 text-right">
            {cfg.sealUrl && <img src={cfg.sealUrl} alt="Seal" className="h-10 w-10 object-contain opacity-90" />}
            <div>
              {cfg.signatureUrl ? (
                <img src={cfg.signatureUrl} alt="Signature" className="mx-auto h-8 max-w-[100px] object-contain" />
              ) : (
                <div className="h-7" />
              )}
              <div className="border-t border-[#BDBDBD] pt-1">Authorized Signatory</div>
            </div>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-4">
      {/* Top Bar: Document Type Tabs + Branch Scope Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[#DCDCDC] bg-[#EEEEEE] p-3">
        <div className="flex flex-wrap items-center gap-1">
          {INVOICE_DOC_TYPES.map((d) => (
            <button
              key={d.key}
              type="button"
              onClick={() => setDocType(d.key)}
              className={`min-h-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                docType === d.key ? 'bg-[#171717] text-white' : 'text-[#525252] hover:bg-[#E2E2E2] hover:text-[#171717]'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-[#525252]">Editing for:</span>
          <select
            aria-label="Select branch for invoice design"
            value={selectedBranchId}
            onChange={(e) => setSelectedBranchId(e.target.value)}
            className="h-9 rounded-full border border-[#CFCFCF] bg-white px-3.5 text-xs font-semibold text-[#171717]"
          >
            <option value="ALL">All Branches (Default)</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.code || b.id})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Template Management Bar */}
      <div className="space-y-2.5 rounded-[18px] border border-[#E2E2E2] bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-[#646464]">Templates:</span>
            {allTemplates.map((tpl) => {
              const isSelected = activeTemplateId === tpl.id;
              const isDefault = studio.defaultTemplateByDoc?.[docType] === tpl.id;
              const isAssignedHere =
                selectedBranchId !== 'ALL' && studio.branchAssignments?.[selectedBranchId]?.[docType] === tpl.id;
              return (
                <div key={tpl.id} className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handlePreviewTemplate(tpl)}
                    className={`min-h-0 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                      isSelected
                        ? 'border-[#171717] bg-[#171717] text-white'
                        : 'border-[#D4D4D4] bg-[#F5F5F5] text-[#404040] hover:border-[#171717]'
                    }`}
                  >
                    {tpl.name}
                    {isDefault && <span className="ml-1 text-[9.5px] opacity-80">★</span>}
                    {isAssignedHere && <span className="ml-1 text-[9.5px] opacity-80">• Branch</span>}
                  </button>
                  {!tpl.builtIn && isSelected && (
                    <div className="inline-flex items-center gap-0.5">
                      <button type="button" title="Duplicate template" onClick={() => handleDuplicateTemplate(tpl)} className="min-h-0 rounded-full p-1 text-[#525252] hover:bg-[#EFEFEF]"><Copy className="h-3 w-3" /></button>
                      <button type="button" title="Rename template" onClick={() => { setRenamingTplId(tpl.id); setRenameText(tpl.name); }} className="min-h-0 rounded-full p-1 text-[#525252] hover:bg-[#EFEFEF]"><Pencil className="h-3 w-3" /></button>
                      <button type="button" title="Delete template" onClick={() => handleDeleteTemplate(tpl)} className="min-h-0 rounded-full p-1 text-[#A52A2A] hover:bg-[#FDE3E3]"><Trash2 className="h-3 w-3" /></button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {activeTemplateId && (
              <>
                <button
                  type="button"
                  onClick={() => handleSetDefaultTemplate(activeTemplateId)}
                  className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#171717] hover:bg-[#EFEFEF]"
                >
                  Set Default
                </button>
                {selectedBranchId !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => handleAssignToBranch(activeTemplateId)}
                    className="min-h-0 rounded-full border border-[#CFCFCF] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#171717] hover:bg-[#EFEFEF]"
                  >
                    Assign to {selectedBranch?.code || 'Branch'}
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => setShowSaveTpl((v) => !v)}
              className="min-h-0 rounded-full bg-[#EFEFEF] px-3 py-1 text-[11px] font-semibold text-[#171717] hover:bg-[#DFDFDF]"
            >
              + Save as Template
            </button>
          </div>
        </div>

        {showSaveTpl && (
          <div className="flex flex-wrap gap-2 border-t border-[#E5E5E5] pt-2.5">
            <input
              value={newTemplateName}
              onChange={(e) => setNewTemplateName(e.target.value)}
              placeholder="Template name (e.g. MK Thermal Clean)"
              className="h-9 min-w-[200px] flex-1 rounded-xl border px-3 text-xs"
            />
            <button type="button" onClick={handleSaveAsTemplate} className="min-h-0 h-9 rounded-xl bg-[#171717] px-4 text-xs font-semibold text-white">Save Template</button>
            <button type="button" onClick={() => setShowSaveTpl(false)} className="min-h-0 h-9 rounded-xl border px-3 text-xs font-semibold">Cancel</button>
          </div>
        )}

        {renamingTplId && (
          <div className="flex flex-wrap gap-2 border-t border-[#E5E5E5] pt-2.5">
            <input value={renameText} onChange={(e) => setRenameText(e.target.value)} placeholder="New template name" className="h-9 min-w-[200px] flex-1 rounded-xl border px-3 text-xs" />
            <button type="button" onClick={() => handleRenameTemplate(renamingTplId)} className="min-h-0 h-9 rounded-xl bg-[#171717] px-4 text-xs font-semibold text-white">Rename</button>
            <button type="button" onClick={() => setRenamingTplId(null)} className="min-h-0 h-9 rounded-xl border px-3 text-xs font-semibold">Cancel</button>
          </div>
        )}
      </div>

      {/* Main Split: Left Customization Controls | Right Sticky Live Preview */}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.08fr)_minmax(380px,0.92fr)]">
        {/* LEFT EDITOR */}
        <div className="space-y-4 rounded-[20px] border border-[#E2E2E2] bg-white p-4 sm:p-5">
          {/* Sub-Tabs */}
          <div className="flex gap-1 overflow-x-auto border-b border-[#E5E5E5] pb-2">
            {editorTabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setEditorTab(t.key)}
                className={`inline-flex min-h-0 shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-semibold transition ${
                  editorTab === t.key ? 'bg-[#171717] text-white' : 'text-[#525252] hover:bg-[#EFEFEF]'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>

          {/* BUSINESS DETAILS */}
          {editorTab === 'business' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold">Business Name</label>
                  <input value={cfg.businessName} onChange={(e) => setCfg({ ...cfg, businessName: e.target.value })} className="h-10 w-full rounded-xl border px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Document Title</label>
                  <input value={cfg.titleLabel} onChange={(e) => setCfg({ ...cfg, titleLabel: e.target.value })} className="h-10 w-full rounded-xl border px-3 text-sm" />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-semibold">Header Tagline</label>
                  <input value={cfg.tagline} onChange={(e) => setCfg({ ...cfg, tagline: e.target.value })} className="h-10 w-full rounded-xl border px-3 text-sm" />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-semibold">Address</label>
                  <input value={cfg.address} onChange={(e) => setCfg({ ...cfg, address: e.target.value })} className="h-10 w-full rounded-xl border px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Contact Phone</label>
                  <input value={cfg.phone} onChange={(e) => setCfg({ ...cfg, phone: e.target.value })} className="h-10 w-full rounded-xl border px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Email</label>
                  <input value={cfg.email} onChange={(e) => setCfg({ ...cfg, email: e.target.value })} className="h-10 w-full rounded-xl border px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">GSTIN</label>
                  <input value={cfg.gstin} onChange={(e) => setCfg({ ...cfg, gstin: e.target.value.toUpperCase() })} className="h-10 w-full rounded-xl border px-3 text-sm uppercase" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">State Code</label>
                  <input value={cfg.stateCode || ''} onChange={(e) => setCfg({ ...cfg, stateCode: e.target.value })} placeholder="e.g. 29 (Karnataka)" className="h-10 w-full rounded-xl border px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">CIN / Reg No (Optional)</label>
                  <input value={cfg.cinNo || ''} onChange={(e) => setCfg({ ...cfg, cinNo: e.target.value.toUpperCase() })} placeholder="Optional corporate ID" className="h-10 w-full rounded-xl border px-3 text-sm uppercase" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Website (Optional)</label>
                  <input value={cfg.website || ''} onChange={(e) => setCfg({ ...cfg, website: e.target.value })} placeholder="e.g. www.yourstore.in" className="h-10 w-full rounded-xl border px-3 text-sm" />
                </div>
              </div>

              {/* Uploads: Logo, Digital Signature, Seal */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {(
                  [
                    { key: 'logoUrl', label: 'Business Logo' },
                    { key: 'signatureUrl', label: 'Digital Signature' },
                    { key: 'sealUrl', label: 'Company Seal / Stamp' }
                  ] as const
                ).map((asset) => (
                  <div key={asset.key} className="space-y-2 rounded-xl border border-[#E2E2E2] bg-[#F7F7F7] p-3 text-center">
                    <p className="font-semibold text-[#171717]">{asset.label}</p>
                    {cfg[asset.key] ? (
                      <div className="flex h-16 items-center justify-center rounded-lg border bg-white p-1">
                        <img src={cfg[asset.key]} alt={asset.label} className="max-h-14 max-w-full object-contain" />
                      </div>
                    ) : (
                      <div className="flex h-16 items-center justify-center rounded-lg border border-dashed border-[#CFCFCF] bg-white text-[10.5px] text-[#737373]">
                        Not uploaded
                      </div>
                    )}
                    <div className="flex justify-center gap-1.5">
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#171717] px-2.5 py-1 text-[10.5px] font-semibold text-white">
                        <Upload className="h-3 w-3" /> Upload
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => handleUploadAsset(e.target.files?.[0], asset.key)} />
                      </label>
                      {cfg[asset.key] && (
                        <button type="button" onClick={() => setCfg({ ...cfg, [asset.key]: '' })} className="min-h-0 rounded-full bg-[#FDE3E3] px-2.5 py-1 text-[10.5px] font-semibold text-[#A52A2A]">
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* APPEARANCE */}
          {editorTab === 'appearance' && (
            <div className="space-y-4 text-xs">
              <div>
                <label className="mb-1.5 block font-semibold">Primary Color</label>
                <div className="flex flex-wrap items-center gap-2">
                  {COLOR_PRESETS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => setCfg({ ...cfg, primaryColor: c.hex })}
                      className={`inline-flex min-h-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold ${
                        cfg.primaryColor === c.hex ? 'border-[#171717] bg-[#171717] text-white' : 'border-[#CFCFCF] bg-white text-[#525252]'
                      }`}
                    >
                      <span className="h-3 w-3 rounded-full border border-white/40" style={{ backgroundColor: c.hex }} />
                      {c.label}
                    </button>
                  ))}
                  <input type="color" value={cfg.primaryColor} onChange={(e) => setCfg({ ...cfg, primaryColor: e.target.value })} aria-label="Custom primary color" className="h-8 w-10 cursor-pointer rounded border p-0.5" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-semibold">Layout Format</label>
                  <select
                    value={cfg.layoutStyle || 'standard'}
                    onChange={(e) =>
                      setCfg({
                        ...cfg,
                        layoutStyle: e.target.value as NonNullable<InvoiceTemplateConfig['layoutStyle']>,
                        ...(e.target.value === 'vyapar_grid'
                          ? { paperSize: 'A4', orientation: 'portrait', borderStyle: 'strong', tableStyle: 'grid', titleLabel: cfg.titleLabel || 'Tax Invoice' }
                          : e.target.value === 'retail_landscape'
                            ? { paperSize: 'A4', orientation: 'landscape', borderStyle: 'strong', tableStyle: 'grid', titleLabel: 'TAX INVOICE' }
                            : e.target.value === 'thermal'
                              ? { paperSize: 'Thermal 80mm', orientation: 'portrait', primaryColor: '#000000', secondaryColor: '#000000', fontFamily: 'mono', thermal: getThermalSettings(cfg) }
                              : {})
                      })
                    }
                    className="h-10 w-full rounded-xl border bg-white px-2.5"
                  >
                    <option value="standard">Standard Customizable</option>
                    <option value="thermal">Thermal Receipt (58mm / 80mm)</option>
                    <option value="vyapar_grid">Vyapar GST Grid (A4 / A5)</option>
                    <option value="retail_landscape">Retail Wide (Landscape)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Secondary Color</label>
                  <input type="color" value={cfg.secondaryColor} onChange={(e) => setCfg({ ...cfg, secondaryColor: e.target.value })} className="h-10 w-full cursor-pointer rounded-xl border p-1" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Font Family</label>
                  <select value={cfg.fontFamily} onChange={(e) => setCfg({ ...cfg, fontFamily: e.target.value as InvoiceTemplateConfig['fontFamily'] })} className="h-10 w-full rounded-xl border bg-white px-2.5">
                    <option value="sans">Modern Sans (Inter)</option>
                    <option value="serif">Classic Serif (Georgia)</option>
                    <option value="mono">Monospace (Receipt)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Paper Size</label>
                  <select
                    value={cfg.paperSize}
                    onChange={(e) => {
                      const nextSize = e.target.value as InvoiceTemplateConfig['paperSize'];
                      setCfg((prev) => ({
                        ...prev,
                        paperSize: nextSize,
                        ...(nextSize === 'Thermal 58mm' || nextSize === 'Thermal 80mm'
                          ? { thermal: { ...getThermalSettings(prev), paperWidthMm: nextSize === 'Thermal 58mm' ? 58 : 80 } }
                          : {})
                      }));
                    }}
                    className="h-10 w-full rounded-xl border bg-white px-2.5"
                  >
                    <option value="A4">A4 (210 × 297 mm)</option>
                    <option value="A5">A5 (148 × 210 mm)</option>
                    <option value="Letter">Letter (8.5 × 11 in)</option>
                    <option value="Thermal 80mm">Thermal 80mm</option>
                    <option value="Thermal 58mm">Thermal 58mm</option>
                  </select>
                </div>
                {!isThermal && (
                  <div>
                    <label className="mb-1 block font-semibold">Orientation</label>
                    <select
                      value={orientation}
                      onChange={(e) => setCfg({ ...cfg, orientation: e.target.value as 'portrait' | 'landscape' })}
                      className="h-10 w-full rounded-xl border bg-white px-2.5"
                    >
                      <option value="portrait">Portrait</option>
                      <option value="landscape">Landscape</option>
                    </select>
                  </div>
                )}
                <div>
                  <label className="mb-1 block font-semibold">Logo Position</label>
                  <select value={cfg.logoPosition} onChange={(e) => setCfg({ ...cfg, logoPosition: e.target.value as InvoiceTemplateConfig['logoPosition'] })} className="h-10 w-full rounded-xl border bg-white px-2.5">
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Header Layout</label>
                  <select value={cfg.headerStyle} onChange={(e) => setCfg({ ...cfg, headerStyle: e.target.value as InvoiceTemplateConfig['headerStyle'] })} className="h-10 w-full rounded-xl border bg-white px-2.5">
                    <option value="split">Split (Classic)</option>
                    <option value="centered">Centered</option>
                    <option value="banner">Colored Banner</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Footer Style</label>
                  <select value={cfg.footerStyle} onChange={(e) => setCfg({ ...cfg, footerStyle: e.target.value as InvoiceTemplateConfig['footerStyle'] })} className="h-10 w-full rounded-xl border bg-white px-2.5">
                    <option value="minimal">Minimal</option>
                    <option value="bordered">Dashed Border</option>
                    <option value="accent">Solid Accent Bar</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Table Design</label>
                  <select value={cfg.tableStyle} onChange={(e) => setCfg({ ...cfg, tableStyle: e.target.value as InvoiceTemplateConfig['tableStyle'] })} className="h-10 w-full rounded-xl border bg-white px-2.5">
                    <option value="striped">Striped Rows</option>
                    <option value="grid">Full Grid</option>
                    <option value="minimal">Minimal Lines</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Borders</label>
                  <select value={cfg.borderStyle} onChange={(e) => setCfg({ ...cfg, borderStyle: e.target.value as InvoiceTemplateConfig['borderStyle'] })} className="h-10 w-full rounded-xl border bg-white px-2.5">
                    <option value="none">None</option>
                    <option value="light">Light Grey</option>
                    <option value="strong">Strong Accent</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Page Margins</label>
                  <select value={cfg.marginSize} onChange={(e) => setCfg({ ...cfg, marginSize: e.target.value as InvoiceTemplateConfig['marginSize'] })} className="h-10 w-full rounded-xl border bg-white px-2.5">
                    <option value="compact">Compact (8 mm)</option>
                    <option value="normal">Normal (13 mm)</option>
                    <option value="spacious">Spacious (18 mm)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* INVOICE NUMBERING */}
          {editorTab === 'numbering' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold">Invoice Prefix</label>
                  <input value={cfg.numberPrefix} onChange={(e) => setCfg({ ...cfg, numberPrefix: e.target.value.toUpperCase() })} placeholder="INV" className="h-10 w-full rounded-xl border px-3 font-mono uppercase" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Starting Number</label>
                  <input type="number" min="1" value={cfg.startingNumber} onChange={(e) => setCfg({ ...cfg, startingNumber: Math.max(1, Number(e.target.value) || 1) })} className="h-10 w-full rounded-xl border px-3 mc-num" />
                </div>
              </div>
              <div className="space-y-2.5">
                <label className="flex items-center justify-between rounded-xl border border-[#E2E2E2] bg-[#F7F7F7] px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-[#171717]">Automatic Sequential Numbering</p>
                    <p className="text-[11px] text-[#646464]">Auto-increment every new document number.</p>
                  </div>
                  <input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={cfg.autoNumbering} onChange={(e) => setCfg({ ...cfg, autoNumbering: e.target.checked })} />
                </label>
                <label className="flex items-center justify-between rounded-xl border border-[#E2E2E2] bg-[#F7F7F7] px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold text-[#171717]">Branch-Wise Numbering</p>
                    <p className="text-[11px] text-[#646464]">Prefix numbers with branch short code (e.g. MK / NMK).</p>
                  </div>
                  <input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={cfg.branchWiseNumbering} onChange={(e) => setCfg({ ...cfg, branchWiseNumbering: e.target.checked })} />
                </label>
              </div>
              <div className="rounded-xl border border-[#E2E2E2] bg-[#EFEFEF] px-4 py-3">
                <p className="text-[11px] text-[#646464]">Next Number Preview</p>
                <p className="mt-0.5 font-mono text-base font-extrabold text-[#171717]">{formatSampleInvoiceNumber(cfg, selectedBranch || branches[0])}</p>
              </div>
            </div>
          )}

          {/* SHOW / HIDE FIELDS */}
          {editorTab === 'fields' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
              {(
                [
                  ['customerDetails', 'Customer / Party Details'],
                  ['productImage', 'Product Image Thumbnail'],
                  ['productName', 'Product / Item Name'],
                  ['skuImei', 'SKU / IMEI Number'],
                  ['quantity', 'Quantity'],
                  ['price', 'Unit Price / Rate'],
                  ['discount', 'Discount'],
                  ['gst', 'GST / Tax Breakdown'],
                  ['subtotal', 'Subtotal'],
                  ['grandTotal', 'Grand Total'],
                  ['paymentStatus', 'Payment Status Badge'],
                  ['warranty', 'Warranty Period'],
                  ['qrCode', 'QR Code (Payment / Verify)']
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between rounded-xl border border-[#E2E2E2] bg-[#F7F7F7] px-3.5 py-2.5 font-medium text-[#171717]">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[#171717]"
                    checked={cfg.fields[key]}
                    onChange={(e) => setCfg({ ...cfg, fields: { ...cfg.fields, [key]: e.target.checked } })}
                  />
                </label>
              ))}
            </div>
          )}

          {/* PAYMENT DETAILS */}
          {editorTab === 'payment' && (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-3">
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={cfg.payment.showBankDetails} onChange={(e) => setCfg({ ...cfg, payment: { ...cfg.payment, showBankDetails: e.target.checked } })} />
                  Show Bank Details
                </label>
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input type="checkbox" className="h-4 w-4 accent-[#171717]" checked={cfg.payment.showUpiQr} onChange={(e) => setCfg({ ...cfg, payment: { ...cfg.payment, showUpiQr: e.target.checked } })} />
                  Show Scannable UPI Payment QR
                </label>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold">Bank Name</label>
                  <input value={cfg.payment.bankName} onChange={(e) => setCfg({ ...cfg, payment: { ...cfg.payment, bankName: e.target.value } })} placeholder="e.g. HDFC Bank" className="h-10 w-full rounded-xl border px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Account Holder Name</label>
                  <input value={cfg.payment.accountHolder} onChange={(e) => setCfg({ ...cfg, payment: { ...cfg.payment, accountHolder: e.target.value } })} className="h-10 w-full rounded-xl border px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Account Number</label>
                  <input value={cfg.payment.accountNumber} onChange={(e) => setCfg({ ...cfg, payment: { ...cfg.payment, accountNumber: e.target.value } })} className="h-10 w-full rounded-xl border px-3 font-mono text-sm" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">IFSC Code</label>
                  <input value={cfg.payment.ifscCode} onChange={(e) => setCfg({ ...cfg, payment: { ...cfg.payment, ifscCode: e.target.value.toUpperCase() } })} className="h-10 w-full rounded-xl border px-3 font-mono text-sm uppercase" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Bank Branch</label>
                  <input value={cfg.payment.bankBranch} onChange={(e) => setCfg({ ...cfg, payment: { ...cfg.payment, bankBranch: e.target.value } })} className="h-10 w-full rounded-xl border px-3 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">UPI ID (for QR Code)</label>
                  <input value={cfg.payment.upiId} onChange={(e) => setCfg({ ...cfg, payment: { ...cfg.payment, upiId: e.target.value.trim() } })} placeholder="store@upi" className="h-10 w-full rounded-xl border px-3 font-mono text-sm" />
                </div>
              </div>
            </div>
          )}

          {/* TERMS & FOOTER */}
          {editorTab === 'terms' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold">Warranty Terms</label>
                <textarea rows={2} value={cfg.warrantyTerms} onChange={(e) => setCfg({ ...cfg, warrantyTerms: e.target.value })} className="w-full rounded-xl border px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Return Policy</label>
                <textarea rows={2} value={cfg.returnPolicy} onChange={(e) => setCfg({ ...cfg, returnPolicy: e.target.value })} className="w-full rounded-xl border px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Terms &amp; Conditions</label>
                <textarea rows={2} value={cfg.termsText} onChange={(e) => setCfg({ ...cfg, termsText: e.target.value })} className="w-full rounded-xl border px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Thank-You Message</label>
                <input value={cfg.thankYouMessage} onChange={(e) => setCfg({ ...cfg, thankYouMessage: e.target.value })} className="h-10 w-full rounded-xl border px-3" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Custom Footer</label>
                <input value={cfg.customFooter} onChange={(e) => setCfg({ ...cfg, customFooter: e.target.value })} className="h-10 w-full rounded-xl border px-3" />
              </div>
            </div>
          )}

          {/* ADVANCED EDITING */}
          {editorTab === 'advanced' && (
            <div className="space-y-4 text-xs">
              <div className="space-y-2">
                <p className="font-bold text-[#171717]">Rearrange Invoice Sections</p>
                <div className="space-y-1.5">
                  {cfg.sectionOrder.map((sec, idx) => (
                    <div key={sec} className="flex items-center justify-between rounded-xl border border-[#E2E2E2] bg-[#F7F7F7] px-3 py-2">
                      <span className="font-semibold text-[#171717]">
                        {idx + 1}. {SECTION_LABELS[sec]}
                      </span>
                      <div className="flex gap-1">
                        <button type="button" disabled={idx === 0} onClick={() => moveSection(idx, -1)} className="min-h-0 rounded-lg border bg-white p-1 disabled:opacity-35"><ArrowUp className="h-3.5 w-3.5" /></button>
                        <button type="button" disabled={idx === cfg.sectionOrder.length - 1} onClick={() => moveSection(idx, 1)} className="min-h-0 rounded-lg border bg-white p-1 disabled:opacity-35"><ArrowDown className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="font-bold text-[#171717]">Table Column Widths (%)</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {(['item', 'imei', 'qty', 'price', 'amount'] as const).map((col) => (
                    <div key={col}>
                      <label className="mb-1 block capitalize font-semibold">{col}: {cfg.columnWidths[col]}%</label>
                      <input
                        type="range"
                        min="8"
                        max="55"
                        value={cfg.columnWidths[col]}
                        onChange={(e) => setCfg({ ...cfg, columnWidths: { ...cfg.columnWidths, [col]: Number(e.target.value) } })}
                        className="w-full accent-[#171717]"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold">Section Spacing</label>
                  <select value={cfg.sectionSpacing} onChange={(e) => setCfg({ ...cfg, sectionSpacing: e.target.value as InvoiceTemplateConfig['sectionSpacing'] })} className="h-10 w-full rounded-xl border bg-white px-2.5">
                    <option value="compact">Compact</option>
                    <option value="normal">Normal</option>
                    <option value="relaxed">Relaxed</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Text Alignment</label>
                  <select value={cfg.textAlign} onChange={(e) => setCfg({ ...cfg, textAlign: e.target.value as InvoiceTemplateConfig['textAlign'] })} className="h-10 w-full rounded-xl border bg-white px-2.5">
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* Dedicated Thermal Receipt Settings (Shown when Thermal template is active) */}
          {isThermalLayout && (
            <div className="space-y-3 rounded-2xl border border-[#171717]/20 bg-[#F7F7F7] p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-[#171717]">Thermal Receipt Settings</p>
                  <p className="text-[11px] text-[#646464]">Optimized for 58mm &amp; 80mm thermal printers (pure B&amp;W, dynamic height).</p>
                </div>
                <div className="inline-flex rounded-full border border-[#CFCFCF] bg-white p-0.5 text-[11px] font-bold">
                  {([80, 58] as const).map((mm) => (
                    <button
                      key={mm}
                      type="button"
                      onClick={() => updateThermal('paperWidthMm', mm)}
                      className={`min-h-0 rounded-full px-3 py-1 transition ${
                        thermalCfg.paperWidthMm === mm ? 'bg-[#171717] text-white' : 'text-[#525252]'
                      }`}
                    >
                      {mm}mm
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-semibold">Invoice Copy Title</label>
                  <select
                    value={thermalCfg.copyTitle}
                    onChange={(e) => updateThermal('copyTitle', e.target.value as typeof thermalCfg.copyTitle)}
                    className="h-9 w-full rounded-xl border bg-white px-2.5"
                  >
                    <option value="ORIGINAL">ORIGINAL</option>
                    <option value="DUPLICATE">DUPLICATE</option>
                    <option value="OFFICE COPY">OFFICE COPY</option>
                    <option value="">None (Hidden)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Logo Size</label>
                  <select
                    value={thermalCfg.logoSize}
                    onChange={(e) => updateThermal('logoSize', e.target.value as typeof thermalCfg.logoSize)}
                    className="h-9 w-full rounded-xl border bg-white px-2.5"
                  >
                    <option value="small">Small</option>
                    <option value="medium">Medium</option>
                    <option value="large">Large</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Font Size</label>
                  <select
                    value={thermalCfg.fontSize}
                    onChange={(e) => updateThermal('fontSize', e.target.value as typeof thermalCfg.fontSize)}
                    className="h-9 w-full rounded-xl border bg-white px-2.5"
                  >
                    <option value="compact">Compact</option>
                    <option value="standard">Standard</option>
                    <option value="large">Large</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(
                  [
                    ['showLogo', 'Business Logo'],
                    ['showBusinessDetails', 'Business Details'],
                    ['showCustomerDetails', 'Customer Details'],
                    ['showImei', 'IMEI / Serial'],
                    ['showGstBreakdown', 'GST Breakdown'],
                    ['showAmountInWords', 'Amount in Words'],
                    ['showPaymentDetails', 'Payment Details'],
                    ['showTerms', 'Terms & Conditions'],
                    ['showSignature', 'Signature Section'],
                    ['showFooterContact', 'Footer Contact']
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="inline-flex items-center gap-2 rounded-lg border border-[#E2E2E2] bg-white px-2.5 py-2 font-medium text-[#171717]">
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-[#171717]"
                      checked={Boolean(thermalCfg[key])}
                      onChange={(e) => updateThermal(key, e.target.checked)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Save / Reset Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E5E5] pt-4">
            <button type="button" onClick={handleResetToDefault} className="inline-flex min-h-0 items-center gap-1.5 rounded-full border border-[#CFCFCF] bg-white px-4 py-2 text-xs font-semibold text-[#525252] hover:bg-[#F5F5F5]">
              <RotateCcw className="h-3.5 w-3.5" /> Reset to Default
            </button>
            <button type="button" disabled={saving} onClick={handleSaveChanges} className="inline-flex min-h-0 items-center gap-1.5 rounded-full bg-[#171717] px-6 py-2.5 text-xs font-semibold text-white hover:bg-[#303030] disabled:opacity-50">
              <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>

        {/* RIGHT STICKY LIVE PREVIEW */}
        <div className="space-y-3 rounded-[20px] border border-[#DCDCDC] bg-[#EEEEEE] p-4 xl:sticky xl:top-[74px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-[#171717]">
                Live Preview —{' '}
                {isThermalLayout
                  ? `Thermal ${thermalCfg.paperWidthMm}mm`
                  : `${cfg.paperSize} ${!isThermal ? (isLandscape ? 'Landscape' : 'Portrait') : ''}`}
                {cfg.layoutStyle === 'vyapar_grid' ? ' (Vyapar Grid)' : cfg.layoutStyle === 'retail_landscape' ? ' (Retail Wide)' : ''}
              </p>
              <p className="text-[10.5px] text-[#646464]">
                {paperDimLabel} · {INVOICE_DOC_TYPES.find((d) => d.key === docType)?.label} · {selectedBranch ? selectedBranch.name : 'All Branches'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Quick Paper Size Switcher */}
              {isThermalLayout ? (
                <div className="inline-flex items-center rounded-full border border-[#CFCFCF] bg-white p-0.5 text-[10.5px] font-semibold">
                  {([80, 58] as const).map((mm) => (
                    <button
                      key={mm}
                      type="button"
                      onClick={() => updateThermal('paperWidthMm', mm)}
                      className={`min-h-0 rounded-full px-2.5 py-1 transition ${
                        thermalCfg.paperWidthMm === mm ? 'bg-[#171717] text-white' : 'text-[#525252] hover:bg-[#EFEFEF]'
                      }`}
                    >
                      {mm}mm
                    </button>
                  ))}
                </div>
              ) : (
                <div className="inline-flex items-center rounded-full border border-[#CFCFCF] bg-white p-0.5 text-[10.5px] font-semibold">
                  {(['A4', 'A5'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setCfg((prev) => ({ ...prev, paperSize: sz }))}
                      className={`min-h-0 rounded-full px-2.5 py-1 transition ${
                        cfg.paperSize === sz ? 'bg-[#171717] text-white' : 'text-[#525252] hover:bg-[#EFEFEF]'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                  {!isThermal && (
                    <>
                      <span className="mx-0.5 h-3.5 w-px bg-[#DCDCDC]" />
                      <button
                        type="button"
                        title="Toggle Portrait / Landscape"
                        onClick={() =>
                          setCfg((prev) => ({
                            ...prev,
                            orientation: getEffectiveOrientation(prev) === 'landscape' ? 'portrait' : 'landscape'
                          }))
                        }
                        className="min-h-0 rounded-full px-2 py-1 text-[#404040] hover:bg-[#EFEFEF]"
                      >
                        {isLandscape ? '↔ Land' : '↕ Port'}
                      </button>
                    </>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => printInvoiceFromTemplate(cfg, sampleData)}
                className="inline-flex min-h-0 items-center gap-1 rounded-full border border-[#CFCFCF] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#171717] hover:bg-[#F5F5F5]"
              >
                <Printer className="h-3.5 w-3.5" /> Print Preview
              </button>
              <button
                type="button"
                onClick={() => downloadInvoiceSamplePdf(cfg, sampleData)}
                className="inline-flex min-h-0 items-center gap-1 rounded-full bg-[#171717] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#303030]"
              >
                <Download className="h-3.5 w-3.5" /> Sample PDF
              </button>
            </div>
          </div>

          {/* Paper Canvas */}
          {isThermalLayout ? (() => {
            const is58 = thermalCfg.paperWidthMm === 58;
            const fsClass =
              thermalCfg.fontSize === 'compact'
                ? is58 ? 'text-[8.5px]' : 'text-[9.5px]'
                : thermalCfg.fontSize === 'large'
                  ? is58 ? 'text-[10.5px]' : 'text-[12px]'
                  : is58 ? 'text-[9.5px]' : 'text-[10.5px]';
            const logoSizeClass =
              thermalCfg.logoSize === 'small' ? 'max-h-7' : thermalCfg.logoSize === 'large' ? 'max-h-14' : 'max-h-10';
            const dateTimeStr = new Date(sampleData.dateMs).toLocaleString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit'
            });
            const statusLabel = resolvePaymentStatusLabel(sampleData);
            const totalTax = Math.max(0, sampleData.gstAmount || 0);
            const igstAmt = Math.max(0, sampleData.igstAmount || 0);
            const cgstAmt = sampleData.cgstAmount ?? (igstAmt > 0 ? 0 : totalTax / 2);
            const sgstAmt = sampleData.sgstAmount ?? (igstAmt > 0 ? 0 : totalTax / 2);
            const taxableAmt = Math.max(0, sampleData.grandTotal - totalTax);
            const fullRate = taxableAmt > 0 && totalTax > 0 ? Math.round((totalTax / taxableAmt) * 1000) / 10 : 0;
            const halfRate = Math.round((fullRate / 2) * 100) / 100;
            const cashAmt = Math.max(0, sampleData.cashAmount || 0);
            const upiAmt = Math.max(0, sampleData.upiAmount || 0);
            const cardAmt = Math.max(0, sampleData.cardAmount || 0);
            const hasSplit = cashAmt > 0 || upiAmt > 0 || cardAmt > 0;
            const stateText = sampleData.placeOfSupply || (cfg.stateCode ? `${cfg.stateCode}` : '');

            return (
              <div className="flex justify-center py-1">
                <div
                  className={`box-border border border-black bg-white font-mono leading-snug text-black break-words ${paperSizeWidthClass} ${fsClass} ${
                    is58 ? 'px-2.5 py-3' : 'px-3.5 py-4'
                  }`}
                >
                  {thermalCfg.showBusinessDetails && (
                    <>
                      <div className="text-center">
                        {thermalCfg.showLogo && cfg.logoUrl && (
                          <img
                            src={cfg.logoUrl}
                            alt="Logo"
                            className={`mx-auto mb-1 ${logoSizeClass} max-w-full object-contain grayscale contrast-150`}
                          />
                        )}
                        <p className="text-[1.15em] font-extrabold uppercase">{cfg.businessName}</p>
                        {cfg.address && <p>{cfg.address}</p>}
                        {cfg.phone && <p>Ph: {cfg.phone}</p>}
                        {cfg.email && <p>{cfg.email}</p>}
                        {cfg.gstin && <p className="font-bold">GSTIN: {cfg.gstin}</p>}
                        {cfg.stateCode && <p>State Code: {cfg.stateCode}</p>}
                      </div>
                      <div className="my-1.5 border-t border-dashed border-black" />
                    </>
                  )}

                  <div className="text-center">
                    {thermalCfg.copyTitle && (
                      <span className="mb-1 inline-block border border-black px-1.5 text-[0.8em] font-bold tracking-wider">
                        {thermalCfg.copyTitle}
                      </span>
                    )}
                    <p className="text-[1.2em] font-extrabold tracking-wide">TAX INVOICE</p>
                  </div>
                  <div className="mt-1 space-y-0.5">
                    <div className="flex justify-between gap-2"><span>Inv No:</span><span className="font-bold text-right">{sampleData.invoiceNumber}</span></div>
                    <div className="flex justify-between gap-2"><span>Date:</span><span className="text-right">{dateTimeStr}</span></div>
                    {sampleData.branchName && <div className="flex justify-between gap-2"><span>Branch:</span><span className="text-right">{sampleData.branchName}</span></div>}
                    {stateText && <div className="flex justify-between gap-2"><span>Place of Supply:</span><span className="text-right">{stateText}</span></div>}
                    {sampleData.salespersonName && <div className="flex justify-between gap-2"><span>Salesperson:</span><span className="text-right">{sampleData.salespersonName}</span></div>}
                  </div>

                  {thermalCfg.showCustomerDetails && (sampleData.partyName || sampleData.partyPhone || sampleData.partyAddress || sampleData.partyGstin) && (
                    <>
                      <div className="my-1.5 border-t border-dashed border-black" />
                      <p className="font-bold">CUSTOMER</p>
                      {sampleData.partyName && <p>{sampleData.partyName}</p>}
                      {sampleData.partyPhone && <p>Ph: {sampleData.partyPhone}</p>}
                      {sampleData.partyAddress && <p>{sampleData.partyAddress}</p>}
                      {sampleData.partyGstin && <p>GSTIN: {sampleData.partyGstin}</p>}
                    </>
                  )}

                  <div className="my-1.5 border-t-[1.5px] border-black" />
                  {sampleData.items.map((it, idx) => {
                    const specs = [it.ram && it.storage ? `${it.ram}/${it.storage}` : it.storage || it.ram || '', it.color || '']
                      .filter(Boolean)
                      .join(' | ');
                    const titleLine = it.brand && it.model ? `${it.brand} ${it.model}` : it.name;
                    return (
                      <div key={idx} className={idx > 0 ? 'mt-1.5 border-t border-dashed border-black pt-1.5' : ''}>
                        <p className="font-bold">{idx + 1}. {titleLine}</p>
                        {specs && <p className="pl-2.5 text-[0.9em]">{specs}</p>}
                        {thermalCfg.showImei && it.imei && <p className="pl-2.5 text-[0.9em] break-all">IMEI: {it.imei}</p>}
                        <p className="pl-2.5 text-[0.9em]">HSN: {it.hsn || '8517'}{it.gstRate ? ` · GST ${it.gstRate}%` : ''}</p>
                        <div className="flex justify-between gap-2 pl-2.5 font-bold">
                          <span>{it.qty} × {formatCurrency(it.rate)}</span>
                          <span className="whitespace-nowrap">{formatCurrency(it.amount)}</span>
                        </div>
                      </div>
                    );
                  })}
                  <div className="my-1.5 border-t-[1.5px] border-black" />

                  <div className="space-y-0.5">
                    <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{formatCurrency(sampleData.subtotal)}</span></div>
                    {sampleData.discount > 0 && <div className="flex justify-between"><span>Discount</span><span className="tabular-nums">-{formatCurrency(sampleData.discount)}</span></div>}
                    {(sampleData.additionalCharges || 0) > 0 && <div className="flex justify-between"><span>Other Charges</span><span className="tabular-nums">{formatCurrency(sampleData.additionalCharges || 0)}</span></div>}
                    <div className="my-1 border-t border-dashed border-black" />
                    <div className="flex justify-between text-[1.25em] font-black"><span>GRAND TOTAL</span><span className="tabular-nums">{formatCurrency(sampleData.grandTotal)}</span></div>
                    <div className="my-1 border-t border-dashed border-black" />
                    <div className="flex justify-between"><span>Received</span><span className="tabular-nums">{formatCurrency(sampleData.paidAmount)}</span></div>
                    <div className="flex justify-between font-bold"><span>Balance</span><span className="tabular-nums">{formatCurrency(sampleData.dueAmount)}</span></div>
                  </div>

                  {thermalCfg.showAmountInWords && (
                    <>
                      <div className="my-1.5 border-t border-dashed border-black" />
                      <p className="text-[0.88em]"><strong>In Words:</strong> {numberToIndianWords(sampleData.grandTotal)}</p>
                    </>
                  )}

                  {thermalCfg.showPaymentDetails && (
                    <>
                      <div className="my-1.5 border-t border-dashed border-black" />
                      <p className="font-bold">PAYMENT DETAILS</p>
                      <div className="flex justify-between"><span>Mode</span><span>{sampleData.paymentMode || 'Cash'}</span></div>
                      {hasSplit && cashAmt > 0 && <div className="flex justify-between"><span>Cash</span><span className="tabular-nums">{formatCurrency(cashAmt)}</span></div>}
                      {hasSplit && upiAmt > 0 && <div className="flex justify-between"><span>Wallet / UPI</span><span className="tabular-nums">{formatCurrency(upiAmt)}</span></div>}
                      {hasSplit && cardAmt > 0 && <div className="flex justify-between"><span>Card</span><span className="tabular-nums">{formatCurrency(cardAmt)}</span></div>}
                      <div className="flex justify-between font-bold"><span>Status</span><span>{statusLabel}</span></div>
                    </>
                  )}

                  {thermalCfg.showGstBreakdown && totalTax > 0 && (
                    <>
                      <div className="my-1.5 border-t border-dashed border-black" />
                      <p className="font-bold">GST SUMMARY</p>
                      <div className="flex justify-between"><span>Taxable Amt</span><span className="tabular-nums">{formatCurrency(taxableAmt)}</span></div>
                      {igstAmt > 0 ? (
                        <div className="flex justify-between"><span>IGST ({fullRate}%)</span><span className="tabular-nums">{formatCurrency(igstAmt)}</span></div>
                      ) : (
                        <>
                          <div className="flex justify-between"><span>CGST ({halfRate}%)</span><span className="tabular-nums">{formatCurrency(cgstAmt)}</span></div>
                          <div className="flex justify-between"><span>SGST ({halfRate}%)</span><span className="tabular-nums">{formatCurrency(sgstAmt)}</span></div>
                        </>
                      )}
                      <div className="flex justify-between font-bold"><span>Total Tax</span><span className="tabular-nums">{formatCurrency(totalTax)}</span></div>
                    </>
                  )}

                  {thermalCfg.showTerms && cfg.termsText && (
                    <>
                      <div className="my-1.5 border-t border-dashed border-black" />
                      <p className="text-[0.82em]"><strong>TERMS:</strong> {cfg.termsText}</p>
                    </>
                  )}

                  {thermalCfg.showSignature && (
                    <>
                      <div className="my-1.5 border-t border-dashed border-black" />
                      <div className="text-center">
                        <p className="text-[0.88em]">For {cfg.businessName}</p>
                        {cfg.signatureUrl ? (
                          <img src={cfg.signatureUrl} alt="Sign" className="mx-auto mt-1 max-h-7 object-contain grayscale contrast-150" />
                        ) : (
                          <div className="h-6" />
                        )}
                        <p className="mx-auto w-3/4 border-t border-dashed border-black pt-0.5 text-[0.85em]">Authorised Signatory</p>
                      </div>
                    </>
                  )}

                  <div className="my-1.5 border-t border-dashed border-black" />
                  <div className="text-center text-[0.92em]">
                    <p className="font-bold">{cfg.thankYouMessage || 'THANK YOU FOR YOUR BUSINESS!'}</p>
                    {cfg.customFooter && <p className="font-bold">{cfg.customFooter}</p>}
                    {thermalCfg.showFooterContact && cfg.phone && <p className="mt-0.5 text-[0.88em]">{cfg.phone}</p>}
                  </div>
                </div>
              </div>
            );
          })() : cfg.layoutStyle === 'vyapar_grid' ? (() => {
            const isA5 = cfg.paperSize === 'A5';
            const totalQty = sampleData.items.reduce((a, it) => a + (it.qty || 1), 0);
            const taxableAmt = Math.max(0, sampleData.grandTotal - sampleData.gstAmount);
            const halfGst = sampleData.gstAmount / 2;
            const gstPct = taxableAmt > 0 && sampleData.gstAmount > 0 ? Math.round((sampleData.gstAmount / taxableAmt) * 1000) / 10 : 0;
            const halfRate = gstPct / 2;
            const stateText = cfg.stateCode ? `${cfg.stateCode}` : '29 (Karnataka)';
            return (
              <div className="w-full min-w-0 pb-1">
                <div
                  style={paperAspectStyle}
                  className={`mx-auto box-border flex w-full max-w-full flex-col overflow-hidden rounded-sm border border-[#B5B5B5] bg-white text-[#111] shadow-md break-words ${isA5 ? 'p-2 text-[6.5px]' : 'p-2.5 text-[7.5px]'} ${paperSizeWidthClass}`}
                >
                  <h4 className={`mb-1.5 text-center font-extrabold tracking-tight ${isA5 ? 'text-[11px]' : 'text-[13px]'}`}>
                    {cfg.titleLabel || 'Tax Invoice'}
                  </h4>

                  {/* Single outer frame guaranteeing 100% continuous crisp borders */}
                  <div className="flex flex-1 flex-col border-[1.5px] border-[#111]">
                    {/* Header Grid */}
                    <div className="grid grid-cols-[58%_21%_21%] border-b border-[#222]">
                      <div className="row-span-2 flex items-start gap-2 border-r border-[#222] p-1.5">
                        {cfg.logoUrl ? (
                          <img src={cfg.logoUrl} alt="Logo" className={`${isA5 ? 'h-7 w-7' : 'h-9 w-9'} shrink-0 border border-[#333] p-0.5 object-contain`} />
                        ) : (
                          <div className={`flex ${isA5 ? 'h-7 w-7' : 'h-9 w-9'} shrink-0 items-center justify-center border border-[#333] text-[6.5px] font-bold text-[#555]`}>LOGO</div>
                        )}
                        <div className="min-w-0 space-y-0.5 leading-tight">
                          <p className={`${isA5 ? 'text-[8.5px]' : 'text-[10px]'} font-extrabold uppercase`}>{cfg.businessName}</p>
                          {cfg.address && <p>{cfg.address}</p>}
                          {cfg.phone && <p><strong>Phone No.:</strong> {cfg.phone}</p>}
                          {cfg.email && <p className="truncate"><strong>Email:</strong> {cfg.email}</p>}
                          {cfg.gstin && <p><strong>GSTIN:</strong> {cfg.gstin}</p>}
                          <p><strong>State:</strong> {stateText}</p>
                        </div>
                      </div>
                      <div className="border-b border-r border-[#222] p-1.5">
                        <p className="text-[6.5px] text-[#444]">Invoice No</p>
                        <p className="mt-0.5 font-mono font-bold break-all">{sampleData.invoiceNumber}</p>
                      </div>
                      <div className="border-b border-[#222] p-1.5">
                        <p className="text-[6.5px] text-[#444]">Date</p>
                        <p className="mt-0.5 font-bold">{formatDate(sampleData.dateMs)}</p>
                      </div>
                      <div className="col-span-2 p-1.5 text-[7px] leading-tight">
                        <p><strong>Place of Supply:</strong> {stateText}</p>
                        {cfg.termsText && <p className="mt-0.5 line-clamp-2 text-[#444]">{cfg.termsText}</p>}
                      </div>
                    </div>

                    {/* Bill To Band */}
                    <div className="border-b border-[#222] p-1.5 leading-tight">
                      <p className="text-[6.5px] font-bold uppercase text-[#444]">Bill To</p>
                      <p className={`${isA5 ? 'text-[8px]' : 'text-[9.5px]'} font-extrabold`}>{sampleData.partyName}</p>
                      <p>Contact No.: {sampleData.partyPhone}</p>
                    </div>

                    {/* 8-Column Items Table with flex-1 vertical border filler */}
                    <div className="flex flex-1 flex-col border-b border-[#222]">
                      <div className="grid grid-cols-[5%_33%_10%_6%_7%_12%_13%_14%] border-b border-[#222] bg-[#EBEBEB] text-[6.5px] font-bold">
                        <div className="border-r border-[#222] px-1 py-1 text-center">#</div>
                        <div className="border-r border-[#222] px-1 py-1 text-left">Item Name</div>
                        <div className="border-r border-[#222] px-1 py-1 text-center">HSN/SAC</div>
                        <div className="border-r border-[#222] px-1 py-1 text-center">Qty</div>
                        <div className="border-r border-[#222] px-1 py-1 text-center">Unit</div>
                        <div className="border-r border-[#222] px-1 py-1 text-right">Price/Unit</div>
                        <div className="border-r border-[#222] px-1 py-1 text-right">GST</div>
                        <div className="px-1 py-1 text-right">Amount</div>
                      </div>
                      {sampleData.items.map((it, idx) => (
                        <div key={idx} className="grid grid-cols-[5%_33%_10%_6%_7%_12%_13%_14%] border-b border-[#D4D4D4] leading-tight">
                          <div className="border-r border-[#222] px-1 py-1 text-center">{idx + 1}</div>
                          <div className="border-r border-[#222] px-1 py-1">
                            <p className="font-bold">{it.name}</p>
                            {it.imei && <p className="font-mono text-[6.5px] text-[#444]">IMEI: {it.imei}</p>}
                          </div>
                          <div className="border-r border-[#222] px-1 py-1 text-center">8517</div>
                          <div className="border-r border-[#222] px-1 py-1 text-center">{it.qty}</div>
                          <div className="border-r border-[#222] px-1 py-1 text-center">PCS</div>
                          <div className="border-r border-[#222] px-1 py-1 text-right tabular-nums">{formatCurrency(it.rate)}</div>
                          <div className="border-r border-[#222] px-1 py-1 text-right tabular-nums">
                            {formatCurrency(sampleData.items.length === 1 ? sampleData.gstAmount : 0)}
                            <span className="block text-[6px] text-[#555]">({gstPct}%)</span>
                          </div>
                          <div className="px-1 py-1 text-right font-bold tabular-nums">{formatCurrency(it.amount)}</div>
                        </div>
                      ))}
                      {/* Expanding empty column grid fills actual A4/A5 page height */}
                      <div className="grid flex-1 min-h-[36px] grid-cols-[5%_33%_10%_6%_7%_12%_13%_14%]">
                        <div className="border-r border-[#222]" />
                        <div className="border-r border-[#222]" />
                        <div className="border-r border-[#222]" />
                        <div className="border-r border-[#222]" />
                        <div className="border-r border-[#222]" />
                        <div className="border-r border-[#222]" />
                        <div className="border-r border-[#222]" />
                        <div />
                      </div>
                      {/* Total Row */}
                      <div className="grid grid-cols-[48%_6%_7%_12%_13%_14%] border-t border-[#222] bg-[#EBEBEB] font-bold">
                        <div className="border-r border-[#222] px-1 py-1 text-right">Total</div>
                        <div className="border-r border-[#222] px-1 py-1 text-center">{totalQty}</div>
                        <div className="border-r border-[#222]" />
                        <div className="border-r border-[#222]" />
                        <div className="border-r border-[#222] px-1 py-1 text-right tabular-nums">{formatCurrency(sampleData.gstAmount)}</div>
                        <div className="px-1 py-1 text-right tabular-nums">{formatCurrency(sampleData.grandTotal)}</div>
                      </div>
                    </div>

                    {/* Amount in Words + Amounts */}
                    <div className="grid grid-cols-[58%_42%] border-b border-[#222]">
                      <div className="flex flex-col border-r border-[#222]">
                        <div className="border-b border-[#222] p-1.5 leading-tight">
                          <p className="text-[6.5px] font-bold text-[#444]">Invoice Amount in Words</p>
                          <p className="font-bold">{numberToIndianWords(sampleData.grandTotal)}</p>
                        </div>
                        <div className="flex-1 p-1.5 leading-tight">
                          <p className="text-[6.5px] font-bold text-[#444]">Payment mode</p>
                          <p>{sampleData.paymentMode || 'Cash'} · <strong>{sampleData.paymentStatus}</strong></p>
                        </div>
                      </div>
                      <div className="text-[7.5px]">
                        <div className="grid grid-cols-2 border-b border-[#222] px-1.5 py-0.5">
                          <span>Sub Total</span><span className="text-right tabular-nums">{formatCurrency(sampleData.subtotal)}</span>
                        </div>
                        {sampleData.discount > 0 && (
                          <div className="grid grid-cols-2 border-b border-[#222] px-1.5 py-0.5">
                            <span>Discount</span><span className="text-right tabular-nums">-{formatCurrency(sampleData.discount)}</span>
                          </div>
                        )}
                        <div className="grid grid-cols-2 border-b border-[#222] bg-[#EBEBEB] px-1.5 py-0.5 font-bold">
                          <span>Total</span><span className="text-right tabular-nums">{formatCurrency(sampleData.grandTotal)}</span>
                        </div>
                        <div className="grid grid-cols-2 border-b border-[#222] px-1.5 py-0.5">
                          <span>Received</span><span className="text-right tabular-nums">{formatCurrency(sampleData.paidAmount)}</span>
                        </div>
                        <div className="grid grid-cols-2 px-1.5 py-0.5 font-bold">
                          <span>Balance</span><span className="text-right tabular-nums">{formatCurrency(sampleData.dueAmount)}</span>
                        </div>
                      </div>
                    </div>

                    {/* HSN Tax Breakdown + Stamp & Signatory */}
                    <div className="grid grid-cols-[62%_38%]">
                      <div className="border-r border-[#222]">
                        <table className="h-full w-full border-collapse text-[6.5px]">
                          <thead>
                            <tr className="bg-[#EBEBEB] font-bold">
                              <th rowSpan={2} className="border-b border-r border-[#222] px-1 py-0.5 text-center">HSN/SAC</th>
                              <th rowSpan={2} className="border-b border-r border-[#222] px-1 py-0.5 text-right">Taxable</th>
                              <th colSpan={2} className="border-b border-r border-[#222] px-1 py-0.5 text-center">CGST</th>
                              <th colSpan={2} className="border-b border-r border-[#222] px-1 py-0.5 text-center">SGST</th>
                              <th rowSpan={2} className="border-b border-[#222] px-1 py-0.5 text-right">Total Tax</th>
                            </tr>
                            <tr className="bg-[#EBEBEB] text-[6px] font-bold">
                              <th className="border-b border-r border-[#222] px-0.5 py-0.5">Rate</th>
                              <th className="border-b border-r border-[#222] px-0.5 py-0.5">Amt</th>
                              <th className="border-b border-r border-[#222] px-0.5 py-0.5">Rate</th>
                              <th className="border-b border-r border-[#222] px-0.5 py-0.5">Amt</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr className="text-center">
                              <td className="border-b border-r border-[#222] px-1 py-1">8517</td>
                              <td className="border-b border-r border-[#222] px-1 py-1 text-right tabular-nums">{formatCurrency(taxableAmt)}</td>
                              <td className="border-b border-r border-[#222] px-0.5">{halfRate}%</td>
                              <td className="border-b border-r border-[#222] px-0.5 text-right tabular-nums">{formatCurrency(halfGst)}</td>
                              <td className="border-b border-r border-[#222] px-0.5">{halfRate}%</td>
                              <td className="border-b border-r border-[#222] px-0.5 text-right tabular-nums">{formatCurrency(halfGst)}</td>
                              <td className="border-b border-[#222] px-1 py-1 text-right font-bold tabular-nums">{formatCurrency(sampleData.gstAmount)}</td>
                            </tr>
                            <tr className="bg-[#EBEBEB] font-bold">
                              <td className="border-r border-[#222] px-1 py-1 text-center">Total</td>
                              <td className="border-r border-[#222] px-1 py-1 text-right tabular-nums">{formatCurrency(taxableAmt)}</td>
                              <td className="border-r border-[#222]" />
                              <td className="border-r border-[#222] px-0.5 text-right tabular-nums">{formatCurrency(halfGst)}</td>
                              <td className="border-r border-[#222]" />
                              <td className="border-r border-[#222] px-0.5 text-right tabular-nums">{formatCurrency(halfGst)}</td>
                              <td className="px-1 py-1 text-right tabular-nums">{formatCurrency(sampleData.gstAmount)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                      <div className="flex flex-col items-center justify-between p-1.5 text-center">
                        <p className="text-[6.5px] font-bold">For {cfg.businessName}</p>
                        <div className="my-1 flex items-center justify-center gap-2">
                          {cfg.sealUrl ? (
                            <img src={cfg.sealUrl} alt="Stamp" className={`${isA5 ? 'h-8 w-8' : 'h-10 w-10'} object-contain`} />
                          ) : (
                            <div className={`flex ${isA5 ? 'h-8 w-8' : 'h-10 w-10'} items-center justify-center rounded-full border border-dashed border-[#444] text-[6px] font-bold text-[#555]`}>STAMP</div>
                          )}
                          {cfg.signatureUrl && <img src={cfg.signatureUrl} alt="Sign" className="h-6 max-w-[56px] object-contain" />}
                        </div>
                        <p className="w-[82%] border-t border-[#222] pt-0.5 text-[6.5px] font-bold">Authorized Signatory</p>
                      </div>
                    </div>
                  </div>
                  <p className="mt-1 text-center text-[6.5px] text-[#555]">{cfg.thankYouMessage}{cfg.customFooter ? ` • ${cfg.customFooter}` : ''}</p>
                </div>
              </div>
            );
          })() : cfg.layoutStyle === 'retail_landscape' ? (() => {
            const isA5 = cfg.paperSize === 'A5';
            const taxableAmt = Math.max(0, sampleData.grandTotal - sampleData.gstAmount);
            const halfGst = sampleData.gstAmount / 2;
            const gstPct = taxableAmt > 0 && sampleData.gstAmount > 0 ? Math.round((sampleData.gstAmount / taxableAmt) * 1000) / 10 : 0;
            const halfPct = gstPct / 2;
            const roundedTotal = Math.round(sampleData.grandTotal);
            const roundOff = roundedTotal - sampleData.grandTotal;
            const stateText = cfg.stateCode ? `${cfg.stateCode}` : 'Karnataka 29';
            return (
              <div className="w-full min-w-0 pb-1">
                <div
                  style={paperAspectStyle}
                  className={`mx-auto box-border flex w-full max-w-full flex-col overflow-hidden rounded-sm border border-[#B5B5B5] bg-white text-[#111] shadow-md break-words ${isA5 ? 'p-1.5 text-[6px]' : 'p-2 text-[6.8px]'} ${paperSizeWidthClass}`}
                >
                  <div className="flex flex-1 flex-col border-[1.5px] border-[#222]">
                    {/* 3-Column Header */}
                    <div className="grid grid-cols-[20%_49%_31%] border-b border-[#374151]">
                      <div className="flex flex-col justify-center border-r border-[#374151] p-1.5">
                        {cfg.logoUrl ? (
                          <img src={cfg.logoUrl} alt="Logo" className="max-h-8 max-w-[100px] object-contain" />
                        ) : (
                          <p className={`${isA5 ? 'text-[8px]' : 'text-[9.5px]'} font-black leading-tight`}>{cfg.businessName}</p>
                        )}
                        <div className="mt-1 flex flex-wrap gap-1">
                          <span className="rounded-sm border border-[#111] px-1 py-[1px] text-[5.5px] font-bold">ELECTRONICS</span>
                          <span className="rounded-sm border border-[#111] bg-[#111] px-1 py-[1px] text-[5.5px] font-bold text-white">MOBILES</span>
                        </div>
                      </div>
                      <div className="flex flex-col justify-center p-1.5 text-center">
                        <p className={`${isA5 ? 'text-[9.5px]' : 'text-[11.5px]'} font-black uppercase`}>{cfg.businessName}</p>
                        {cfg.address && <p className="mt-0.5 text-[7px] text-[#222]">{cfg.address}</p>}
                        <p className="mt-0.5 text-[6.5px] text-[#444]">
                          {[cfg.phone ? `Helpline: ${cfg.phone}` : '', cfg.website ? `Web: ${cfg.website}` : '', cfg.email ? `Email: ${cfg.email}` : ''].filter(Boolean).join(' | ')}
                        </p>
                      </div>
                      <div className="border-l border-[#374151] p-1.5">
                        <p className="mb-0.5 border-b border-[#9CA3AF] pb-0.5 text-right text-[8.5px] font-black">{cfg.titleLabel || 'TAX INVOICE'}</p>
                        <div className="grid grid-cols-[auto_1fr] gap-x-1.5 gap-y-[1px] text-[6.5px] leading-tight">
                          <span className="font-bold">GSTIN No:</span><span>{cfg.gstin || '—'}</span>
                          {cfg.cinNo && (<><span className="font-bold">CIN No:</span><span>{cfg.cinNo}</span></>)}
                          <span className="font-bold">State Code:</span><span>{stateText}</span>
                          <span className="font-bold">Invoice No:</span><span className="font-mono font-bold break-all">{sampleData.invoiceNumber}</span>
                          <span className="font-bold">Date:</span><span>{formatDate(sampleData.dateMs)}</span>
                          <span className="font-bold">Branch:</span><span className="truncate">{selectedBranch?.name || cfg.businessName}</span>
                          <span className="font-bold">Ref No:</span><span>{sampleData.paymentMode || '—'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Bill / Ship To */}
                    <div className="grid grid-cols-2 border-b border-[#374151] leading-tight">
                      <div className="border-r border-[#374151] p-1.5">
                        <p className="text-[6px] font-bold uppercase text-[#444]">Bill Address</p>
                        <p className="font-bold">{sampleData.partyName}</p>
                        <p>Phone: {sampleData.partyPhone}{sampleData.partyGstin ? ` | GSTIN: ${sampleData.partyGstin}` : ''}</p>
                        <p>Place of Supply: {stateText}</p>
                      </div>
                      <div className="p-1.5">
                        <p className="text-[6px] font-bold uppercase text-[#444]">Ship To Address</p>
                        <p className="font-bold">{sampleData.partyName}</p>
                        <p>Phone: {sampleData.partyPhone}</p>
                      </div>
                    </div>

                    {/* 10-Column Item Table with continuous vertical borders */}
                    <div className="flex flex-1 flex-col border-b border-[#374151]">
                      <div className="grid grid-cols-[4%_30%_7%_5%_9%_9%_6%_9%_9%_12%] border-b border-[#374151] bg-[#F3F4F6] text-[6.5px] font-bold">
                        <div className="border-r border-[#374151] px-0.5 py-1 text-center">Sl.</div>
                        <div className="border-r border-[#374151] px-1 py-1 text-left">Item Name</div>
                        <div className="border-r border-[#374151] px-0.5 py-1 text-center">HSN</div>
                        <div className="border-r border-[#374151] px-0.5 py-1 text-center">Qty</div>
                        <div className="border-r border-[#374151] px-1 py-1 text-right">Price</div>
                        <div className="border-r border-[#374151] px-1 py-1 text-right">Total</div>
                        <div className="border-r border-[#374151] px-0.5 py-1 text-right">GST%</div>
                        <div className="border-r border-[#374151] px-1 py-1 text-right">SGST</div>
                        <div className="border-r border-[#374151] px-1 py-1 text-right">CGST</div>
                        <div className="px-1 py-1 text-right">Total</div>
                      </div>
                      {sampleData.items.map((it, idx) => {
                        const itemTaxable = Math.max(0, it.amount - (sampleData.items.length === 1 ? sampleData.gstAmount : 0));
                        return (
                          <div key={idx} className="grid grid-cols-[4%_30%_7%_5%_9%_9%_6%_9%_9%_12%] border-b border-[#D1D5DB] leading-tight">
                            <div className="border-r border-[#374151] px-0.5 py-1 text-center">{idx + 1}</div>
                            <div className="border-r border-[#374151] px-1 py-1">
                              <p className="font-bold">{it.name}</p>
                              {it.imei && <p className="font-mono text-[6px] text-[#444]">IMEI: {it.imei}</p>}
                            </div>
                            <div className="border-r border-[#374151] px-0.5 py-1 text-center">8517</div>
                            <div className="border-r border-[#374151] px-0.5 py-1 text-center">{it.qty}</div>
                            <div className="border-r border-[#374151] px-1 py-1 text-right tabular-nums">{formatCurrency(itemTaxable / (it.qty || 1))}</div>
                            <div className="border-r border-[#374151] px-1 py-1 text-right tabular-nums">{formatCurrency(itemTaxable)}</div>
                            <div className="border-r border-[#374151] px-0.5 py-1 text-right">{gstPct}%</div>
                            <div className="border-r border-[#374151] px-1 py-1 text-right tabular-nums">{formatCurrency(halfGst)}<span className="block text-[5.5px] text-[#555]">({halfPct}%)</span></div>
                            <div className="border-r border-[#374151] px-1 py-1 text-right tabular-nums">{formatCurrency(halfGst)}<span className="block text-[5.5px] text-[#555]">({halfPct}%)</span></div>
                            <div className="px-1 py-1 text-right font-bold tabular-nums">{formatCurrency(it.amount)}</div>
                          </div>
                        );
                      })}
                      <div className="grid flex-1 min-h-[28px] grid-cols-[4%_30%_7%_5%_9%_9%_6%_9%_9%_12%]">
                        {Array.from({ length: 9 }).map((_, i) => (
                          <div key={i} className="border-r border-[#374151]" />
                        ))}
                        <div />
                      </div>
                    </div>

                    {/* Divided Horizontal Tax Summary Strip */}
                    <div className="grid grid-cols-[17%_15%_15%_16%_14%_23%] border-b border-[#374151] bg-[#F9FAFB] text-[6.5px]">
                      <div className="border-r border-[#374151] px-1 py-1"><strong>Taxable:</strong> {formatCurrency(taxableAmt)}</div>
                      <div className="border-r border-[#374151] px-1 py-1"><strong>SGST:</strong> {formatCurrency(halfGst)}</div>
                      <div className="border-r border-[#374151] px-1 py-1"><strong>CGST:</strong> {formatCurrency(halfGst)}</div>
                      <div className="border-r border-[#374151] px-1 py-1"><strong>Total GST:</strong> {formatCurrency(sampleData.gstAmount)}</div>
                      <div className="border-r border-[#374151] px-1 py-1"><strong>Round:</strong> {roundOff >= 0 ? '+' : ''}{roundOff.toFixed(2)}</div>
                      <div className="px-1.5 py-1 text-right text-[8.5px] font-black">Total: {formatCurrency(roundedTotal)}</div>
                    </div>

                    {/* Payment Breakdown + Branch Stamp */}
                    <div className="grid grid-cols-[55%_45%] border-b border-[#374151] leading-tight">
                      <div className="border-r border-[#374151] p-1.5">
                        <p className="font-bold">Payment Breakdown</p>
                        <p>Mode: {sampleData.paymentMode} | Paid: <strong>{formatCurrency(sampleData.paidAmount)}</strong> | Due: <strong>{formatCurrency(sampleData.dueAmount)}</strong></p>
                        <p className="mt-0.5 text-[6px] text-[#444]">In Words: <strong>{numberToIndianWords(roundedTotal)}</strong></p>
                      </div>
                      <div className="p-1.5 text-right">
                        <p className="font-bold">{selectedBranch?.name || cfg.businessName}</p>
                        <p>{selectedBranch?.address || cfg.address}</p>
                        <p>GSTIN: {selectedBranch?.gstin || cfg.gstin || '—'}</p>
                      </div>
                    </div>

                    {/* Footer */}
                    <div className="flex items-end justify-between gap-3 p-1.5 text-[6.5px]">
                      <div className="w-[55%] text-[#222]">
                        <p className="font-bold">Terms &amp; Conditions:</p>
                        <p>{cfg.termsText || 'Goods once sold cannot be taken back or exchanged. Subject to local jurisdiction.'}</p>
                      </div>
                      <div className="w-[42%] text-right">
                        <p className="text-[6px] text-[#555]">Page 1 of 1</p>
                        <p className="mb-3 font-bold">For {cfg.businessName}</p>
                        <div className="flex items-end justify-between gap-2">
                          <span className="flex-1 border-t border-[#222] pt-0.5 text-center">Customer&apos;s Signature</span>
                          <span className="flex-1 border-t border-[#222] pt-0.5 text-center">
                            {cfg.signatureUrl && <img src={cfg.signatureUrl} alt="Sign" className="mx-auto mb-0.5 h-4 object-contain" />}
                            Authorised Signatory
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })() : (
          <div className="overflow-x-auto pb-1">
          <div
            className={`mx-auto flex flex-col rounded-sm bg-white shadow-md ${fontClass} ${previewPaddingClass} ${sectionGapClass} ${paperSizeWidthClass}`}
            style={{ ...boxBorderStyle, ...paperAspectStyle }}
          >
            {/* Header */}
            {cfg.headerStyle === 'banner' ? (
              <div className="flex items-start justify-between gap-2 rounded-lg p-3.5 text-white" style={{ backgroundColor: cfg.primaryColor }}>
                <div className={`flex items-center gap-2.5 ${cfg.logoPosition === 'center' ? 'flex-col text-center' : ''}`}>
                  {cfg.logoUrl && cfg.logoPosition !== 'right' && (
                    <img src={cfg.logoUrl} alt="Logo" className="h-10 max-w-[90px] rounded bg-white/95 object-contain p-0.5" />
                  )}
                  <div>
                    <p className="text-sm font-extrabold">{cfg.businessName}</p>
                    {cfg.tagline && <p className="text-[9px] opacity-85">{cfg.tagline}</p>}
                    <p className="text-[8.5px] opacity-90">
                      {[cfg.address, cfg.phone, cfg.gstin ? `GSTIN: ${cfg.gstin}` : ''].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {cfg.logoUrl && cfg.logoPosition === 'right' && (
                    <img src={cfg.logoUrl} alt="Logo" className="ml-auto mb-1 h-9 rounded bg-white/95 object-contain p-0.5" />
                  )}
                  <p className="text-[11px] font-extrabold">{cfg.titleLabel}</p>
                  <p className="font-mono text-[9px]">{sampleData.invoiceNumber}</p>
                  <p className="text-[8.5px] opacity-85">{formatDate(sampleData.dateMs)}</p>
                </div>
              </div>
            ) : cfg.headerStyle === 'centered' ? (
              <div className="pb-2.5 text-center" style={{ borderBottom: `2px solid ${cfg.primaryColor}` }}>
                {cfg.logoUrl && <img src={cfg.logoUrl} alt="Logo" className="mx-auto mb-1.5 h-10 object-contain" />}
                <p className="text-base font-extrabold" style={{ color: cfg.primaryColor }}>{cfg.businessName}</p>
                {cfg.tagline && <p className="text-[9.5px]" style={{ color: cfg.secondaryColor }}>{cfg.tagline}</p>}
                <p className="text-[9px] text-[#525252]">
                  {[cfg.address, cfg.phone ? `Ph: ${cfg.phone}` : '', cfg.gstin ? `GSTIN: ${cfg.gstin}` : ''].filter(Boolean).join(' | ')}
                </p>
                <p className="mt-1 text-[10.5px] font-extrabold text-[#171717]">
                  {cfg.titleLabel} · <span className="font-mono">{sampleData.invoiceNumber}</span>
                </p>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-2 pb-2.5" style={{ borderBottom: `2px solid ${cfg.primaryColor}` }}>
                <div className="flex items-start gap-2.5">
                  {cfg.logoUrl && cfg.logoPosition === 'left' && (
                    <img src={cfg.logoUrl} alt="Logo" className="h-10 max-w-[88px] object-contain" />
                  )}
                  <div>
                    <p className="text-sm font-extrabold" style={{ color: cfg.primaryColor }}>{cfg.businessName}</p>
                    {cfg.tagline && <p className="text-[9px]" style={{ color: cfg.secondaryColor }}>{cfg.tagline}</p>}
                    {cfg.address && <p className="text-[9px] text-[#525252]">{cfg.address}</p>}
                    <p className="text-[9px] text-[#525252]">
                      {[cfg.phone ? `Ph: ${cfg.phone}` : '', cfg.email, cfg.gstin ? `GSTIN: ${cfg.gstin}` : ''].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {cfg.logoUrl && cfg.logoPosition === 'right' && (
                    <img src={cfg.logoUrl} alt="Logo" className="ml-auto mb-1 h-9 object-contain" />
                  )}
                  <p className="text-[11px] font-extrabold text-[#171717]">{cfg.titleLabel}</p>
                  <p className="font-mono text-[9px] text-[#525252]">{sampleData.invoiceNumber}</p>
                  <p className="text-[8.5px] text-[#646464]">{formatDate(sampleData.dateMs)}</p>
                </div>
              </div>
            )}

            {/* Dynamic Ordered Sections */}
            {cfg.sectionOrder.map(renderPreviewSection)}

            {/* Footer */}
            <div
              className={`mt-auto pt-2 text-center text-[9px] ${
                cfg.footerStyle === 'accent'
                  ? 'border-t-[3px]'
                  : cfg.footerStyle === 'bordered'
                    ? 'border-t border-dashed border-[#BDBDBD]'
                    : ''
              }`}
              style={cfg.footerStyle === 'accent' ? { borderTopColor: cfg.primaryColor } : undefined}
            >
              <p className="font-bold" style={{ color: cfg.primaryColor }}>{cfg.thankYouMessage}</p>
              {cfg.customFooter && <p className="text-[#737373]">{cfg.customFooter}</p>}
            </div>
          </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
};
