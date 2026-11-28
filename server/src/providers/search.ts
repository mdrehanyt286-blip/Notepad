import { config } from '../config.js';
import { unseal } from '../crypto.js';
import { one } from '../db.js';
import { UpstreamError } from '../errors.js';
import { fetchWithTimeout, readError, requireKey } from './base.js';

export type SearchResult = { title: string; url: string; snippet: string };

function keyFor(provider: string, userId: string): string {
  const row = one<{ api_key: string }>('SELECT api_key FROM provider_configs WHERE provider = ? AND (user_id = ? OR user_id IS NULL) ORDER BY user_id IS NOT NULL DESC LIMIT 1', provider, userId);
  const env: Record<string, string> = { brave: config.braveKey, serper: config.serperKey };
  return requireKey((row ? unseal(row.api_key) : '') || env[provider] || '', provider);
}

/** Real web search. Falls back to DuckDuckGo's public instant-answer API when no key is set. */
export async function webSearch(userId: string, query: string): Promise<{ results: SearchResult[]; provider: string; engine_note?: string }> {
  let brave = '';
  let serper = '';
  try { brave = keyFor('brave', userId); } catch { /* optional */ }
  try { serper = keyFor('serper', userId); } catch { /* optional */ }

  if (brave) {
    const res = await fetchWithTimeout(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5`, {
      headers: { 'X-Subscription-Token': brave, Accept: 'application/json' },
    }, 30000);
    if (!res.ok) throw new UpstreamError('Brave Search', await readError(res, 'Brave Search'));
    const data: any = await res.json();
    return { provider: 'brave', results: (data?.web?.results || []).slice(0, 5).map((r: any) => ({ title: r.title, url: r.url, snippet: r.description || '' })) };
  }

  if (serper) {
    const res = await fetchWithTimeout('https://google.serper.dev/search', {
      method: 'POST', headers: { 'X-API-KEY': serper, 'Content-Type': 'application/json' }, body: JSON.stringify({ q: query, num: 5 }),
    }, 30000);
    if (!res.ok) throw new UpstreamError('Serper', await readError(res, 'Serper'));
    const data: any = await res.json();
    return { provider: 'serper', results: (data?.organic || []).slice(0, 5).map((r: any) => ({ title: r.title, url: r.link, snippet: r.snippet || '' })) };
  }

  const res = await fetchWithTimeout(`https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`, {}, 30000);
  if (!res.ok) throw new UpstreamError('DuckDuckGo', await readError(res, 'DuckDuckGo'));
  const data: any = await res.json();
  const results: SearchResult[] = [];
  if (data?.AbstractText) results.push({ title: data.Heading || query, url: data.AbstractURL || '', snippet: data.AbstractText });
  for (const topic of data?.RelatedTopics || []) {
    if (results.length >= 5) break;
    if (topic?.FirstURL && topic?.Text) results.push({ title: topic.Text.split(' - ')[0], url: topic.FirstURL, snippet: topic.Text });
  }
  return {
    provider: 'duckduckgo',
    results,
    engine_note: results.length ? 'Instant-answer results. Set BRAVE_SEARCH_API_KEY or SERPER_API_KEY for full web search.' : 'No instant-answer results found. Configure Brave Search or Serper for full web results.',
  };
}

export async function youtubeSearch(userId: string, query: string) {
  let key = '';
  try { key = keyFor('youtube', userId); } catch { /* optional */ }
  if (!key) key = config.youtubeKey;
  if (!key) throw new (await import('../errors.js')).ConfigurationRequired('YouTube Data API');
  const res = await fetchWithTimeout(`https://www.googleapis.com/youtube/v3/search?part=snippet&maxResults=5&q=${encodeURIComponent(query)}&type=video&key=${encodeURIComponent(key)}`, {}, 30000);
  if (!res.ok) throw new UpstreamError('YouTube Data API', await readError(res, 'YouTube'));
  const data: any = await res.json();
  return (data?.items || []).map((i: any) => ({ id: i.id?.videoId, title: i.snippet?.title, channel: i.snippet?.channelTitle, url: `https://www.youtube.com/watch?v=${i.id?.videoId}` }));
}
