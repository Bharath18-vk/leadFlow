import * as XLSX from 'xlsx';

// Finds Google Maps businesses with no real website through Apify's Google Maps scraper,
// and returns them as a spreadsheet File so the normal import (dedupe, scoring) handles them.
const ACTOR = 'compass~crawler-google-places';
const API = 'https://api.apify.com/v2';
export const APIFY_TOKEN_KEY = 'leadflow_apify_token';
const SEEN_KEY = 'leadflow_seen_place_ids';

// A social page or directory listing is not a real website: still a prospect.
const NOT_A_WEBSITE = ['facebook.com', 'instagram.com', 'justdial.com', 'indiamart.com', 'sulekha.com',
  'wa.me', 'whatsapp.com', 'linktr.ee', 'business.site', 'g.page'];

interface Place {
  title?: string; phone?: string; phoneUnformatted?: string; website?: string;
  totalScore?: number; reviewsCount?: number; imagesCount?: number; categoryName?: string;
  city?: string; neighborhood?: string; address?: string; placeId?: string; url?: string;
  permanentlyClosed?: boolean; temporarilyClosed?: boolean;
}

export function hasRealWebsite(url?: string): boolean {
  const u = (url || '').trim().toLowerCase();
  return !!u && !NOT_A_WEBSITE.some((d) => u.includes(d));
}

export function isGoodLead(p: Place, minRating = 4, minReviews = 10): boolean {
  return !p.permanentlyClosed && !p.temporarilyClosed && !!(p.phoneUnformatted || p.phone) && !!p.title
    && !hasRealWebsite(p.website) && (p.totalScore || 0) >= minRating && (p.reviewsCount || 0) >= minReviews;
}

export function buildMessage(p: Place, city: string): string {
  const name = (p.title || '').trim();
  const rating = p.totalScore || 0;
  const reviews = p.reviewsCount || 0;
  const category = (p.categoryName || 'business').toLowerCase();
  const proof = reviews >= 20
    ? `${rating}★ from ${reviews} reviews, your customers clearly love you.`
    : `Your ${rating}★ rating stood out.`;
  return `Hi ${name} team! I found you on Google Maps. ${proof}\n\n`
    + `I noticed you don't have a website yet, so people who search "${category} in ${p.city || city}" on Google `
    + `can't see your work, prices or reviews in one place, and many pick a competitor who has one.\n\n`
    + `I'm a web developer. I build fast, mobile-friendly websites with a WhatsApp button, so customers message you directly.\n\n`
    + `Can I make a free sample homepage for ${name} and send it here? No cost to look at it.`;
}

async function apify<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${API}${path}${sep}token=${encodeURIComponent(token)}`, init);
  if (res.status === 401) throw new Error('Your Apify token is wrong or was deleted. Paste a new one.');
  if (res.status === 402 || res.status === 403) throw new Error('Your free Apify credit for this month is used up.');
  if (!res.ok) throw new Error(`Google Maps search failed (error ${res.status}). Try again in a minute.`);
  return res.json();
}

export async function findLeads(opts: {
  token: string; city: string; niches: string[]; maxPerNiche: number; onProgress?: (msg: string) => void;
}): Promise<{ file: File; scraped: number; found: number }> {
  const { token, city, niches, maxPerNiche, onProgress } = opts;
  onProgress?.('Starting Google Maps search…');
  const { data: run } = await apify<{ data: { id: string; status: string; defaultDatasetId: string } }>(
    `/acts/${ACTOR}/runs`, token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        searchStringsArray: niches.map((n) => `${n} in ${city}`),
        maxCrawledPlacesPerSearch: maxPerNiche, language: 'en', skipClosedPlaces: true,
      }),
    });

  let status = run.status;
  const started = Date.now();
  while (!['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT'].includes(status)) {
    onProgress?.(`Searching Google Maps… ${Math.round((Date.now() - started) / 1000)}s (usually 1–3 minutes)`);
    // waitForFinish holds the request open up to 30s, so this loop polls gently.
    status = (await apify<{ data: { status: string } }>(`/actor-runs/${run.id}?waitForFinish=30`, token)).data.status;
  }
  if (status !== 'SUCCEEDED') throw new Error(`Google Maps search ${status.toLowerCase()}. Try again.`);

  onProgress?.('Picking businesses with no website…');
  const places = await apify<Place[]>(`/datasets/${run.defaultDatasetId}/items?clean=true`, token);
  const seen = new Set<string>(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'));
  const picked = new Map<string, Place>();
  for (const p of places) {
    const id = p.placeId || `${p.title}|${p.phoneUnformatted || p.phone}`;
    if (!seen.has(id) && !picked.has(id) && isGoodLead(p)) picked.set(id, p);
  }
  localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, ...picked.keys()]));

  const rows = [...picked.values()]
    .sort((a, b) => (b.reviewsCount || 0) - (a.reviewsCount || 0))
    .map((p) => ({
      'Business Name': p.title, Phone: p.phoneUnformatted || p.phone, Category: p.categoryName || '',
      Rating: p.totalScore || 0, Reviews: p.reviewsCount || 0, Images: p.imagesCount || 0,
      City: p.city || city, Area: p.neighborhood || '', Address: p.address || '', 'Place ID': p.placeId || '',
      'Google Maps URL': p.url || '', 'Personalized WhatsApp Message': buildMessage(p, city),
    }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Leads');
  const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const file = new File([bytes], `Google Maps: ${niches.join(', ')} in ${city}.xlsx`);
  return { file, scraped: places.length, found: rows.length };
}
