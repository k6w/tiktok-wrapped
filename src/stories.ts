import type { Look, Placed, ThemeName } from './stage';
import type { Charm, Ranked, Stats } from './stats';
import { scrollType } from './stats';
import type { Field } from './shaders';

export interface Story {
  id: string;
  look: Look;
  /** middle: words in the centre. object: a charm between title and text. picture: cover on top. sheet: list or grid. */
  /** Which track plays, and how much of the band. */
  song: number;
  level: number;
  layout: 'middle' | 'object' | 'picture' | 'sheet';
  small?: string;
  /** A figure that counts up. */
  number?: number;
  big?: string;
  title?: string;
  text?: string;
  list?: Ranked;
  /** Private things stay covered until you tap. */
  cover?: boolean;
  /** The ID of a video from the export. */
  video?: string;
  /** What to show instead, in order, when TikTok won't play that video. */
  spares?: { video: string; small: string; title: string }[];
  chart?: { values: readonly number[]; labels: string[]; hot: number; round?: boolean };
  grid?: [label: string, value: string][];
  comment?: { text: string; likes?: string };
  emoji?: string[];
  quiz?: { options: string[]; right: number };
  how: string;
}

const n = new Intl.NumberFormat('en');
const pct = (x: number) => `${Math.round(x * 100)}%`;
export const hourName = (h: number) => `${h % 12 || 12} ${h < 12 ? 'a.m.' : 'p.m.'}`;
const clock = (t: number) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(t).replace('AM', 'a.m.').replace('PM', 'p.m.');
const date = (t: number, weekday = false) => new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', ...(weekday && { weekday: 'long' }) }).format(t);
const length = (ms: number) => { const m = Math.round(ms / 6e4); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const times = (c: number) => (c === 1 ? 'once' : c === 2 ? 'twice' : `${n.format(c)} times`);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SEASONS = ['January to March', 'April to June', 'July to September', 'October to December'];
const PARTS = ['Morning', 'Afternoon', 'Evening', 'After midnight'];
const partOf = (h: number) => (h < 5 ? 3 : h < 12 ? 0 : h < 18 ? 1 : 2);

const cut = (text: string, max: number) => { const c = [...text]; return c.length > max ? `${c.slice(0, max).join('').trimEnd()}…` : text; };
const short = (list: Ranked, max: number): Ranked => list.map(([k, v]) => [cut(k, max), v]);

let seed = 0;
const look = (theme: ThemeName, field: Field, top: number, bottom: number, charms: Placed[] = []): Look => ({ theme, field, top, bottom, seed: (seed = (seed * 1.7 + 0.37) % 5), charms });
const one = (charm: Charm, y = 0, size = 0.95): Placed[] => [{ charm, x: 0, y, size }];

type Draft = Omit<Story, 'song' | 'level'>;
/** First story of each chapter, and its track. */
const TRACKS: Record<string, number> = { hello: 0, guess: 1, day: 2, again: 3, spoke: 4, searched: 1, shares: 0, season0: 2, tease: 1, type: 3 };
/** The band drops out before a reveal and comes back in full on it. */
const LEVELS: Record<string, number> = { hello: 1, guess: 1, tease: 0, type: 3, summary: 3, end: 2 };

/** Builds the story from the numbers. Parts without data are left out. */
export function makeStories(s: Stats, sample: boolean): Story[] {
  seed = 0;
  const type = scrollType(s), out: (Draft | false | undefined)[] = [];
  const month = s.months.indexOf(Math.max(...s.months)), day = s.weekdays.indexOf(Math.max(...s.weekdays));
  const rankMonths = MONTHS.map((m, i) => [m, s.months[i]!] as [string, number]).sort((a, b) => b[1] - a[1]).filter((m) => m[1] > 0).slice(0, 5);
  const late = !!s.first && s.first.t > new Date(s.year, 0, 4).getTime(), range = [s.hoursLow, s.hoursHigh].map((h) => n.format(Math.round(h)));

  out.push(
    { id: 'hello', layout: 'middle', look: look('classic', 'plumes', 0.15, 0.95), title: `Your ${s.year}, one swipe at a time`, text: 'You did the scrolling. We did the counting.',
      how: `${sample ? 'These are made-up numbers. Go back to the start to open your own file.' : 'Every number comes from the file you opened, and is counted on this device.'} This is an open-source fan project, not made or endorsed by TikTok or Spotify.` },
    { id: 'first', layout: 'picture', look: look('classic', 'arcs', 0.95, 0.35), video: s.first?.id ?? '0', small: late ? 'Your file starts here' : `Your first video of ${s.year}`, title: `${date(s.first?.t ?? 0)}, ${clock(s.first?.t ?? 0)}`, text: s.first && new Date(s.first.t).getHours() < 3 && new Date(s.first.t).getDate() === 1 ? 'The year was minutes old. You were already here.' : 'And it began.',
      how: 'The earliest line in your watch history this year. TikTok’s export has no pictures or titles, so the cover is art we generate from the video’s ID.' },
    { id: 'total', layout: 'middle', look: look('classic', 'folds', 0.8, 0.8), small: 'Then you kept going', number: s.total, title: 'videos crossed your screen', text: `About **${n.format(s.perDay)}** a day.`,
      how: `We count every line in your watch history once, then divide by the ${s.covered} days it covers${late ? '. TikTok often leaves out older history, so this isn’t your whole year' : ''}. Seeing a video twice counts as two.` },
    s.hoursHigh >= 1 && { id: 'time', layout: 'object', look: look('mint', 'glow', 0.9, 0.8, one('clock')), small: 'That took you somewhere around', title: range[0] === range[1] ? `${range[0]} hours` : `${range[0]} to ${range[1]} hours`, text: 'It’s a guess. TikTok doesn’t say how long you stayed.',
      how: 'Estimated from the time between videos. Low counts gaps up to 105 seconds, high counts gaps up to 5 minutes. TikTok doesn’t export watch time.' },
    s.quick > 0.02 && { id: 'quick', layout: 'middle', look: look('mint', 'liquid', 0.85, 0.5), small: 'Not everything made the cut', big: pct(s.quick), title: 'were gone in 3 seconds', text: 'Your thumb knows what it wants.',
      how: 'Of all the gaps between videos in one sitting, how many were 3 seconds or less. A short gap usually means a swipe, but it isn’t proof.' },

    { id: 'guess', layout: 'middle', look: look('sun', 'folds', 0.75, 0.55), title: 'When do you scroll the most?', quiz: { options: PARTS, right: partOf(s.peak) }, how: 'Morning is 5 a.m. to noon, afternoon is noon to 6 p.m., evening is 6 p.m. to midnight.' },
    { id: 'hour', layout: 'sheet', look: look('sun', 'swirl', 0.6, 0.2), small: 'Your busiest hour', big: hourName(s.peak), chart: { values: s.hours, labels: ['12 a.m.', '6 a.m.', '12 p.m.', '6 p.m.'], hot: s.peak, round: true }, text: `**${n.format(s.hours[s.peak]!)}** videos started then, 1 in every ${Math.round(s.total / Math.max(1, s.hours[s.peak]!))}.`,
      how: 'Start times grouped by hour, in this device’s time zone. If you travelled, some hours will be shifted.' },
    s.latest > 0 && { id: 'late', layout: 'object', look: look('sun', 'glow', 0.7, 0.9, one('moon')), small: 'Your latest night', title: clock(s.latest), text: `On **${date(s.latest)}** you were still up. We won’t tell anyone.`,
      how: 'The latest start time between midnight and 5 a.m. on any night this year.' },

    { id: 'day', layout: 'middle', look: look('dusk', 'arcs', 0.8, 0.8), small: `${date(s.bigDay.t, true)} was a big one`, number: s.bigDay.count, title: 'videos in one day', text: `That’s **${(s.bigDay.count / Math.max(1, s.perDay)).toFixed(1)}×** your usual.`, how: 'The calendar day with the most lines in your watch history.' },
    s.session.end - s.session.start > 5 * 6e4 && { id: 'sitting', layout: 'middle', look: look('dusk', 'folds', 0.9, 0.35), small: 'Your longest sitting', title: length(s.session.end - s.session.start), grid: [['Started', clock(s.session.start)], ['Stopped', clock(s.session.end)], ['Day', date(s.session.start)], ['Videos', n.format(s.session.count)]],
      how: 'Videos count as one sitting while each starts within 5 minutes of the last. The final video’s own length isn’t known, so it isn’t included.' },
    s.streak.days > 2 && { id: 'streak', layout: 'object', look: look('dusk', 'glow', 0.9, 0.7, one('flame')), small: 'You never missed a day for', title: `${s.streak.days} days`, text: `From **${date(s.streak.from)}** to **${date(s.streak.to)}**.`, how: 'The longest run of calendar days with at least one video. Gaps in the export would break it.' },
    { id: 'months', layout: 'sheet', look: look('dusk', 'liquid', 0.9, 0.25), small: 'Your top months', list: rankMonths, text: `**${MONTHS[month]}** won. ${DAYS[day]} was your day of the week.`, how: 'Videos started per month, and per day of the week, in this device’s time zone.' },

    s.again && s.again[1] > 2 && { id: 'again', layout: 'picture', look: look('rose', 'swirl', 0.95, 0.3), video: s.again[0], spares: s.repeats.slice(1).filter(([id, c]) => c > 2 && /^\d{15,20}$/.test(id)).map(([video, c]) => ({ video, small: 'One you couldn’t leave alone', title: `You saw it ${times(c)}` })), small: 'The one you couldn’t leave alone', title: `You saw it ${times(s.again[1])}`, text: 'Some videos just get you.', how: 'The video ID that appears most often in your watch history. Loops don’t count, only separate starts. If TikTok won’t play that one, this shows the next of your top five that it will play.' },
    s.likes > 0 && { id: 'likes', layout: 'object', look: look('rose', 'glow', 0.9, 0.9, one('heart')), small: 'You gave away', title: `${n.format(s.likes)} hearts`, text: `${s.likesSeen && s.total >= s.likesSeen * 1.5 ? `One for every **${Math.round(s.total / s.likesSeen)}** videos. ` : ''}Double-tap to give one more.`, how: 'Every line in your like list this year. The “one for every” figure only uses days your watch history covers.' },
    s.saves > 0 && { id: 'saves', layout: 'object', look: look('rose', 'glow', 0.6, 0.9, one('bookmark')), small: 'Saved for later', title: `${n.format(s.saves)} videos`, text: 'Later is coming. Any day now.', how: 'Every line in your list of favourite videos this year.' },
  );

  if (s.comments) out.push(
    { id: 'spoke', layout: 'object', look: look('mint', 'arcs', 0.75, 0.75, one('bubble')), title: 'And you had things to say', text: `**${n.format(s.comments)}** comments. **${n.format(s.words)}** words.`, how: 'Your comments from this year, and every word in them. They are counted on this device and never sent anywhere.' },
    s.topWords.length > 2 && { id: 'words', layout: 'sheet', look: look('mint', 'swirl', 0.6, 0.2), small: 'Your favourite words', list: short(s.topWords, 20), how: 'Words of three letters or more, without fillers like “the” and “this”.' },
    s.emoji.length > 0 && { id: 'emoji', layout: 'middle', look: look('mint', 'plumes', 0.5, 0.85), small: 'One emoji did all the work', emoji: s.emoji.map((e) => e[0]), title: `${n.format(s.emoji[0]![1])} times`, text: s.emoji[1] && `**${s.emoji[1][0]}** came second with ${n.format(s.emoji[1][1])}.`, how: 'Every emoji in your comments. Skin tones and family emoji each count as their own.' },
    s.phrase && s.phrase[1] > 2 && { id: 'phrase', layout: 'middle', look: look('mint', 'folds', 0.8, 0.6), small: 'You said this a lot', comment: { text: cut(s.phrase[0], 180) }, title: `${n.format(s.phrase[1])} times`, how: 'Comments that match exactly, ignoring capitals and extra spaces.' },
    s.longest.length > 60 && { id: 'essay', layout: 'middle', look: look('mint', 'liquid', 0.6, 0.6), small: 'And then there was this essay', comment: { text: cut(s.longest, 180) }, text: `**${s.longest.length}** characters. You meant every one.`, how: 'Your longest comment this year.' },
  );
  if (s.searches) out.push(
    { id: 'searched', layout: 'object', look: look('classic', 'glow', 0.9, 0.6, one('loupe')), small: 'You went looking', title: `${n.format(s.searches)} searches`, text: 'Some of them at very odd hours.', how: 'Every line in your search history this year.' },
    { id: 'searches', layout: 'sheet', look: look('classic', 'folds', 0.9, 0.25), small: 'What you kept looking for', list: short(s.topSearches, 44), cover: true, how: 'Searches that match, ignoring capitals and extra spaces. They stay covered until you tap, and they’re never put on the summary card.' },
  );
  out.push(
    s.shares > 0 && { id: 'shares', layout: 'object', look: look('sun', 'rays', 1, 1, one('plane')), small: 'You couldn’t keep it to yourself', title: `${n.format(s.shares)} shares`, text: `**${n.format(s.methods[0]![1])}** went by ${s.methods[0]![0].toLowerCase()}.`, how: 'Every line in your share history. We never read who you sent things to.' },
    s.methods.length > 2 && { id: 'ways', layout: 'sheet', look: look('sun', 'arcs', 0.95, 0.3), small: 'How you passed it on', list: s.methods, how: 'The “Method” field in your share history, with friendlier names.' },
    s.reposts > 0 && { id: 'reposts', layout: 'object', look: look('sun', 'glow', 0.9, 0.8, one('chain')), small: 'You put your name on', title: `${n.format(s.reposts)} reposts`, text: 'Those are the ones you really meant.', how: 'Every line in your repost list this year.' },
    ...s.seasons.map((q, i): Draft | false => q.videos > 0 && {
      id: `season${i}`, layout: 'sheet', look: look((['classic', 'mint', 'sun', 'dusk'] as const)[i]!, 'rays', 1, 1), small: i ? undefined : 'Let’s run it back', title: SEASONS[i],
      grid: [['Videos', n.format(q.videos)], ['Likes', n.format(q.likes)], ['Busiest hour', hourName(q.hour)], ['Share of your year', pct(q.videos / s.total)]], how: 'The same counts, split into four parts of the year.' }),
    { id: 'tease', layout: 'middle', look: look('rose', 'glow', 0.5, 0.9, [
      { charm: 'heart', x: -0.6, y: 0.62, size: 0.56, tilt: 0.3 }, { charm: 'bolt', x: 0.62, y: 0.72, size: 0.52, tilt: -0.2 }, { charm: 'moon', x: 0.66, y: -0.5, size: 0.52, tilt: 0.2 },
      { charm: 'bubble', x: -0.58, y: -0.56, size: 0.54, tilt: -0.2 }, { charm: 'flame', x: 0.06, y: 0.5, size: 0.42 }]), title: 'All that makes you a certain kind of scroller', text: 'Ready to meet them?', how: 'Seven types, picked by fixed rules anyone can read in the code. No AI guesses.' },
    { id: 'type', layout: 'object', look: look('rose', 'glow', 1, 0.9, one(type.charm, 0, 1.1)), small: 'You are', title: type.name, text: type.why, how: `The rule for this type: ${type.rule}. Rules are checked in a fixed order and the first match wins.` },
    { id: 'summary', layout: 'sheet', look: look('classic', 'swirl', 0.72, 0.2), small: `Your ${s.year}`,
      grid: [['Videos', n.format(s.total)], ['Busiest hour', hourName(s.peak)], ['Longest streak', s.streak.days === 1 ? '1 day' : `${s.streak.days} days`], ['Hearts', n.format(s.likes)], ['Comments', n.format(s.comments)], ['Type', type.name.replace('The ', '')]],
      how: 'The picture is made on your device and nothing gets uploaded. This is an open-source fan project, not affiliated with TikTok or Spotify.' },
    { id: 'end', layout: 'middle', look: look('sun', 'liquid', 0.9, 0.9), title: `That was your ${s.year}`, text: 'Same time next year?', how: 'Made by an open-source fan project. Not affiliated with TikTok or Spotify.' },
  );
  let song = 0, since = 0;
  return out.filter((x): x is Draft => !!x).map((x) => {
    if (x.id in TRACKS) { song = TRACKS[x.id]!; since = 0; }
    return { ...x, song, level: LEVELS[x.id] ?? Math.min(3, 1 + since++) };
  });
}
