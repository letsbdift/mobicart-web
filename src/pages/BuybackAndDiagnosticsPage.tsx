import React, { useState } from 'react';
import { Calculator, Loader2, Smartphone, Sparkles } from 'lucide-react';
import { useMobiCart } from '../context/MobiCartContext';
import { BUILT_IN_TAC_SPECS } from '../data/tacCatalog';
import { DeviceGrade } from '../types/models';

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

export const BuybackAndDiagnosticsPage: React.FC<{
  mode: 'buyback' | 'diagnostics';
  onProceedToBuy?: () => void;
}> = ({ mode, onProceedToBuy }) => {
  const { devices, currentUser, saveDiagnosticReport, setBuybackHandoff, showToast } = useMobiCart();

  const [flowMode, setFlowMode] = useState<'new' | 'stock'>(mode === 'diagnostics' ? 'stock' : 'new');

  // New Device Buyback Assessment
  const [imei, setImei] = useState('');
  const [selectedTac, setSelectedTac] = useState(BUILT_IN_TAC_SPECS[0].tac);
  const [grade, setGrade] = useState<string>(DeviceGrade.A);
  const [hasBox, setHasBox] = useState(true);
  const [hasCharger, setHasCharger] = useState(true);
  const [geminiKey, setGeminiKey] = useState(() => localStorage.getItem('mobicart_gemini_api_key') || '');
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const spec = BUILT_IN_TAC_SPECS.find((s) => s.tac === selectedTac) || BUILT_IN_TAC_SPECS[0];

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

  const requestGeminiValuation = async () => {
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
        `and resale margin guidance for: ${spec.brand} ${spec.model} (${spec.ram}/${spec.storage}), Grade=${grade}, ` +
        `HardwarePassed=${passedHardware}/13, Battery=${batPct}%, Failed=[${failed || 'None'}], Box=${hasBox}, Charger=${hasCharger}.`;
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
          Buyback &amp; Phone Check (Unified Diagnostics)
        </h1>
        <select
          value={flowMode}
          onChange={(e) => setFlowMode(e.target.value as 'new' | 'stock')}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold text-slate-900"
        >
          <option value="new">Assess New Device (Buyback)</option>
          <option value="stock">Diagnose Existing Stock</option>
        </select>
      </div>

      <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
        {flowMode === 'new' ? (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                value={imei}
                onChange={(e) => setImei(e.target.value.replace(/\D/g, '').slice(0, 15))}
                placeholder="IMEI Number (Optional)"
                className="rounded-xl border px-3 py-2 text-sm"
              />
              <select value={selectedTac} onChange={(e) => setSelectedTac(e.target.value)} className="rounded-xl border px-3 py-2 text-sm">
                {BUILT_IN_TAC_SPECS.map((s) => <option key={s.tac} value={s.tac}>{s.brand} {s.model} ({s.storage})</option>)}
              </select>
              <select value={grade} onChange={(e) => setGrade(e.target.value)} className="rounded-xl border px-3 py-2 text-sm">
                <option>{DeviceGrade.A}</option><option>{DeviceGrade.B}</option><option>{DeviceGrade.C}</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-4 text-xs font-semibold">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={hasBox} onChange={(e) => setHasBox(e.target.checked)} /> Original Box</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={hasCharger} onChange={(e) => setHasCharger(e.target.checked)} /> Original Charger</label>
            </div>
          </>
        ) : (
          <select value={diagId} onChange={(e) => setDiagId(e.target.value)} className="w-full rounded-xl border px-3 py-2 text-sm">
            {activeDevices.map((d) => <option key={d.id} value={d.id}>{d.brand} {d.model} (IMEI {d.imei})</option>)}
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
                      setBuybackHandoff({
                        spec,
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
