import React, { useState } from 'react';
import { MapPin, X, AlertTriangle, Search } from 'lucide-react';
import { findLeads, APIFY_TOKEN_KEY } from '../../services/googleMapsFinder';
import { parseLeadFile } from '../../services/excelParser';
import type { Lead, ImportSummary } from '../../types/lead';
import { Button } from '../ui/Button';

const SUGGESTED = ['interior designer', 'dental clinic', 'gym', 'salon', 'physiotherapist',
  'coaching centre', 'wedding photographer', 'restaurant', 'boutique', 'caterer'];

interface FindLeadsModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingLeads: Lead[];
  onImportSuccess: (leads: Lead[], summary: ImportSummary) => void;
}

const inputCls = 'w-full px-3 py-2.5 text-sm rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500';

export const FindLeadsModal: React.FC<FindLeadsModalProps> = ({ isOpen, onClose, existingLeads, onImportSuccess }) => {
  const [token, setToken] = useState(() => localStorage.getItem(APIFY_TOKEN_KEY) || '');
  const [editToken, setEditToken] = useState(() => !localStorage.getItem(APIFY_TOKEN_KEY));
  const [city, setCity] = useState(() => localStorage.getItem('leadflow_last_city') || '');
  const [niches, setNiches] = useState<string[]>(['interior designer', 'dental clinic']);
  const [howMany, setHowMany] = useState(40);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const toggle = (n: string) => setNiches((cur) => (cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n]));
  const canSearch = token.trim() && city.trim() && niches.length > 0 && !busy;

  const run = async () => {
    setError(null);
    setBusy(true);
    localStorage.setItem(APIFY_TOKEN_KEY, token.trim());
    localStorage.setItem('leadflow_last_city', city.trim());
    try {
      const { file, scraped, found } = await findLeads({
        token: token.trim(), city: city.trim(), niches, maxPerNiche: howMany, onProgress: setProgress,
      });
      if (found === 0) {
        setError(`Checked ${scraped} businesses: no new ones without a website (ones you already found are skipped). Try a smaller area like "Whitefield, Bangalore", a smaller city, or other business types.`);
        return;
      }
      const { leads, summary } = await parseLeadFile(file, existingLeads);
      onImportSuccess(leads, summary);
      onClose();
    } catch (e: any) {
      setError(e.message || 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
      setProgress('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/70" role="dialog" aria-modal="true" aria-labelledby="find-leads-title">
      <div className="bg-white dark:bg-zinc-900 rounded-lg shadow-xl border border-zinc-200 dark:border-zinc-800 w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-md bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center">
              <MapPin className="w-4 h-4 text-emerald-600" strokeWidth={1.75} />
            </div>
            <div>
              <h2 id="find-leads-title" className="text-base font-semibold text-zinc-900 dark:text-zinc-100">Find new clients</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Good businesses on Google Maps that have no website</p>
            </div>
          </div>
          <button onClick={onClose} disabled={busy} aria-label="Close" className="p-1.5 rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div role="alert" className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-md text-sm text-rose-700 dark:text-rose-300 flex gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{error}</span>
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">1. Which city or area?</span>
            <input className={inputCls} value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Coimbatore, or Whitefield Bangalore" disabled={busy} />
          </label>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-zinc-900 dark:text-zinc-100">2. What kind of businesses? <span className="text-zinc-500 font-normal">(tap to pick)</span></legend>
            <div className="flex flex-wrap gap-2">
              {SUGGESTED.map((n) => (
                <button key={n} type="button" onClick={() => toggle(n)} disabled={busy} aria-pressed={niches.includes(n)}
                  className={`px-3 py-1.5 rounded-full text-sm border transition-colors ${niches.includes(n)
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'}`}>
                  {n}
                </button>
              ))}
            </div>
          </fieldset>

          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">3. How many to check per type?</span>
            <select className={inputCls} value={howMany} onChange={(e) => setHowMany(Number(e.target.value))} disabled={busy}>
              <option value={20}>20 (quick test)</option>
              <option value={40}>40 (recommended)</option>
              <option value={100}>100 (uses more free credit)</option>
            </select>
            <span className="text-xs text-zinc-500">Free Apify credit checks about 1,200 businesses a month. Only ones with no website are added.</span>
          </label>

          {editToken ? (
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Apify key <span className="text-zinc-500 font-normal">(one time)</span></span>
              <input className={inputCls} type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="apify_api_…" autoComplete="off" disabled={busy} />
              <span className="text-xs text-zinc-500">
                Free at <a className="text-emerald-600 underline" href="https://console.apify.com/settings/integrations" target="_blank" rel="noreferrer">apify.com → Settings → API & Integrations</a>. Saved only in this browser.
              </span>
            </label>
          ) : (
            <p className="text-xs text-zinc-500">Apify key saved. <button type="button" className="text-emerald-600 underline" onClick={() => setEditToken(true)}>Change</button></p>
          )}

          {busy && <p className="text-sm text-zinc-700 dark:text-zinc-300" aria-live="polite">{progress}</p>}
        </div>

        <div className="px-6 py-4 bg-zinc-50 dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex justify-end gap-2.5">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="success" onClick={run} disabled={!canSearch}
            icon={busy ? <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Search className="w-4 h-4" />}>
            {busy ? 'Finding…' : 'Find clients'}
          </Button>
        </div>
      </div>
    </div>
  );
};
