import workerUrl from './parser.worker.ts?worker&url';
import type { Answer } from './parser.worker';
import type { Stats } from './stats';
import type { Trouble } from './export';

let worker: Worker | undefined;

/** Starts the reader early: once the page is locked, no new worker can start. */
export function startReader(): Promise<void> {
  // The only script address this policy can ever return is the one fixed at build time.
  const policy = (globalThis as { trustedTypes?: { createPolicy(n: string, r: { createScriptURL(): string }): { createScriptURL(s: string): string } } }).trustedTypes
    ?.createPolicy('parser-worker', { createScriptURL: () => workerUrl });
  return new Promise((ok, no) => {
    worker = new Worker(policy ? policy.createScriptURL('') : workerUrl, { type: 'module' });
    worker.onmessage = () => ok();
    worker.onerror = () => no(new Error('The file reader did not start'));
  });
}

/** Tells the browser to refuse every background request from this page, except TikTok's own player in a frame. This can't be undone without reloading. */
export async function lockPage(): Promise<void> {
  if (import.meta.env.DEV) return; // the dev server needs its connection
  const lock = document.createElement('meta');
  lock.httpEquiv = 'Content-Security-Policy';
  lock.content = "default-src 'none'; connect-src blob:; img-src blob: data:; media-src blob:; frame-src https://www.tiktok.com; form-action 'none'; base-uri 'none'";
  document.head.append(lock);
  // A failed request proves nothing when you're offline, so wait for the browser to say that it blocked one.
  const holds = await new Promise<boolean>((done) => {
    const timer = setTimeout(() => done(false), 2000);
    document.addEventListener('securitypolicyviolation', (e) => { if (e.effectiveDirective === 'connect-src') { clearTimeout(timer); done(true); } });
    fetch('/lock-check', { cache: 'no-store' }).then(() => done(false), () => {});
  });
  if (!holds) throw new Error('The page could not be locked');
}

export function read(files: File[]): Promise<{ years: Stats[]; skipped: number } | { trouble: Trouble | 'slow' }> {
  return new Promise((done) => {
    const w = worker!, timer = setTimeout(() => { w.terminate(); done({ trouble: 'slow' }); }, 60_000);
    w.onerror = () => { clearTimeout(timer); done({ trouble: 'broken' }); };
    w.onmessage = ({ data }: MessageEvent<Answer>) => {
      if ('ready' in data) return;
      clearTimeout(timer);
      if ('years' in data) w.terminate(); // frees the memory that held the file
      done(data);
    };
    w.postMessage(files);
  });
}

/** Files from a drop, looking inside a dropped folder (Safari unpacks ZIPs by itself). */
export async function dropped(items: DataTransferItemList, want: (name: string) => boolean): Promise<File[]> {
  const out: File[] = [];
  const walk = async (e: FileSystemEntry | null, depth: number): Promise<void> => {
    if (!e || out.length > 50 || depth > 5) return;
    if (e.isFile) { if (want(e.name)) out.push(await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no))); return; }
    const reader = (e as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no));
      if (!some.length) return;
      for (const s of some) await walk(s, depth + 1);
    }
  };
  await Promise.all([...items].map((i) => i.webkitGetAsEntry()).map((e) => walk(e, 0)));
  return out;
}
