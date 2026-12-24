import type { Stage, THEMES } from './stage';

const W = 1080, H = 1920;
const WIDTHS: Record<string, CanvasFontStretch> = { '112.5%': 'semi-expanded', '125%': 'expanded', '150%': 'ultra-expanded' };

/** Redraws what is on screen onto a picture: text, boxes, covers and charts, at the same places. */
async function copy(g: CanvasRenderingContext2D, root: HTMLElement, frame: DOMRect, k: number, pair: [string, string]) {
  const X = (x: number) => (x - frame.left - frame.width / 2) * k + W / 2, Y = (y: number) => (y - frame.top) * k;
  const visit = async (el: Element, alpha: number) => {
    const css = getComputedStyle(el), r = el.getBoundingClientRect();
    if (css.display === 'none' || css.visibility === 'hidden' || el.hasAttribute('data-skip') || !r.width) return;
    const a = alpha * Number(css.opacity);
    g.globalAlpha = a;
    if (el instanceof HTMLCanvasElement) {
      g.save();
      g.beginPath();
      g.roundRect(X(r.left), Y(r.top), r.width * k, r.height * k, parseFloat(css.borderRadius) * k);
      g.clip();
      g.drawImage(el, X(r.left), Y(r.top), r.width * k, r.height * k);
      g.restore();
      return;
    }
    if (el instanceof SVGSVGElement) {
      const svg = el.cloneNode(true) as SVGSVGElement;
      svg.setAttribute('width', String(r.width * k));
      svg.setAttribute('height', String(r.height * k));
      svg.setAttribute('color', css.color);
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })), img = new Image();
      img.src = url;
      await img.decode();
      g.drawImage(img, X(r.left), Y(r.top), r.width * k, r.height * k);
      URL.revokeObjectURL(url);
      return;
    }
    const blend = css.backgroundImage.startsWith('linear-gradient'); // only the round picture by a comment
    if (blend || css.backgroundColor !== 'rgba(0, 0, 0, 0)') {
      g.fillStyle = css.backgroundColor;
      if (blend) {
        const fill = g.createLinearGradient(X(r.left), Y(r.top), X(r.right), Y(r.bottom));
        pair.forEach((c, i) => fill.addColorStop(i, c));
        g.fillStyle = fill;
      }
      g.beginPath();
      g.roundRect(X(r.left), Y(r.top), r.width * k, r.height * k, (css.borderRadius === '50%' ? r.height / 2 : Math.min(r.height / 2, parseFloat(css.borderRadius) || 0)) * k);
      g.fill();
    }
    for (const node of el.childNodes) {
      if (node instanceof Element) { await visit(node, a); continue; }
      if (!(node instanceof Text) || !node.data.trim()) continue;
      g.globalAlpha = a;
      g.fillStyle = css.color;
      g.textBaseline = 'alphabetic';
      g.font = `${css.fontWeight} ${parseFloat(css.fontSize) * k}px "TikTok Sans", sans-serif`;
      g.fontStretch = WIDTHS[css.fontStretch] ?? 'normal';
      g.letterSpacing = `${(parseFloat(css.letterSpacing) || 0) * k}px`;
      // one piece per line on screen
      const range = document.createRange(), lines: { text: string; box: DOMRect; left: number }[] = [];
      const add = (text: string, from: number, whole: boolean) => {
        range.setStart(node, from);
        range.setEnd(node, from + (text.trimEnd().length || text.length));
        // a word too long for one line is broken on screen, so go through it letter by letter
        if (whole && new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) {
          for (const { segment, index } of new Intl.Segmenter().segment(text)) add(segment, from + index, false);
          return;
        }
        const box = range.getBoundingClientRect(), line = lines.at(-1);
        // the first word isn't always the leftmost: Arabic and Hebrew run the other way
        if (line && (!text.trim() || Math.abs(line.box.top - box.top) < 2)) { line.text += text; if (text.trim()) line.left = Math.min(line.left, box.left); }
        else lines.push({ text, box, left: box.left });
      };
      for (const m of node.data.matchAll(/\S+\s*/g)) add(m[0], m.index, true);
      for (const { text, box, left } of lines) {
        const t = g.measureText('x'), up = t.fontBoundingBoxAscent, down = t.fontBoundingBoxDescent;
        const x = X(left), y = Y(box.top + box.height / 2) + (up - down) / 2, off = parseFloat(css.fontSize) * k * 0.028;
        if (css.textShadow !== 'none') pair.forEach((c, i) => { g.fillStyle = c; g.fillText(text.trimEnd(), x + (i ? off : -off), y + (i ? off : -off) * 0.6); });
        g.fillStyle = css.color;
        g.fillText(text.trimEnd(), x, y);
      }
    }
  };
  await visit(root, 1);
  g.globalAlpha = 1;
}

/** Makes a picture of one story on this device, then shares or downloads it. Returns what to tell the user. */
export async function shareStory(stage: Stage | undefined, index: number, section: HTMLElement, name: string, [ground, a, b]: (typeof THEMES)[keyof typeof THEMES]): Promise<string> {
  const frame = section.getBoundingClientRect(), k = Math.min(W / frame.width, H / frame.height);
  const card = stage?.picture(index, W, H) ?? Object.assign(document.createElement('canvas'), { width: W, height: H }), g = card.getContext('2d')!;
  if (!stage) { g.fillStyle = ground; g.fillRect(0, 0, W, H); }
  await copy(g, section, frame, k, [a, b]);
  // keeps the last line readable over bright light
  const shade = g.createLinearGradient(0, H - 260, 0, H);
  shade.addColorStop(0, 'rgb(0 0 0 / 0)');
  shade.addColorStop(0.6, 'rgb(0 0 0 / 0.75)');
  shade.addColorStop(1, 'rgb(0 0 0 / 0.9)');
  g.fillStyle = shade;
  g.fillRect(0, H - 260, W, 260);
  g.fillStyle = '#fff';
  g.fontStretch = 'normal';
  g.letterSpacing = '0px';
  g.font = '800 34px "TikTok Sans", sans-serif';
  g.fillText('Tiktok-Wrapped', 72, H - 72);
  g.font = '500 28px "TikTok Sans", sans-serif';
  g.textAlign = 'right';
  g.fillText('fan project, not affiliated with TikTok', W - 72, H - 72);

  const blob = await new Promise<Blob>((ok, no) => card.toBlob((b) => (b ? ok(b) : no(new Error('No picture'))), 'image/png'));
  const file = new File([blob], `wrapped-${name}.png`, { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'Shared'; }
    catch (e) { if ((e as Error).name === 'AbortError') return 'Not shared'; }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  return 'Saved to downloads';
}
