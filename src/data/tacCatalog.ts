import { TacSpec } from '../types/models';

export const BRANDS = [
  'Apple',
  'Samsung',
  'OnePlus',
  'Xiaomi',
  'Redmi',
  'POCO',
  'Vivo',
  'iQOO',
  'Oppo',
  'Realme',
  'Google',
  'Nothing',
  'CMF',
  'Motorola',
  'Nokia',
  'Honor',
  'Huawei',
  'Asus',
  'Sony',
  'Infinix',
  'Tecno',
  'Itel',
  'Lava',
  'Micromax',
  'Lenovo',
  'HTC',
  'LG',
  'ZTE',
  'Meizu',
  'Other'
];

export const RAM_OPTIONS = ['3 GB', '4 GB', '6 GB', '8 GB', '12 GB', '16 GB'];
export const STORAGE_OPTIONS = ['32 GB', '64 GB', '128 GB', '256 GB', '512 GB', '1 TB'];
export const COLOR_OPTIONS = [
  'Black',
  'White',
  'Silver',
  'Space Gray',
  'Midnight',
  'Starlight',
  'Blue',
  'Natural Titanium',
  'Desert Titanium',
  'Green',
  'Purple',
  'Gold',
  'Burgundy',
  'Orange'
];

export const BUILT_IN_TAC_SPECS: TacSpec[] = [
  { id: '35678911', tac: '35678911', brand: 'Apple', model: 'iPhone 15 Pro', ram: '8 GB', storage: '256 GB', color: 'Natural Titanium', baseBuybackPrice: 68000, typicalRetailPrice: 84000 },
  { id: '35948216', tac: '35948216', brand: 'Apple', model: 'iPhone 16 Pro', ram: '8 GB', storage: '256 GB', color: 'Desert Titanium', baseBuybackPrice: 78000, typicalRetailPrice: 96000 },
  { id: '35721416', tac: '35721416', brand: 'Apple', model: 'iPhone 16', ram: '8 GB', storage: '128 GB', color: 'Black', baseBuybackPrice: 56000, typicalRetailPrice: 68000 },
  { id: '35891215', tac: '35891215', brand: 'Apple', model: 'iPhone 15', ram: '6 GB', storage: '128 GB', color: 'Black', baseBuybackPrice: 46000, typicalRetailPrice: 56500 },
  { id: '35482914', tac: '35482914', brand: 'Apple', model: 'iPhone 14', ram: '6 GB', storage: '128 GB', color: 'Midnight', baseBuybackPrice: 35000, typicalRetailPrice: 44500 },
  { id: '35390113', tac: '35390113', brand: 'Apple', model: 'iPhone 13', ram: '4 GB', storage: '128 GB', color: 'Starlight', baseBuybackPrice: 28000, typicalRetailPrice: 36000 },
  { id: '35301112', tac: '35301112', brand: 'Apple', model: 'iPhone 12', ram: '4 GB', storage: '128 GB', color: 'Black', baseBuybackPrice: 20000, typicalRetailPrice: 27000 },
  { id: '35982124', tac: '35982124', brand: 'Samsung', model: 'Galaxy S24 Ultra', ram: '12 GB', storage: '256 GB', color: 'Black', baseBuybackPrice: 65000, typicalRetailPrice: 82000 },
  { id: '35884424', tac: '35884424', brand: 'Samsung', model: 'Galaxy S24 5G', ram: '8 GB', storage: '256 GB', color: 'Silver', baseBuybackPrice: 41000, typicalRetailPrice: 52000 },
  { id: '35771223', tac: '35771223', brand: 'Samsung', model: 'Galaxy S23 5G', ram: '8 GB', storage: '256 GB', color: 'Green', baseBuybackPrice: 32000, typicalRetailPrice: 42000 },
  { id: '35669955', tac: '35669955', brand: 'Samsung', model: 'Galaxy A55 5G', ram: '8 GB', storage: '256 GB', color: 'Blue', baseBuybackPrice: 21000, typicalRetailPrice: 28500 },
  { id: '86914506', tac: '86914506', brand: 'OnePlus', model: 'OnePlus 12', ram: '12 GB', storage: '256 GB', color: 'Green', baseBuybackPrice: 38000, typicalRetailPrice: 48000 },
  { id: '86919906', tac: '86919906', brand: 'OnePlus', model: 'OnePlus 12R 5G', ram: '8 GB', storage: '256 GB', color: 'Blue', baseBuybackPrice: 26000, typicalRetailPrice: 34000 },
  { id: '86741106', tac: '86741106', brand: 'OnePlus', model: 'Nord CE 4 5G', ram: '8 GB', storage: '128 GB', color: 'Black', baseBuybackPrice: 14500, typicalRetailPrice: 19500 },
  { id: '86452205', tac: '86452205', brand: 'Xiaomi', model: 'Redmi Note 13 Pro', ram: '8 GB', storage: '256 GB', color: 'Black', baseBuybackPrice: 14000, typicalRetailPrice: 19000 },
  { id: '86591006', tac: '86591006', brand: 'Vivo', model: 'V30 Pro 5G', ram: '8 GB', storage: '256 GB', color: 'Blue', baseBuybackPrice: 23000, typicalRetailPrice: 31000 },
  { id: '86210906', tac: '86210906', brand: 'Oppo', model: 'Reno 11 5G', ram: '8 GB', storage: '128 GB', color: 'Green', baseBuybackPrice: 16500, typicalRetailPrice: 22500 },
  { id: '86330806', tac: '86330806', brand: 'Realme', model: '12 Pro+ 5G', ram: '8 GB', storage: '256 GB', color: 'Blue', baseBuybackPrice: 17000, typicalRetailPrice: 23500 },
  { id: '35512008', tac: '35512008', brand: 'Google', model: 'Pixel 8', ram: '8 GB', storage: '128 GB', color: 'Black', baseBuybackPrice: 34000, typicalRetailPrice: 44000 },
  { id: '35499903', tac: '35499903', brand: 'Nothing', model: 'Phone (2a)', ram: '8 GB', storage: '128 GB', color: 'White', baseBuybackPrice: 14500, typicalRetailPrice: 19500 }
];

/**
 * Exact 8-digit TAC lookup ONLY (no fuzzy 4-digit or 6-digit guesses)
 * so we never display fabricated or wrong device information.
 */
export function lookupTacSpec(imei: string, remoteSpecs: TacSpec[] = []): TacSpec | null {
  const digits = imei.replace(/\D/g, '');
  if (digits.length < 8) return null;
  const tac8 = digits.slice(0, 8);
  const all = [...remoteSpecs, ...BUILT_IN_TAC_SPECS];
  return all.find((s) => (s.tac || '').replace(/\D/g, '') === tac8) || null;
}

export function lookupAllTacSpecs(imei: string, remoteSpecs: TacSpec[] = []): TacSpec[] {
  const digits = imei.replace(/\D/g, '');
  if (digits.length < 8) return [];
  const tac8 = digits.slice(0, 8);
  const all = [...remoteSpecs, ...BUILT_IN_TAC_SPECS];
  const seen = new Set<string>();
  return all.filter((s) => {
    if ((s.tac || '').replace(/\D/g, '') !== tac8) return false;
    const key = `${s.brand}|${s.model}|${s.ram}|${s.storage}|${s.color}`.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function isValidLuhnImei(imei: string): boolean {
  const digits = imei.replace(/\D/g, '');
  if (digits.length !== 15) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = Number(digits[i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}
