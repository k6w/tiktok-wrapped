/// <reference types="node" />
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseDate, readExport, type Trouble } from './export';

const file = (name: string, body: string | Uint8Array) => new File([body as BlobPart], name);
/** A tiny ZIP writer, so no real export is ever needed. */
function zip(files: Record<string, string>, { flags = 0, store = false } = {}) {
  const parts: Buffer[] = [], index: Buffer[] = [];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), body = store ? raw : deflateRawSync(raw), n = Buffer.from(name), head = Buffer.alloc(30), row = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50); head.writeUInt16LE(store ? 0 : 8, 8); head.writeUInt16LE(n.length, 26);
    row.writeUInt32LE(0x02014b50); row.writeUInt16LE(flags, 8); row.writeUInt16LE(store ? 0 : 8, 10); row.writeUInt32LE(body.length, 20); row.writeUInt32LE(raw.length, 24); row.writeUInt16LE(n.length, 28); row.writeUInt32LE(at, 42);
    parts.push(head, n, body); index.push(row, n);
    at += 30 + n.length + body.length;
  }
  const list = Buffer.concat(index), end = Buffer.alloc(22), count = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  return file('TikTok_Data.zip', Buffer.concat([...parts, list, end]));
}
const D = '2026-03-04 05:06:07', link = 'https://www.tiktokv.com/share/video/7300000000000000001/';
const trouble = async (f: File[]): Promise<Trouble | 'none'> => readExport(f).then(() => 'none' as const, (e) => e.trouble);

describe('dates', () => {
  it('reads TikTok dates as UTC and refuses anything else', () => {
    expect(parseDate(D)).toBe(Date.UTC(2026, 2, 4, 5, 6, 7));
    expect(parseDate(`${D} UTC`)).toBe(parseDate(D));
    for (const bad of [null, 5, '', 'yesterday']) expect(parseDate(bad)).toBeNaN();
  });
});

describe('text exports', () => {
  const files = {
    'TikTok/Activity/Watch History.txt': `Date: ${D} UTC\r\nLink: ${link}\r\n\r\n\r\nDate: broken\r\nLink: x\r\n\r\nDate: 2026-03-05 01:00:00 UTC\r\nLink: ${link}\r\n`,
    'TikTok/Comment/Comments.txt': `Date: ${D} UTC\nComment: first line\nsecond line\nLink: https://x\n\nDate: ${D} UTC\nComment: Date night: yes\n`,
    'TikTok/Activity/Searches.txt': `Date: ${D} UTC\nSearch Term: soup\n`,
    'TikTok/Direct Messages/Chat History.txt': `Date: ${D} UTC\nComment: PRIVATE-MARKER\n`,
  };
  for (const store of [false, true]) it(`reads a ${store ? 'stored' : 'squeezed'} ZIP and leaves messages alone`, async () => {
    const { activity } = await readExport([zip(files, { store })]);
    expect(activity.watch).toHaveLength(2);
    expect(activity.watch[0]!.id).toBe('7300000000000000001');
    expect(activity.comments.map((c) => c.text)).toEqual(['first line\nsecond line', 'Date night: yes']);
    expect(activity.searches[0]!.term).toBe('soup');
    expect(JSON.stringify(activity)).not.toContain('PRIVATE-MARKER');
  });
  it('isn’t confused by odd file names', async () => {
    for (const name of ['constructor', '__proto__', 'toString.txt']) expect((await readExport([zip({ ...files, [`TikTok/${name}`]: `Date: ${D} UTC\n` })])).activity.watch).toHaveLength(2);
  });
  it('reads loose files', async () => {
    expect((await readExport([file('Watch History.txt', files['TikTok/Activity/Watch History.txt'])])).activity.watch).toHaveLength(2);
  });
});

describe('JSON exports', () => {
  const watch = { VideoList: [{ Date: D, Link: link }] };
  it.each([
    ['newest', { 'Your Activity': { 'Watch History': watch, Searches: { SearchList: [{ Date: D, SearchTerm: 'soup' }] } }, 'Likes and Favorites': { 'Like List': { ItemFavoriteList: [{ date: D, link }] } }, Comment: { Comments: { CommentsList: [{ date: D, comment: 'hi' }] } } }],
    ['older', { Activity: { 'Video Browsing History': watch, 'Search History': { SearchList: [{ Date: D, SearchTerm: 'soup' }] }, 'Like List': { ItemFavoriteList: [{ Date: D, Link: link }] } }, Comment: { Comments: { CommentsList: [{ Date: D, Comment: 'hi' }] } } }],
  ])('reads the %s layout', async (_, data) => {
    const secret = { 'Direct Messages': { 'Chat History': { ChatHistory: { x: [{ Date: D, Content: 'PRIVATE-MARKER' }] } } } };
    const { activity: a } = await readExport([zip({ 'user_data_tiktok.json': JSON.stringify({ ...data, ...secret }) })]);
    expect([a.watch, a.likes, a.comments, a.searches].map((l) => l.length)).toEqual([1, 1, 1, 1]);
    expect(JSON.stringify(a)).not.toContain('PRIVATE-MARKER');
  });
  it('copes with null lists and odd rows', async () => {
    const { activity, skipped } = await readExport([file('user_data.json', JSON.stringify({ 'Your Activity': { 'Watch History': { VideoList: [{ Date: D, Link: link }, null, { Date: 7 }] }, Searches: { SearchList: null } }, Comment: null }))]);
    expect([activity.watch.length, activity.searches.length, skipped]).toEqual([1, 0, 2]);
  });
});

describe('files we can’t use', () => {
  const good = { 'Watch History.txt': `Date: ${D}\nLink: ${link}\n` };
  it.each<[Trouble, () => File]>([
    ['html', () => zip({ 'index.html': '<p>' })],
    ['unknown', () => zip({ 'cat.png': 'x' })],
    ['unknown', () => file('a.json', '{"hello":1}')],
    ['broken', () => file('a.json', '{"Your Acti')],
    ['broken', () => { const z = zip(good); return new File([z.slice(0, 40)], 'cut.zip'); }],
    ['locked', () => zip(good, { flags: 1 })],
    ['no-watch', () => zip({ 'Watch History.txt': '' })],
    ['huge', () => zip({ 'Watch History.txt': ' '.repeat(12e6) })],
  ])('says %s', async (why, make) => expect(await trouble([make()])).toBe(why));
});
