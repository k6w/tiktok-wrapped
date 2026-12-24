import type { Activity } from './stats';

/** A made-up year, always the same one. */
export function sampleYear(year: number): Activity {
  let seed = 20261223;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = <T>(list: readonly (readonly [T, number])[]): T => {
    let r = rnd() * list.reduce((a, [, w]) => a + w, 0);
    for (const [v, w] of list) if ((r -= w) <= 0) return v;
    return list[0]![0];
  };
  const HOURS = [7, 9, 6.4, 3, 1, 0.3, 0.5, 1.6, 2.4, 1.6, 1.3, 1.6, 2.8, 2.5, 1.7, 2, 2.8, 3.4, 3.7, 4, 4.8, 5.4, 5.2, 6].map((w, h) => [h, w] as const);
  const MONTHS = [1.15, 0.95, 1.3, 0.85, 0.8, 0.9, 1.25, 1.35, 0.8, 0.95, 1.05, 1.1];
  const COMMENTS = [
    ['not me crying at 2am 😭', 14], ['this is so real 😭😭', 9], ['wait what 💀', 11], ['the ending??', 7], ['need this recipe asap', 6], ['why is this so relatable 😭', 8],
    ['my cat does this every single night', 3], ['part 2 please 🙏', 9], ['the way i screamed 💀💀', 7], ['obsessed ❤️', 6], ['ok but the song though', 5], ['adding this to my list ✨', 5],
    ['literally me every night', 6], ['crying this is so cute 🥹', 5], ['sending this to everyone i know', 4], ['who else is here at 3am 😭', 8], ['the cat knew exactly what it was doing 💀', 4],
    ['i have watched this forty times and i will watch it forty more, nobody talk to me, this is my roman empire now 😭', 1],
  ] as const;
  const SEARCHES = [
    ['easy pasta recipes', 31], ['cat videos', 27], ['how to fall asleep fast', 24], ['capybara', 19], ['winter outfit ideas', 14], ['song that goes da da dum', 9], ['small bedroom ideas', 8],
    ['one pan dinners', 8], ['new york thrift stores', 7], ['how to fold a fitted sheet', 5], ['study music', 11], ['beach day outfit', 10], ['halloween makeup', 9], ['christmas gift ideas', 12],
  ] as const;
  const a: Activity = { watch: [], likes: [], saves: [], reposts: [], comments: [], searches: [], shares: [] };
  const id = () => `7${String(Math.floor(rnd() * 1e9)).padStart(9, '0')}${String(Math.floor(rnd() * 1e9)).padStart(9, '0')}`;
  const loved = id();

  const sit = (start: number, count: number) => {
    let t = start;
    for (let i = 0; i < count; i++) {
      a.watch.push({ t, id: rnd() < 0.0006 ? loved : id() });
      if (rnd() < 0.076) a.likes.push(t);
      if (rnd() < 0.021) a.saves.push(t);
      if (rnd() < 0.0014) a.reposts.push(t);
      if (rnd() < 0.0054) a.comments.push({ t, text: pick(COMMENTS) });
      if (rnd() < 0.0095) a.shares.push({ t, method: pick([['chat_merge', 60], ['copy', 17], ['whatsapp', 13], ['instagram_story', 7], ['sms', 4]]) });
      t += Math.round(1000 * (rnd() < 0.31 ? 1 + rnd() * 2 : 4 + 34 * rnd() ** 1.7 + (rnd() < 0.05 ? 240 * rnd() : 0)));
    }
  };
  for (let day = new Date(year, 0, 1); day < new Date(year, 11, 21); day.setDate(day.getDate() + 1)) {
    const m = day.getMonth(), d = day.getDate(), at = (h: number, min = rnd() * 60) => new Date(year, m, d, h, min, rnd() * 60).getTime();
    if (m === 0 && d === 1) sit(at(0, 4), 41);
    if ((m === 1 && d % 9 === 4) || (m === 5 && d === 22) || (m === 10 && d === 12)) continue; // days off
    const party = m === 7 && d === 9, busy = MONTHS[m]! * (day.getDay() % 6 === 0 ? 1.3 : 0.92) * (party ? 3.4 : 1);
    for (let n = 0; n < Math.max(1, Math.round(5.6 * busy + rnd() * 2)); n++) sit(at(pick(HOURS)), 6 + Math.floor(rnd() * 42));
    if (m === 2 && d === 14) sit(at(23, 41), 940);
    for (let n = 0; n < 6; n++) if (rnd() < 0.55) a.searches.push({ t: at(pick(HOURS)), term: pick(SEARCHES) });
  }
  return a;
}
