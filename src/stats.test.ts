import { describe, expect, it } from 'vitest';
import { sampleYear } from './sample';
import { scrollType, summarise, type Activity } from './stats';

const at = (...a: [number, number, number?, number?, number?]) => new Date(2026, ...a).getTime();
const empty: Activity = { watch: [], likes: [], saves: [], reposts: [], comments: [], searches: [], shares: [] };
const watched = (...t: number[]): Activity => ({ ...empty, watch: t.map((x, i) => ({ t: x, id: `v${i}` })) });

describe('summarise', () => {
  it('survives an empty export', () => {
    const s = summarise(empty, 2026);
    expect(s).toMatchObject({ total: 0, perDay: 0, night: 0, quick: 0, streak: { days: 0 }, topWords: [], again: undefined });
    expect(scrollType(s).name).toBe('The Explorer');
  });
  it('keeps to the chosen year, whatever order the lines come in', () => {
    const s = summarise(watched(at(5, 2, 9), at(5, 1, 9), new Date(2025, 11, 31, 23, 59).getTime(), new Date(2027, 0, 1).getTime()), 2026);
    expect(s.total).toBe(2);
    expect(s.first!.t).toBe(at(5, 1, 9));
    expect(s.covered).toBe(2);
  });
  it('estimates time from short gaps only and never divides by a gap of zero', () => {
    const t = at(0, 1, 10), s = summarise(watched(t, t, t + 2000, t + 102_000, t + 302_000, t + 4e6), 2026);
    expect(s.hoursLow * 3600).toBeCloseTo(102);
    expect(s.hoursHigh * 3600).toBeCloseTo(302);
    expect(s.quick).toBeCloseTo(1 / 3);
    expect(s.session).toMatchObject({ start: t, end: t + 302_000, count: 5 });
  });
  it('finds the longest run of days across a month end and a clock change', () => {
    const days = [at(2, 27, 12), at(2, 28, 23, 30), at(2, 29, 0, 5), at(2, 30, 12), at(3, 1, 12), at(3, 2, 12)];
    expect(summarise(watched(...days), 2026).streak.days).toBe(4);
  });
  it('knows the latest night, not the latest date', () => {
    expect(summarise(watched(at(3, 1, 4, 10), at(8, 1, 1, 10), at(9, 1, 5, 30)), 2026).latest).toBe(at(3, 1, 4, 10));
  });
  it('reads comments: words, whole emoji, repeats, and empty media comments', () => {
    const say = (text: string) => ({ t: at(1, 1), text });
    const s = summarise({ ...empty, comments: [say('Cat cat CAT cat 👩‍👩‍👧 😭😭'), say('N/A'), say('wait  what'), say('Wait what'), say('wait what '), say('5 cats')] }, 2026);
    expect(s.comments).toBe(6);
    expect(s.topWords[0]).toEqual(['cat', 4]);
    expect(s.emoji).toEqual([['😭', 2], ['👩‍👩‍👧', 1]]);
    expect(s.phrase).toEqual(['wait what', 3]);
  });
  it('ranks up to five rewatched videos, most watched first', () => {
    const seen = (id: string, count: number) => Array.from({ length: count }, (_, i) => ({ t: at(2, 1, 1, i), id }));
    const s = summarise({ ...empty, watch: [...seen('b', 3), ...seen('a', 5), ...seen('c', 2), ...seen('d', 1), ...seen('e', 1), ...seen('f', 1)] }, 2026);
    expect(s.repeats).toHaveLength(5);
    expect(s.repeats.slice(0, 3)).toEqual([['a', 5], ['b', 3], ['c', 2]]);
    expect(s.again).toEqual(['a', 5]);
  });
  it('passes on no comment or search that the story leaves out', () => {
    const say = (text: string, m: number) => ({ t: at(m, 1), text }), look = (term: string, m: number) => ({ t: at(m, 1), term });
    const s = summarise({ ...empty, comments: [say('FIRST-MARKER', 1), say(`${'long '.repeat(60)}TAIL-MARKER`, 2)],
      searches: [...['a', 'b', 'c', 'd', 'e'].flatMap((x) => [look(x, 2), look(x, 3)]), look('SEARCH-MARKER', 7), look(`f${'g'.repeat(60)}`, 8), look(`f${'g'.repeat(60)}`, 8), look(`f${'g'.repeat(60)}`, 8)] }, 2026);
    const sent = JSON.stringify({ ...s, topWords: [] }).toLowerCase();
    for (const marker of ['first-marker', 'tail-marker', 'search-marker']) expect(sent).not.toContain(marker);
    expect(s.longest).toMatchObject({ length: 311 });
    expect(s.topSearches[0]![0]).toHaveLength(45);
  });
  it('merges searches and share methods that mean the same thing', () => {
    const s = summarise({ ...empty, searches: [{ t: at(1, 1), term: ' Cat  Videos' }, { t: at(1, 2), term: 'cat videos' }], shares: [{ t: at(1, 1), method: 'chat_merge' }, { t: at(1, 1), method: 'some_new_app' }] }, 2026);
    expect(s.topSearches).toEqual([['cat videos', 2]]);
    expect(s.methods.map((m) => m[0])).toEqual(['Direct message', 'Some new app']);
  });
  it('fills every story from the sample year', () => {
    const s = summarise(sampleYear(2026), 2026);
    expect(s.months.reduce((a, b) => a + b)).toBe(s.total);
    expect(s.seasons.reduce((a, b) => a + b.videos, 0)).toBe(s.total);
    expect(s.topSearches).toHaveLength(5);
  });
});
