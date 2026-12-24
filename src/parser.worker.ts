/// <reference lib="webworker" />
import { ExportError, readExport, type Trouble } from './export';
import { summarise, type Stats } from './stats';

export type Answer = { ready: true } | { trouble: Trouble } | { years: Stats[]; skipped: number };

// This file is served with a policy that forbids every request. It answers with counts and the few phrases the story shows.
const say = (a: Answer) => postMessage(a);
onmessage = async ({ data }: MessageEvent<File[]>) => {
  try {
    const { activity, skipped } = await readExport(data);
    const years = [...new Set(activity.watch.map((w) => new Date(w.t).getFullYear()))].map((y) => summarise(activity, y)).sort((a, b) => b.total - a.total);
    say({ years, skipped });
  } catch (e) {
    say({ trouble: e instanceof ExportError ? e.trouble : 'broken' });
  }
};
say({ ready: true });
