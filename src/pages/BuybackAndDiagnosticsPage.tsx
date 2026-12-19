import React, { useMemo, useState } from 'react';
import { Calculator, ChevronDown, Loader2, Search, Smartphone, Sparkles } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { BRANDS, BUILT_IN_TAC_SPECS, lookupTacSpec } from '../data/tacCatalog';
import { DeviceGrade, TacSpec } from '../types/models';

async function fetchGeminiBuybackValuation(apiKey: string, prompt: string): Promise<string> {
  const key = apiKey.trim();
  if (!key) throw new Error('Enter your Gemini API key to fetch a live AI valuation.');

  let modelsToTry = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
  try {
    const listResp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`);
    if (listResp.ok) {
      const data = (await listResp.json()) as {
        models?: { name?: string; supportedGenerationMethods?: string[] }[];
      };
      const discovered = (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => (m.name || '').replace(/^models\//, ''))
        .filter((n) => n && !n.includes('embedding'));
      if (discovered.length) {
        const sorted = [...discovered].sort((a, b) => {
          const score = (id: string) =>
            id.includes('2.5-flash') ? 100 : id.includes('2.0-flash') ? 90 : id.includes('flash') ? 70 : id.includes('pro') ? 60 : 10;
          return score(b) - score(a);
        });
        modelsToTry = sorted.slice(0, 3);
      }
    }
  } catch {
    // fall through to default ranked models
  }

  let lastErr = 'Unable to reach Gemini AI service.';
  for (const model of modelsToTry) {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 1024 }
        })
      }
    );
    if (!resp.ok) {
      lastErr = `Gemini API error (${resp.status})`;
      continue;
    }
    const json = (await resp.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = (json.candidates?.[0]?.content?.parts || [])
      .map((p) => p.text || '')
      .join('')
      .trim();
    if (text) return text;
  }
  throw new Error(lastErr);
}

const OTHER_KEY = '__OTHER_UNLISTED__';

export const BuybackAndDiagnosticsPage: React.FC<{
  mode: 'buyback' | 'diagnostics';
  onProceedToBuy?: () => void;
}> = ({ mode, onProceedToBuy }) => {
  const { devices, tacSpecs, currentUser, saveDiagnosticReport, setBuybackHandoff, showToast } = useMobiCart();

  const [flowMode, setFlowMode] = useState<'new' | 'stock'>(mode === 'diagnostics' ? 'stock' : 'new');

  // Unified catalog (remote + built-in)
  const catalogSpecs = useMemo(() => {
    const seen = new Set<string>();
    return [...tacSpecs, ...BUILT_IN_TAC_SPECS].filter((s) => {
      const key = `${s.brand}|${s.model}|${s.storage}|${s.ram}`.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [tacSpecs]);

  // Assess Phone Health fields
  const [imei, setImei] = useState('');
  const [selectedTac, setSelectedTac] = useState(catalogSpecs[0]?.tac || OTHER_KEY);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const [unmatchedImeiNotice, setUnmatchedImeiNotice] = useState<string | null>(null);

  // Unlisted custom model fields
  const [customBrand, setCustomBrand] = useState('');
  const [customModelName, setCustomModelName] = useState('');
  const [customStorageRam, setCustomStorageRam] = useState('');

  const [grade, setGrade] = useState<string>(DeviceGrade.A);
  const [deviceAgeMonths, setDeviceAgeMonths] = useState('6');
  const [hasBox, setHasBox] = useState(true);
  const [hasCharger, setHasCharger] = useState(true);
  const [geminiKey, setGeminiKey] = useState(() => localStorage.getItem('mobicart_gemini_api_key') || '');
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const isUnlisted = selectedTac === OTHER_KEY;
  const catalogMatch = useMemo(() => catalogSpecs.find((s) => s.tac === selectedTac), [catalogSpecs, selectedTac]);

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return catalogSpecs;
    return catalogSpecs.filter((s) =>
      `${s.brand} ${s.model} ${s.storage} ${s.ram}`.toLowerCase().includes(q)
    );
  }, [catalogSpecs, modelSearch]);

  // Parse Storage / RAM string if entered as "128 GB / 8 GB" or "256 GB"
  const resolvedSpec: TacSpec = useMemo(() => {
    if (!isUnlisted && catalogMatch) return catalogMatch;
    const parts = customStorageRam
      .split(/[\/,]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    const parsedStorage = parts[0] || '128 GB';
    const parsedRam = parts[1] || '8 GB';
    return {
      id: imei.slice(0, 8) || 'CUSTOM',
      tac: imei.slice(0, 8) || 'CUSTOM',
      brand: customBrand.trim() || BRANDS[0],
      model: customModelName.trim() || 'Unlisted Model',
      ram: parsedRam,
      storage: parsedStorage,
      color: 'Black',
      baseBuybackPrice: 0,
      typicalRetailPrice: 0
    };
  }, [isUnlisted, catalogMatch, customBrand, customModelName, customStorageRam, imei]);

  const handleImeiChange = (raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(0, 15);
    setImei(clean);
    if (clean.length >= 8) {
      const hit = lookupTacSpec(clean, tacSpecs);
      if (hit) {
        setSelectedTac(hit.tac);
        setUnmatchedImeiNotice(null);
      } else {
        setUnmatchedImeiNotice(
          `IMEI prefix ${clean.slice(0, 8)} not matched in catalog — retained in IMEI field. Search models below or choose Other / Unlisted Model.`
        );
      }
    } else {
      setUnmatchedImeiNotice(null);
    }
  };

  // Existing Stock Selection
  const activeDevices = devices.filter((d) => d.status !== 'Sold');
  const [diagId, setDiagId] = useState(activeDevices[0]?.id || '');

  // Shared 13-point Hardware Checklist
  const [checks, setChecks] = useState({
    displayOk: true,
    touchOk: true,
    frontCameraOk: true,
    backCameraOk: true,
    micOk: true,
    speakerOk: true,
    earpieceOk: true,
    chargingPortOk: true,
    wifiBluetoothOk: true,
    biometricsOk: true,
    networkSimOk: true,
    physicalFrameOk: true
  });
  const [batPct, setBatPct] = useState('90');

  const passedHardware =
    Object.values(checks).filter(Boolean).length + ((Number(batPct) || 90) >= 80 ? 1 : 0);

  const validateUnlistedIfActive = (): boolean => {
    if (isUnlisted && !customModelName.trim()) {
      showToast('Enter a Model Name for Other / Unlisted Model.');
      return false;
    }
    return true;
  };

  const requestGeminiValuation = async () => {
    if (!validateUnlistedIfActive()) return;
    setAiLoading(true);
    setAiResult(null);
    setAiError(null);
    try {
      if (geminiKey.trim()) {
        localStorage.setItem('mobicart_gemini_api_key', geminiKey.trim());
      }
      const failed = Object.entries(checks)
        .filter(([, ok]) => !ok)
        .map(([k]) => k.replace(/Ok$/, ''))
        .join(', ');
      const prompt =
        `You are a used-mobile buyback valuation specialist in India (currency INR ₹). ` +
        `Provide a concise 3-bullet valuation estimate (Conservative Offer, Fair Buyback Offer, Max Ceiling) ` +
        `and resale margin guidance for: ${resolvedSpec.brand} ${resolvedSpec.model} ` +
        `(${customStorageRam.trim() || `${resolvedSpec.ram}/${resolvedSpec.storage}`}), Grade=${grade}, ` +
        `AgeMonths=${deviceAgeMonths || 'N/A'}, HardwarePassed=${passedHardware}/13, Battery=${batPct}%, ` +
        `ChargingPortOK=${checks.chargingPortOk}, Failed=[${failed || 'None'}], Box=${hasBox}, Charger=${hasCharger}` +
        `${imei ? `, IMEI=${imei}` : ''}.`;
      const reply = await fetchGeminiBuybackValuation(geminiKey, prompt);
      setAiResult(reply);
    } catch (err) {
      setAiError((err as Error).message || 'Gemini AI valuation unavailable.');
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">
          {flowMode === 'new' ? (
            <Calculator className="h-5 w-5 text-[#134E35]" />
          ) : (
            <Smartphone className="h-5 w-5 text-[#134E35]" />
          )}
          Assess Phone Health &amp; Buyback
        </h1>

        <div className="flex flex-col items-end gap-1">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
            Inspection Mode
          </span>
          <select
            aria-label="Inspection Mode"
            value={flowMode}
            onChange={(e) => setFlowMode(e.target.value as 'new' | 'stock')}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold text-slate-900"
          >
            <option value="new">Assess Phone Health &amp; Buyback</option>
            <option value="stock">Diagnose Existing Stock</option>
          </select>
        </div>
      </div>

      <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
        {flowMode === 'new' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">IMEI Number (Optional)</label>
                <input
                  value={imei}
                  onChange={(e) => handleImeiChange(e.target.value)}
                  placeholder="IMEI Number (Optional)"
                  className="w-full rounded-xl border px-3 py-2 text-sm tabular-nums"
                />
              </div>

              {/* Searchable Select Reference Model Picker */}
              <div className="relative">
                <label className="mb-1 block text-[11px] font-bold text-slate-600">Select Reference Model</label>
                <button
                  type="button"
                  onClick={() => setPickerOpen((o) => !o)}
                  className="flex w-full items-center justify-between rounded-xl border bg-white px-3 py-2 text-left text-sm font-medium text-slate-900"
                >
                  <span className="truncate">
                    {isUnlisted
                      ? 'Other / Unlisted Model'
                      : catalogMatch
                        ? `${catalogMatch.brand} ${catalogMatch.model} (${catalogMatch.storage})`
                        : 'Select Reference Model'}
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                </button>

                {pickerOpen && (
                  <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                    <div className="flex items-center gap-2 border-b bg-slate-50 px-3 py-2">
                      <Search className="h-3.5 w-3.5 text-slate-400" />
                      <input
                        value={modelSearch}
                        onChange={(e) => setModelSearch(e.target.value)}
                        placeholder="Search brand, model, or storage..."
                        className="w-full bg-transparent text-xs focus:outline-none"
                        autoFocus
                      />
                    </div>
                    <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                      {filteredModels.map((s) => (
                        <button
                          key={s.tac}
                          type="button"
                          onClick={() => {
                            setSelectedTac(s.tac);
                            setPickerOpen(false);
                            setModelSearch('');
                          }}
                          className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-emerald-50 ${
                            selectedTac === s.tac ? 'bg-emerald-50 font-bold text-[#134E35]' : 'text-slate-800'
                          }`}
                        >
                          <span>{s.brand} {s.model}</span>
                          <span className="text-[11px] text-slate-500">{s.ram}/{s.storage}</span>
                        </button>
                      ))}
                      {filteredModels.length === 0 && (
                        <p className="px-3 py-2 text-[11px] text-slate-500">
                          No matching reference model found — select below:
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTac(OTHER_KEY);
                          setPickerOpen(false);
                        }}
                        className={`flex w-full items-center justify-between bg-amber-50/70 px-3 py-2.5 text-left text-xs font-extrabold text-amber-900 hover:bg-amber-100 ${
                          isUnlisted ? 'ring-1 ring-inset ring-amber-400' : ''
                        }`}
                      >
                        <span>Other / Unlisted Model</span>
                        <span className="text-[10px] uppercase">Custom Entry</span>
                      </button>
                    </div>
                  </div>
                )}

                {unmatchedImeiNotice && (
                  <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">
                    {unmatchedImeiNotice}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">Condition Grade</label>
                  <select value={grade} onChange={(e) => setGrade(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-sm">
                    <option>{DeviceGrade.A}</option>
                    <option>{DeviceGrade.B}</option>
                    <option>{DeviceGrade.C}</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600">Age (Months)</label>
                  <input
                    type="number"
                    min="0"
                    value={deviceAgeMonths}
                    onChange={(e) => setDeviceAgeMonths(e.target.value)}
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>

            {/* Inline Custom Model Fields when Other / Unlisted Model is selected */}
            {isUnlisted && (
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-amber-950">Brand</label>
                  <input
                    list="mobicart-brands-list"
                    value={customBrand}
                    onChange={(e) => setCustomBrand(e.target.value)}
                    placeholder="e.g. Samsung, Nothing, Lava"
                    className="w-full rounded-xl border bg-white px-3 py-2 text-xs font-medium"
                  />
                  <datalist id="mobicart-brands-list">
                    {BRANDS.map((b) => (
                      <option key={b} value={b} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-amber-950">
                    Model Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    value={customModelName}
                    onChange={(e) => setCustomModelName(e.target.value)}
                    placeholder="Required (e.g. Galaxy M35 5G)"
                    className="w-full rounded-xl border bg-white px-3 py-2 text-xs font-medium"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-amber-950">Storage / RAM (Optional)</label>
                  <input
                    value={customStorageRam}
                    onChange={(e) => setCustomStorageRam(e.target.value)}
                    placeholder="e.g. 128 GB / 8 GB"
                    className="w-full rounded-xl border bg-white px-3 py-2 text-xs font-medium"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-4 text-xs font-semibold">
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={hasBox} onChange={(e) => setHasBox(e.target.checked)} /> Original Box
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={hasCharger} onChange={(e) => setHasCharger(e.target.checked)} /> Original Charger
              </label>
            </div>
          </div>
        ) : (
          <select value={diagId} onChange={(e) => setDiagId(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-sm">
            {activeDevices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.brand} {d.model} (IMEI {d.imei})
              </option>
            ))}
          </select>
        )}

        <div className="space-y-3 border-t pt-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-extrabold text-slate-900">13-Point Hardware Check</p>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${passedHardware >= 11 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
              {passedHardware}/13 Passed
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 text-xs font-semibold">
            {Object.entries(checks).map(([k, v]) => (
              <label key={k} className="flex items-center gap-2 rounded-xl border p-2.5">
                <input type="checkbox" checked={v} onChange={(e) => setChecks({ ...checks, [k]: e.target.checked })} />
                <span>{k.replace(/Ok$/, '').replace(/([A-Z])/g, ' $1')}</span>
              </label>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <label className="text-xs font-bold">Battery Health %:</label>
            <input value={batPct} onChange={(e) => setBatPct(e.target.value)} type="number" className="w-24 rounded-xl border px-3 py-1.5 text-sm" />
            {flowMode === 'stock' && (
              <button
                onClick={async () => {
                  const target = activeDevices.find((d) => d.id === diagId);
                  if (!target) return;
                  await saveDiagnosticReport(target, { ...checks, batteryHealthPercent: Number(batPct) || 90, technicianName: 'Web Check', notes: '', checkedAt: Date.now() });
                  showToast('Diagnostic checklist saved to Firestore!');
                }}
                className="ml-auto rounded-xl bg-[#134E35] px-4 py-2 text-xs font-bold text-white"
              >
                Save Diagnostics to Device
              </button>
            )}
          </div>
        </div>

        {flowMode === 'new' && (
          <div className="space-y-3 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-extrabold text-indigo-950">
                <Sparkles className="h-4 w-4 text-indigo-600" /> Gemini AI Valuation Estimate
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={requestGeminiValuation}
                  className="flex items-center gap-1.5 rounded-xl bg-[#134E35] px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                >
                  {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {aiLoading ? 'Estimating...' : 'Get Gemini AI Valuation'}
                </button>
                {onProceedToBuy && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!validateUnlistedIfActive()) return;
                      setBuybackHandoff({
                        spec: resolvedSpec,
                        imei,
                        grade,
                        hasBox,
                        hasCharger,
                        diagnosticReport: {
                          ...checks,
                          batteryHealthPercent: Number(batPct) || 90,
                          technicianName: currentUser?.name || 'Staff',
                          notes: '',
                          checkedAt: Date.now()
                        }
                      });
                      onProceedToBuy();
                    }}
                    className="rounded-xl border border-[#134E35] bg-white px-4 py-2 text-xs font-bold text-[#134E35]"
                  >
                    Proceed to Buy Mobile →
                  </button>
                )}
              </div>
            </div>

            <input
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder="Gemini API Key (saved locally in browser)"
              className="w-full rounded-xl border bg-white px-3 py-2 text-xs"
            />

            {aiResult && (
              <div className="whitespace-pre-wrap rounded-xl bg-white p-4 text-xs leading-relaxed text-slate-800 shadow-sm">
                {aiResult}
              </div>
            )}
            {aiError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                {aiError}
              </div>
            )}
            {!aiResult && !aiError && !aiLoading && (
              <p className="text-xs text-slate-500">
                Run the 13-point check above and click &ldquo;Get Gemini AI Valuation&rdquo; to compute a live AI offer range.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
