/** What we read from an export. Times are Unix milliseconds. Nothing else in the file is ever opened. */
export interface Activity {
  watch: { t: number; id: string }[];
  likes: number[];
  saves: number[];
  reposts: number[];
  comments: { t: number; text: string }[];
  searches: { t: number; term: string }[];
  shares: { t: number; method: string }[];
}

export type Ranked = [name: string, count: number][];
const DAY = 864e5, SECOND = 1000;

const dayKey = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const nextDay = (key: number) => { const d = new Date(key); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); };
const top = (counts: Map<string, number>, n: number): Ranked =>
  [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n);
const tally = (names: Iterable<string>) => {
  const m = new Map<string, number>();
  for (const k of names) m.set(k, (m.get(k) ?? 0) + 1);
  return m;
};
const best = (n: readonly number[]) => n.indexOf(Math.max(...n));

const COMMON = new Set(('the and you for that this with are was but not have has had just what when who how why its it\'s i\'m im my me your they them she her him his our ' +
  'from can all out get got one like so if of to in is on at be or as an do no we he it up a i too did does been than then there here will would').split(' '));
const words = (text: string) => text.toLowerCase().replace(/https?:\/\/\S+|@\S+/g, ' ').match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) ?? [];
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const emoji = (text: string) => [...graphemes.segment(text)].map((s) => s.segment).filter((s) => /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/u.test(s));
// Texts are cut here, in the worker, so the page never holds more of them than the story shows.
const cut = (text: string, max: number) => { const c = [...text]; return c.length > max ? `${c.slice(0, max).join('').trimEnd()}…` : text; };
const short = (list: Ranked, max: number): Ranked => list.map(([k, v]) => [cut(k, max), v]);
const tidy = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

const METHODS: Record<string, string> = { chat_merge: 'Direct message', chat_head: 'Direct message', copy: 'Copied link', sms: 'Text message', whatsapp: 'WhatsApp', instagram: 'Instagram', instagram_story: 'Instagram story', snapchat: 'Snapchat', email: 'Email' };
export const methodName = (raw: string) => METHODS[raw.toLowerCase()] ?? raw.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

export type Stats = ReturnType<typeof summarise>;

/** Counts everything for one year, in this device's time zone. */
export function summarise(all: Activity, year: number) {
  const from = new Date(year, 0, 1).getTime(), to = new Date(year + 1, 0, 1).getTime();
  const inYear = (t: number) => t >= from && t < to;
  const watch = all.watch.filter((w) => inYear(w.t)).sort((a, b) => a.t - b.t);
  const likes = all.likes.filter(inYear), saves = all.saves.filter(inYear), reposts = all.reposts.filter(inYear);
  const comments = all.comments.filter((c) => inYear(c.t)).sort((a, b) => a.t - b.t);
  const searches = all.searches.filter((s) => inYear(s.t)), shares = all.shares.filter((s) => inYear(s.t));

  const hours = new Array<number>(24).fill(0), months = new Array<number>(12).fill(0), weekdays = new Array<number>(7).fill(0);
  const days = new Map<number, number>();
  let low = 0, high = 0, quick = 0, gaps = 0, latest = 0, latestClock = -1;
  let session = { start: 0, end: 0, count: 0 }, open = { start: 0, end: 0, count: 0 };
  watch.forEach(({ t }, i) => {
    const d = new Date(t), hour = d.getHours();
    hours[hour]!++;
    months[d.getMonth()]!++;
    weekdays[d.getDay()]!++;
    const key = dayKey(t);
    days.set(key, (days.get(key) ?? 0) + 1);
    const clock = hour * 60 + d.getMinutes();
    if (hour < 5 && clock > latestClock) { latestClock = clock; latest = t; }

    const gap = i ? t - watch[i - 1]!.t : Infinity;
    if (gap <= 105 * SECOND) low += gap;
    if (gap <= 300 * SECOND) {
      high += gap;
      if (gap > 0) { gaps++; if (gap <= 3 * SECOND) quick++; }
      open = { start: open.start, end: t, count: open.count + 1 };
    } else open = { start: t, end: t, count: 1 };
    if (open.end - open.start > session.end - session.start) session = open;
  });

  let streak = { days: 0, from: 0, to: 0 }, run = { days: 0, from: 0, to: 0 };
  for (const key of [...days.keys()].sort((a, b) => a - b)) {
    run = run.days && nextDay(run.to) === key ? { days: run.days + 1, from: run.from, to: key } : { days: 1, from: key, to: key };
    if (run.days > streak.days) streak = run;
  }

  // likes can go back further than watch history, so rates only use the days both cover
  const seen = (t: number) => watch.length > 0 && t >= dayKey(watch[0]!.t) && t <= watch.at(-1)!.t + DAY;
  const said = comments.map((c) => c.text).filter((t) => t && t !== 'N/A');
  const longest = said.reduce((a, b) => (b.length > a.length ? b : a), '');
  const allWords = said.flatMap(words);
  const total = watch.length, covered = total ? Math.round((dayKey(watch.at(-1)!.t) - dayKey(watch[0]!.t)) / DAY) + 1 : 0;
  const big = [...days].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0]);
  const season = (q: number) => {
    const inSeason = (t: number) => Math.floor(new Date(t).getMonth() / 3) === q;
    const seen = new Array<number>(24).fill(0);
    for (const w of watch) if (inSeason(w.t)) seen[new Date(w.t).getHours()]!++;
    return {
      videos: seen.reduce((a, b) => a + b, 0), hour: best(seen), likes: likes.filter(inSeason).length,
    };
  };

  const repeats = top(tally(watch.map((w) => w.id)), 5);
  return {
    year, total, covered, first: watch[0], last: watch.at(-1)?.t ?? 0, perDay: Math.round(total / Math.max(1, covered)),
    hoursLow: low / 36e5, hoursHigh: high / 36e5,
    hours, peak: best(hours), months, weekdays,
    night: hours.slice(0, 5).reduce((a, b) => a + b, 0) / Math.max(1, total),
    bigDay: { t: big[0], count: big[1] }, session, latest, streak,
    quick: quick / Math.max(1, gaps),
    again: repeats[0], repeats,
    likes: likes.length, likesSeen: likes.filter(seen).length, commentsSeen: comments.filter((c) => seen(c.t)).length, sharesSeen: shares.filter((c) => seen(c.t)).length, saves: saves.length, reposts: reposts.length,
    comments: comments.length, words: allWords.length,
    topWords: short(top(tally(allWords.filter((w) => w.length > 2 && !COMMON.has(w))), 5), 20),
    emoji: top(tally(said.flatMap(emoji)), 5),
    phrase: short(top(tally(said.map(tidy)), 1).filter((p) => p[1] > 2), 180)[0],
    longest: longest.length > 60 ? { text: cut(longest, 180), length: longest.length } : undefined,
    searches: searches.length, topSearches: short(top(tally(searches.map((s) => tidy(s.term))), 5), 44),
    shares: shares.length, methods: top(tally(shares.map((s) => methodName(s.method))), 5),
    seasons: [0, 1, 2, 3].map(season),
  };
}

export const CHARMS = ['heart', 'moon', 'flame', 'bubble', 'loupe', 'plane', 'bookmark', 'bolt', 'clock', 'chain'] as const;
export type Charm = (typeof CHARMS)[number];

/** Your scroll type. The first rule that fits wins, and the app shows the rule. */
export function scrollType(s: Stats): { name: string; charm: Charm; why: string; rule: string } {
  const per = (n: number) => n / Math.max(1, s.total), pc = (n: number) => `${Math.round(n * 100)}%`;
  if (s.night > 0.25) return { name: 'The Night Shift', charm: 'moon', why: `**${pc(s.night)}** of your videos started between midnight and 5 a.m.`, rule: 'more than 25% of videos between midnight and 5 a.m.' };
  if (s.quick > 0.45) return { name: 'The Speed Swiper', charm: 'bolt', why: `**${pc(s.quick)}** of videos were gone within 3 seconds.`, rule: 'more than 45% of gaps are 3 seconds or less' };
  if (per(s.commentsSeen) > 0.01) return { name: 'The Commenter', charm: 'bubble', why: `You left **${s.comments}** comments. You had things to say.`, rule: 'more than 1 comment per 100 videos' };
  if (per(s.sharesSeen) > 0.02) return { name: 'The Messenger', charm: 'plane', why: `You sent **${s.shares}** videos to someone.`, rule: 'more than 2 shares per 100 videos' };
  if (per(s.likesSeen) > 0.12) return { name: 'The Soft Heart', charm: 'heart', why: `You liked **${pc(per(s.likesSeen))}** of what you saw.`, rule: 'more than 12 likes per 100 videos' };
  if (s.streak.days > 100) return { name: 'The Regular', charm: 'flame', why: `You showed up **${s.streak.days}** days in a row.`, rule: 'a streak longer than 100 days' };
  return { name: 'The Explorer', charm: 'loupe', why: 'A bit of everything, and no single habit won.', rule: 'none of the other rules fit' };
}
