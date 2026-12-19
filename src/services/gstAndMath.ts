import { Transaction } from '../types/models';

export interface GstSplit {
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalGst: number;
  treatment: 'normal' | 'margin_scheme';
}

/**
 * Computes Indian GST (Normal 18% vs Section 32(5) Margin Scheme).
 * Under Margin Scheme for second-hand goods: GST = max(0, (SellingPrice - PurchaseCost) / 1.18 * 0.18).
 */
export function computeGstBreakdown(params: {
  sellingAmount: number;
  costBasis: number;
  treatment: 'normal' | 'margin_scheme';
  interstate?: boolean;
}): GstSplit {
  const { sellingAmount, costBasis, treatment, interstate = false } = params;
  if (treatment === 'margin_scheme') {
    const margin = Math.max(0, sellingAmount - costBasis);
    if (margin <= 0) {
      return { taxableValue: sellingAmount, cgst: 0, sgst: 0, igst: 0, totalGst: 0, treatment };
    }
    const taxableMargin = margin / 1.18;
    const gst = margin - taxableMargin;
    return {
      taxableValue: Math.round(taxableMargin * 100) / 100,
      cgst: interstate ? 0 : Math.round((gst / 2) * 100) / 100,
      sgst: interstate ? 0 : Math.round((gst / 2) * 100) / 100,
      igst: interstate ? Math.round(gst * 100) / 100 : 0,
      totalGst: Math.round(gst * 100) / 100,
      treatment
    };
  }
  const taxable = sellingAmount / 1.18;
  const gst = sellingAmount - taxable;
  return {
    taxableValue: Math.round(taxable * 100) / 100,
    cgst: interstate ? 0 : Math.round((gst / 2) * 100) / 100,
    sgst: interstate ? 0 : Math.round((gst / 2) * 100) / 100,
    igst: interstate ? Math.round(gst * 100) / 100 : 0,
    totalGst: Math.round(gst * 100) / 100,
    treatment
  };
}

/**
 * Staff Profit-Linked Incentive formula: 10 Reward Points per ₹100 of Net Gross Profit.
 */
export function computeRewardPointsForProfit(netProfit: number): number {
  if (netProfit <= 0) return 0;
  return Math.floor(netProfit / 100) * 10;
}

export function computeGstrSummary(
  salesTxns: Transaction[],
  eligibleItc: number
) {
  const b2b = salesTxns.filter((t) => Boolean(t.partyGstin || t.gstNumber));
  const b2c = salesTxns.filter((t) => !(t.partyGstin || t.gstNumber));
  const outputTax = salesTxns.reduce((acc, t) => acc + (t.gstAmount || 0), 0);
  const netLiability = Math.max(0, outputTax - eligibleItc);
  return {
    b2bCount: b2b.length,
    b2bTotal: b2b.reduce((a, t) => a + t.amount, 0),
    b2cCount: b2c.length,
    b2cTotal: b2c.reduce((a, t) => a + t.amount, 0),
    outputTax,
    eligibleItc,
    netLiability
  };
}

export function formatCurrency(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export function formatDate(ms: number): string {
  if (!ms || ms <= 0) return '-';
  return new Date(ms).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

export function formatDateTime(ms: number): string {
  if (!ms || ms <= 0) return '-';
  return new Date(ms).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}
