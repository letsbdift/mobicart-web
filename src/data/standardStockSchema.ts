import { DeviceStatus, PhoneDevice } from '../types/models';

/**
 * Canonical 18-column standard stock table used across:
 * 1. Bulk Import CSV/Excel template & parser
 * 2. Firestore `devices` documents (both Quick Buy and Bulk Import)
 * 3. Stock `.csv` export downloads
 */
export const STANDARD_STOCK_HEADERS = [
  'IMEI1',
  'IMEI2',
  'DefaultLocation',
  'Brand',
  'Model',
  'RAM',
  'Storage',
  'Color',
  'Grade',
  'Status',
  'BuyingPrice',
  'SellingPrice',
  'WholesalePrice',
  'BatteryHealthPercent',
  'CompanyWarranty',
  'SellerName',
  'SellerPhone',
  'Notes'
] as const;

export type StandardStockHeader = (typeof STANDARD_STOCK_HEADERS)[number];

export interface StandardStockRecord {
  IMEI1: string;
  IMEI2: string;
  DefaultLocation: string;
  Brand: string;
  Model: string;
  RAM: string;
  Storage: string;
  Color: string;
  Grade: string;
  Status: string;
  BuyingPrice: number;
  SellingPrice: number;
  WholesalePrice: number;
  BatteryHealthPercent: number | string;
  CompanyWarranty: string;
  SellerName: string;
  SellerPhone: string;
  Notes: string;
}

export const STANDARD_STOCK_SAMPLE_ROW: string[] = [
  '356789110001234',
  '356789110001234',
  'MK',
  'Apple',
  'iPhone 15 Pro',
  '8 GB',
  '256 GB',
  'Natural Titanium',
  'Grade A',
  'Ready to sell',
  '65000',
  '79000',
  '74000',
  '94',
  '6',
  'Demo Supplier',
  '9876543210',
  'Verified intake'
];

export function formatStockStatusLabel(status?: string, readyToSell?: boolean): string {
  const s = (status || '').trim().toLowerCase();
  if (s === DeviceStatus.SOLD.toLowerCase() || s === 'sold') return 'Sold';
  if (s === DeviceStatus.IN_REPAIR.toLowerCase() || s.includes('repair')) return 'Under Repair';
  if (s === DeviceStatus.RESERVED.toLowerCase() || s === 'reserved') return 'Reserved';
  if (s === DeviceStatus.IN_TRANSIT.toLowerCase() || s.includes('transit')) return 'In Transit';
  if (readyToSell === false && (s === DeviceStatus.IN_STOCK.toLowerCase() || s === 'ready to sell' || !s)) {
    return 'Under Repair';
  }
  return 'Ready to sell';
}

export function parseStockStatusInput(raw?: string): {
  status: string;
  readyToSell: boolean;
  label: string;
} {
  const norm = (raw || '').trim().toLowerCase();
  if (norm.includes('repair') || norm === 'not ready' || norm === 'under repair') {
    return { status: DeviceStatus.IN_REPAIR, readyToSell: false, label: 'Under Repair' };
  }
  if (norm === 'sold') {
    return { status: DeviceStatus.SOLD, readyToSell: false, label: 'Sold' };
  }
  if (norm === 'reserved') {
    return { status: DeviceStatus.RESERVED, readyToSell: false, label: 'Reserved' };
  }
  if (norm.includes('transit')) {
    return { status: DeviceStatus.IN_TRANSIT, readyToSell: false, label: 'In Transit' };
  }
  return { status: DeviceStatus.IN_STOCK, readyToSell: true, label: 'Ready to sell' };
}

export function toStandardStockRecord(
  dev: Partial<PhoneDevice> & { IMEI1?: string; SellingPrice?: number; BuyingPrice?: number },
  branchLabel?: string
): StandardStockRecord {
  const battery =
    dev.batteryHealthPercent !== null && dev.batteryHealthPercent !== undefined
      ? Number(dev.batteryHealthPercent)
      : dev.BatteryHealthPercent !== undefined && dev.BatteryHealthPercent !== null && dev.BatteryHealthPercent !== ''
        ? Number(dev.BatteryHealthPercent)
        : '';

  return {
    IMEI1: String(dev.imei ?? dev.IMEI1 ?? '').trim(),
    IMEI2: String(dev.imei2 ?? dev.IMEI2 ?? '').trim(),
    DefaultLocation: String(branchLabel || dev.DefaultLocation || dev.branchId || '').trim(),
    Brand: String(dev.brand ?? dev.Brand ?? '').trim(),
    Model: String(dev.model ?? dev.Model ?? '').trim(),
    RAM: String(dev.ram ?? dev.RAM ?? '').trim(),
    Storage: String(dev.storage ?? dev.Storage ?? '').trim(),
    Color: String(dev.color ?? dev.Color ?? '').trim(),
    Grade: String(dev.grade ?? dev.Grade ?? '').trim(),
    Status: formatStockStatusLabel(dev.status ?? dev.Status, dev.readyToSell),
    BuyingPrice: Number(dev.buyPrice ?? dev.BuyingPrice ?? 0) || 0,
    SellingPrice: Number(dev.targetSellPrice ?? dev.SellingPrice ?? 0) || 0,
    WholesalePrice: Number(dev.wholesalePrice ?? dev.WholesalePrice ?? 0) || 0,
    BatteryHealthPercent: typeof battery === 'number' && !Number.isNaN(battery) ? battery : '',
    CompanyWarranty: String(dev.companyWarranty ?? dev.CompanyWarranty ?? '').trim(),
    SellerName: String(dev.customerName ?? dev.SellerName ?? '').trim(),
    SellerPhone: String(dev.customerPhone ?? dev.SellerPhone ?? '').trim(),
    Notes: String(dev.notes ?? dev.Notes ?? '').trim()
  };
}
