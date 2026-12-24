import type { Activity } from './stats';

export type Trouble = 'html' | 'unknown' | 'broken' | 'locked' | 'huge' | 'no-watch';
export class ExportError extends Error {
  constructor(public trouble: Trouble) { super(trouble); }
}

type List = keyof Activity;
/** The only text files we ever open. Messages, logins and profile files are not on this list. */
const TXT: Record<string, List> = {
  'watch history.txt': 'watch', 'video browsing history.txt': 'watch', 'like list.txt': 'likes', 'favorite videos.txt': 'saves', 'reposts.txt': 'reposts',
  'comments.txt': 'comments', 'searches.txt': 'searches', 'search history.txt': 'searches', 'share history.txt': 'shares',
};
/** Where each list lives in the known JSON layouts. */
const ROOTS = ['Your Activity', 'Likes and Favorites', 'Activity', 'Comment', 'Comments'];
const JSON_LISTS: [List, section: string, list: string][] = [
  ['watch', 'Watch History', 'VideoList'], ['watch', 'Video Browsing History', 'VideoList'], ['likes', 'Like List', 'ItemFavoriteList'],
  ['saves', 'Favorite Videos', 'FavoriteVideoList'], ['saves', 'Favorite Videos', 'FavoriteVideosList'], ['reposts', 'Reposts', 'RepostList'],
  ['comments', 'Comments', 'CommentsList'], ['searches', 'Searches', 'SearchList'], ['searches', 'Search History', 'SearchList'], ['shares', 'Share History', 'ShareHistoryList'],
];
const MAX_BYTES = 500e6, MAX_RATIO = 200, MAX_FILES = 5000, MAX_ROWS = 2e6;

const base = (path: string) => path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1).toLowerCase();
export const wanted = (name: string) => Object.hasOwn(TXT, base(name)) || /\.(zip|json|html?)$/i.test(name);

/** TikTok writes UTC, with or without saying so. */
export function parseDate(text: unknown): number {
  const m = typeof text === 'string' && /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(text);
  return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) : NaN;
}

class Rows {
  readonly activity: Activity = { watch: [], likes: [], saves: [], reposts: [], comments: [], searches: [], shares: [] };
  skipped = 0;
  add(list: List, date: unknown, text: unknown) {
    const t = parseDate(date), a = this.activity, s = typeof text === 'string' ? text : '';
    if (Number.isNaN(t)) { this.skipped++; return; }
    if (a[list].length >= MAX_ROWS) throw new ExportError('huge');
    if (list === 'watch') a.watch.push({ t, id: /(\d{8,})/.exec(s)?.[1] ?? s });
    else if (list === 'comments') a.comments.push({ t, text: s.trim() });
    else if (list === 'searches') { if (s.trim()) a.searches.push({ t, term: s }); }
    else if (list === 'shares') a.shares.push({ t, method: s.trim() || 'Other' });
    else a[list].push(t);
  }
}

/** Reads text piece by piece and stops if it grows past what an export could be. */
async function* chunks(blob: Blob, deflated: boolean): AsyncGenerator<string> {
  let size = 0;
  const count = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(part, out) {
      size += part.byteLength;
      if (size > MAX_BYTES || (size > 5e6 && size > blob.size * MAX_RATIO)) throw new ExportError('huge');
      out.enqueue(part);
    },
  });
  const raw = blob.stream() as ReadableStream<Uint8Array<ArrayBuffer>>;
  const reader = (deflated ? raw.pipeThrough(new DecompressionStream('deflate-raw')) : raw).pipeThrough(count).getReader(), text = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    yield text.decode(value, { stream: true });
  }
  yield text.decode();
}

const START = /^(?:Date|Creation Time): (\d{4}-\d\d-\d\d \d\d:\d\d:\d\d.*)$/i, FIELD = /^(Link|Comment|Search Term|Method|Sticker|Original Post Link|Shared Content)(?: ?): ?(.*)$/i;
const VALUE: Record<List, string> = { watch: 'link', likes: 'link', saves: 'link', reposts: 'link', comments: 'comment', searches: 'search term', shares: 'method' };

async function readTxt(list: List, text: AsyncIterable<string>, rows: Rows) {
  let date: string | undefined, value = '', open = false, rest = '';
  const flush = () => { if (date !== undefined) rows.add(list, date, value); date = undefined; value = ''; open = false; };
  const line = (l: string) => {
    const s = START.exec(l);
    if (s) { flush(); date = s[1]; return; }
    if (list !== 'comments' && /^(Date|Creation Time):/i.test(l)) { flush(); date = ''; return; } // unreadable date: counted as skipped
    const f = FIELD.exec(l);
    if (f) { open = f[1]!.toLowerCase() === VALUE[list]; if (open) value = f[2]!; }
    else if (open && list === 'comments' && l) value += `\n${l}`; // comments can have line breaks
  };
  for await (const part of text) {
    const lines = (rest + part).split(/\r?\n/);
    rest = lines.pop()!;
    for (const l of lines) line(l.trim().replace(/^\uFEFF/, ''));
  }
  line(rest.trim());
  flush();
}

const own = (o: unknown, key: string): unknown => (o && typeof o === 'object' && Object.hasOwn(o, key) ? (o as Record<string, unknown>)[key] : undefined);
const pick = (o: unknown, ...keys: string[]) => { for (const k of keys) { const v = own(o, k); if (v !== undefined && v !== null) return v; } return undefined; };

async function readJson(text: AsyncIterable<string>, rows: Rows) {
  const parts: string[] = [];
  for await (const p of text) parts.push(p);
  let data: unknown;
  try { data = JSON.parse(parts.join('').replace(/^\uFEFF/, '')); } catch { throw new ExportError('broken'); }
  parts.length = 0;
  let known = false;
  for (const [list, section, name] of JSON_LISTS) for (const root of ROOTS) {
    const at = own(own(data, root), section), items = own(at, name);
    known ||= at !== undefined;
    if (!Array.isArray(items) || rows.activity[list].length) continue; // the same list never counts twice
    for (const item of items) {
      const text = list === 'comments' ? pick(item, 'comment', 'Comment') : list === 'searches' ? pick(item, 'SearchTerm', 'searchTerm') : list === 'shares' ? pick(item, 'Method', 'method') : pick(item, 'Link', 'link', 'VideoLink');
      rows.add(list, pick(item, 'Date', 'date'), text);
    }
  }
  if (!known) throw new ExportError('unknown');
}

interface Entry { name: string; data: () => Promise<Blob>; deflated: boolean; size: number }

/** Lists what is in a ZIP from its index, without unpacking anything. */
async function zipEntries(zip: Blob): Promise<Entry[]> {
  const view = async (from: number, to: number) => new DataView(await zip.slice(from, to).arrayBuffer());
  const tailAt = Math.max(0, zip.size - 65_557), tail = await view(tailAt, zip.size);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new ExportError('broken');
  const total = tail.getUint16(end + 10, true), length = tail.getUint32(end + 12, true), start = tail.getUint32(end + 16, true);
  if (total > MAX_FILES || start === 0xffffffff || length > 50e6) throw new ExportError('huge');
  const index = await view(start, start + length), out: Entry[] = [], utf8 = new TextDecoder();
  for (let at = 0, i = 0; i < total; i++) {
    if (at + 46 > index.byteLength || index.getUint32(at, true) !== 0x02014b50) throw new ExportError('broken');
    const flags = index.getUint16(at + 8, true), method = index.getUint16(at + 10, true), packed = index.getUint32(at + 20, true), size = index.getUint32(at + 24, true);
    const nameLength = index.getUint16(at + 28, true), offset = index.getUint32(at + 42, true);
    const name = utf8.decode(new Uint8Array(index.buffer, at + 46, Math.min(nameLength, index.byteLength - at - 46)));
    at += 46 + nameLength + index.getUint16(at + 30, true) + index.getUint16(at + 32, true);
    if (!wanted(name)) continue;
    out.push({
      name, size, deflated: method === 8,
      data: async () => {
        if (flags & 1) throw new ExportError('locked');
        if (method !== 0 && method !== 8) throw new ExportError('broken');
        const head = await view(offset, offset + 30);
        if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw new ExportError('broken');
        const from = offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
        return zip.slice(from, from + packed);
      },
    });
  }
  return out;
}

/** Reads a TikTok export: the ZIP, a JSON file, or the text files from an unpacked one. */
export async function readExport(files: File[]): Promise<{ activity: Activity; skipped: number }> {
  const rows = new Rows(), entries: Entry[] = [];
  if (files.reduce((n, f) => n + f.size, 0) > MAX_BYTES) throw new ExportError('huge');
  for (const f of files) {
    const magic = new Uint8Array(await f.slice(0, 4).arrayBuffer());
    if (magic[0] === 0x50 && magic[1] === 0x4b) entries.push(...(await zipEntries(f)));
    else entries.push({ name: f.name, size: f.size, deflated: false, data: async () => f });
  }
  const json = entries.filter((e) => /\.json$/i.test(e.name)).sort((a, b) => Number(/user_data/i.test(b.name)) - Number(/user_data/i.test(a.name)) || b.size - a.size)[0];
  const texts = entries.filter((e) => Object.hasOwn(TXT, base(e.name)));
  if (!json && !texts.length) throw new ExportError(entries.some((e) => /\.html?$/i.test(e.name)) ? 'html' : 'unknown');
  try {
    if (json) await readJson(chunks(await json.data(), json.deflated), rows);
    else {
      const seen = new Set<string>();
      for (const e of texts) {
        if (seen.has(base(e.name))) continue;
        seen.add(base(e.name));
        await readTxt(TXT[base(e.name)]!, chunks(await e.data(), e.deflated), rows);
      }
    }
  } catch (e) { throw e instanceof ExportError ? e : new ExportError('broken'); }
  if (!rows.activity.watch.length) throw new ExportError('no-watch');
  return { activity: rows.activity, skipped: rows.skipped };
}
