<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Icon from './Icon.svelte';
  import { sampleYear } from './sample';
  import { shareStory } from './share';
  import { Sound } from './sound';
  import { Stage, THEMES, type Look, type ThemeName } from './stage';
  import { summarise, type Stats } from './stats';
  import { wanted } from './export';
  import { dropped, lockPage, read, startReader } from './reader';
  import { makeStories } from './stories';

  const HOME: Look = { theme: 'classic', field: 'folds', top: 0, bottom: 1, seed: 1.1, charms: [] };
  const CARDS = ['hour', 'hearts', 'type', 'emoji', 'total'];
  const sample = makeStories(summarise(sampleYear(2026), 2026), true);
  let stories = $state.raw(sample);
  let run = $state(0); // goes up when the story is swapped
  let mode = $state<'start' | 'reading' | 'found' | 'story'>('start');
  let own = $state(false);
  let years = $state.raw<Stats[]>([]);
  let skipped = $state(0);
  let trouble = $state('');
  let locked = $state<'wait' | 'yes' | 'no'>('wait');
  let over = $state(false);
  const n = new Intl.NumberFormat('en');
  const sound = new Sound();

  let canvas: HTMLCanvasElement, frame: HTMLElement, sheet: HTMLDialogElement, guide: HTMLDialogElement, privacy: HTMLDialogElement;
  let stage = $state.raw<Stage>();
  let status = $state<'loading' | 'ready' | 'failed'>('loading');
  let post = $state(0);
  let counted = $state(0);
  let muted = $state(false);
  let busy = $state('');
  let choice = $state(-1);
  let shown = $state(false);
  let real = $state(true); // show the videos themselves, from TikTok
  let film = $state<Record<string, 'on' | 'silent' | `refused${string}`>>({}); // what TikTok's player said, per video
  let filming = $state(false);
  let hearts = $state<{ id: number; x: number; y: number; turn: number }[]>([]);
  $effect(() => sound.mute(muted || filming)); // the music makes room for a video
  const layers: HTMLElement[] = [];
  let calm = false;
  const story = $derived(stories[post]!);
  const theme = $derived(THEMES[mode === 'story' ? story.look.theme : HOME.theme]);

  onMount(() => {
    calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    place(0);
    let watch: ResizeObserver | undefined;
    const fonts = Promise.all([...document.fonts].map((f) => f.load()));
    let drawn: Promise<unknown> = Promise.resolve();
    try {
      const s = new Stage(canvas, stories.map((x) => x.look), calm);
      drawn = Promise.all([s.ready(), fonts]).then(async () => {
        stage = s;
        // draw the next stories once, too faint to see, so the first swipe doesn't wait for the browser
        const early = layers.slice(1, 4);
        early.forEach((el) => el.setAttribute('data-early', ''));
        await new Promise((r) => setTimeout(r, 500));
        early.forEach((el) => el.removeAttribute('data-early'));
        s.show([HOME]);
        s.onFrame = follow;
        s.start();
        status = 'ready';
        watch = new ResizeObserver(() => s.resize());
        watch.observe(canvas);
      }, fail);
    } catch (e) { fail(e); }
    // everything is loaded, so the page can cut its own connection; only then may you pick a file
    const cards = Promise.allSettled([...document.querySelectorAll<HTMLImageElement>('.fan img')].map((i) => i.decode()));
    Promise.all([fonts, cards, drawn, startReader()]).then(lockPage).then(() => (locked = 'yes'), (e) => { console.error(e); locked = 'no'; });
    return () => { watch?.disconnect(); stage?.stop(); };
  });
  function fail(e: unknown) {
    console.error(e);
    status = 'failed';
    counted = stories[post]!.number ?? 0;
  }

  /** The words are part of the feed: they ride up and down with the finger. */
  function place(at: number) {
    layers.forEach((el, i) => {
      if (!el) return;
      const off = i - at, seen = Math.abs(off) < 0.7;
      el.style.visibility = seen ? 'visible' : 'hidden';
      if (!seen) return;
      el.style.transform = calm || !off ? '' : `translate3d(0, ${off * 62}%, 0)`;
      el.style.opacity = String(Math.max(0, 1 - Math.abs(off) * 2));
    });
  }
  function follow(at: number) {
    place(at);
    const goal = mode === 'story' ? story.number : 0;
    if (goal && counted < goal) counted = calm ? goal : Math.min(goal, Math.ceil(counted + (goal - counted) * 0.055 + goal / 900));
  }

  const TROUBLE: Record<string, string> = {
    html: 'That’s the HTML version, which we can’t read. Ask TikTok again and choose JSON or TXT.',
    unknown: 'That doesn’t look like a TikTok export. Pick the ZIP file TikTok gave you.',
    broken: 'That file is damaged or didn’t finish downloading. Try downloading it again.',
    locked: 'That ZIP has a password. Pick the original file from TikTok.',
    huge: 'That file is too big for us to open safely.',
    'no-watch': 'There’s no watch history in that file. Ask TikTok again and choose “All data”.',
    slow: 'That took too long, so we stopped. Reload the page to try again.',
  };
  async function open(files: File[]) {
    if (locked !== 'yes' || mode === 'reading' || !files.length) return;
    mode = 'reading';
    trouble = '';
    const got = await read(files);
    if ('trouble' in got) { trouble = TROUBLE[got.trouble]!; if (got.trouble === 'slow') locked = 'no'; mode = 'start'; return; }
    ({ years, skipped } = got);
    mode = 'found';
  }
  function play(year?: Stats) {
    sound.unlock();
    own = !!year;
    stories = year ? makeStories(year, false) : sample;
    run++;
    film = {};
    post = 0;
    stage?.show(stories.map((x) => x.look));
    sound.play(stories[0]!.song, stories[0]!.level);
    mode = 'story';
    if (!stage) tick().then(() => place(post)); // no frames are running to place the new story
  }
  /** Reloading is what really clears your numbers from memory. */
  const startOver = () => { if (own || years.length) location.reload(); else { play(); stage?.show([HOME]); sound.play(0, 0); mode = 'start'; } };
  const span = (y: Stats) => { const f = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }); return `${f.format(y.first!.t)} to ${f.format(y.last)}`; };

  function go(to: number) {
    to = Math.min(stories.length - 1, Math.max(0, to));
    if (stage) stage.target = to;
    if (to === post) return;
    post = to;
    filming = false;
    counted = status === 'failed' ? (stories[to]!.number ?? 0) : 0;
    choice = -1;
    shown = false;
    sound.swipe();
    sound.play(stories[to]!.song, stories[to]!.level);
    if (!stage) place(to);
  }
  function answer(i: number) {
    if (choice >= 0) return;
    choice = i;
    if (i === story.quiz!.right) sound.right(); else sound.wrong();
    const from = post;
    setTimeout(() => { if (post === from) go(post + 1); }, 1300);
  }
  function like(x: number, y: number) {
    sound.like();
    stage?.twist(9);
    const id = performance.now(), box = frame.getBoundingClientRect();
    hearts.push({ id, x: x - box.left, y: y - box.top, turn: Math.random() * 50 - 25 });
    setTimeout(() => (hearts = hearts.filter((h) => h.id !== id)), 900);
  }

  // One finger: up and down moves the feed, sideways spins the charm, two quick taps like.
  let start: { x: number; y: number; t: number; at: number; last: number; axis: '' | 'x' | 'y' } | undefined;
  let tap = { x: 0, y: 0, t: -1e9 };
  const point = (e: PointerEvent, down: boolean) => {
    const r = frame.getBoundingClientRect();
    stage?.press(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2, down);
  };
  function down(e: PointerEvent) {
    if (mode !== 'story' || !e.isPrimary || e.button) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    sound.unlock();
    point(e, true);
    start = { x: e.clientX, y: e.clientY, t: e.timeStamp, at: stage?.at ?? post, last: e.clientX, axis: '' };
  }
  function move(e: PointerEvent) {
    if (!e.isPrimary || !start) return;
    point(e, true);
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!start.axis && Math.hypot(dx, dy) > 8) start.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (start.axis === 'y' && stage) { stage.held = true; stage.at = start.at - dy / frame.clientHeight; }
    if (start.axis === 'x') stage?.twist((e.clientX - start.last) * 0.06);
    start.last = e.clientX;
  }
  function up(e: PointerEvent) {
    if (!e.isPrimary || !start) return;
    const s = start, dy = e.clientY - s.y, speed = dy / Math.max(1, e.timeStamp - s.t);
    start = undefined;
    point(e, false);
    if (stage) stage.held = false;
    if (s.axis === 'y') go(Math.abs(dy) > frame.clientHeight * 0.16 || Math.abs(speed) > 0.35 ? post - Math.sign(dy) : post);
    if (s.axis || e.type === 'pointercancel') return;
    if (e.timeStamp - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 60) like(e.clientX, e.clientY);
    tap = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  }

  let wheelRest = 0;
  function wheel(e: WheelEvent) {
    if (mode !== 'story' || sheet.open || Math.abs(e.deltaY) < 8) return;
    const free = e.timeStamp > wheelRest;
    if (free) go(post + Math.sign(e.deltaY));
    // one flick on a trackpad sends events for a while: wait until they stop
    wheelRest = free ? e.timeStamp + 500 : Math.max(wheelRest, e.timeStamp + 180);
  }
  function key(e: KeyboardEvent) {
    if (mode !== 'story' || sheet.open || e.ctrlKey || e.metaKey || e.altKey) return;
    const by = { ArrowDown: 1, PageDown: 1, ArrowRight: 1, ArrowUp: -1, PageUp: -1, ArrowLeft: -1 }[e.key];
    if (by) { e.preventDefault(); sound.unlock(); go(post + by); }
  }

  async function share() {
    sound.unlock();
    if (busy) return;
    busy = 'Making it…';
    try { busy = await shareStory(stage, post, layers[post]!, story.id, theme); }
    catch (e) { console.error(e); busy = 'That didn’t work'; }
    setTimeout(() => (busy = ''), 2600);
  }

  /** Attaches generated art to a cover once the stage can paint. */
  const art = (id: string, theme: ThemeName) => (el: HTMLCanvasElement) => {
    stage?.paint(el, Number(id.slice(-6)) / 1e6 * 10 + 0.3, theme);
  };
  const TIKTOK = 'https://www.tiktok.com';
  const playable = (id: string) => own && real && /^\d{15,20}$/.test(id) && !refused(id);
  const refused = (id: string) => film[id]?.startsWith('refused');
  /** The story as it is, or with its next video when TikTok won't play the first. */
  const withSpare = (s: (typeof stories)[number]) => {
    const spare = own && real && s.video && refused(s.video) ? s.spares?.find((x) => !refused(x.video)) : undefined;
    return spare ? { ...s, ...spare } : s;
  };
  /** Listens to TikTok's player. The frame stays invisible until the player answers. */
  const player = (id: string) => (el: HTMLIFrameElement) => {
    const hear = (e: MessageEvent) => {
      if (e.source !== el.contentWindow || e.origin !== TIKTOK) return;
      clearTimeout(timer);
      const { type, value } = (e.data ?? {}) as { type?: string; value?: unknown };
      if (type === 'onPlayerReady') ready = true;
      // once it has played, the player shows its own errors
      if (type === 'onPlayerError' && !ready) film[id] = `refused ${(value as { errorCode?: number } | undefined)?.errorCode ?? ''}`;
      else if (!refused(id)) film[id] = 'on';
      if (type === 'onStateChange') filming = value === 1 || value === 3;
    };
    let ready = false;
    const timer = setTimeout(() => (film[id] = 'silent'), 8000); // it may still answer later
    addEventListener('message', hear);
    return () => { clearTimeout(timer); removeEventListener('message', hear); };
  };
  const parts = (text: string) => text.split('**');
  const spoke = (i: number, total: number, value: number, max: number) => {
    const a = ((i + 0.5) / total) * Math.PI * 2, r = 23 + 27 * (value / Math.max(1, max));
    return { x1: 50 + Math.sin(a) * 21, y1: 50 - Math.cos(a) * 21, x2: 50 + Math.sin(a) * r, y2: 50 - Math.cos(a) * r };
  };
</script>

<svelte:window onkeydown={key} onwheel={wheel}
  ondragover={(e) => { e.preventDefault(); over = mode === 'start' && locked === 'yes'; }}
  ondragleave={(e) => { if (!e.relatedTarget) over = false; }}
  ondrop={(e) => { e.preventDefault(); over = false; if (mode === 'start' && e.dataTransfer) dropped(e.dataTransfer.items, wanted).then((f) => { if (f.length) open(f); else trouble = TROUBLE.unknown!; }); }} />

{#snippet rich(text: string)}{#each parts(text) as part, i}{#if i % 2}<b>{part}</b>{:else}{part}{/if}{/each}{/snippet}

<div class="room" style:--a={theme[1]} style:--b={theme[2]}></div>
<div class={['frame', { wide: mode !== 'story' }]} bind:this={frame} style:--a={theme[1]} style:--b={theme[2]} style:--ground={theme[0]}>
  <canvas bind:this={canvas} class={{ on: status === 'ready' }} aria-hidden="true"></canvas>
  <!-- svelte-ignore a11y_no_static_element_interactions (keyboard users have the arrow keys) -->
  <div class="touch" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}></div>

  {#key run}
  <main inert={mode !== 'story'} class={{ away: mode !== 'story' }}>
    {#each stories.map(withSpare) as s, i (s.id)}
      <section bind:this={layers[i]} class={[s.layout, { on: i === post && mode === 'story' }]} inert={i !== post} style:--a={THEMES[s.look.theme][1]} style:--b={THEMES[s.look.theme][2]}>
        {#if s.video}
          <div class="videos">
            <div class="video">
              {#if stage}<canvas width="270" height="480" {@attach art(s.video, s.look.theme)}></canvas>{/if}
              <div class="note" data-skip>
                <p>{!own ? 'Your real video plays here' : !real ? 'Real videos are off' : film[s.video] === 'silent' ? 'TikTok’s player didn’t load. An ad blocker may be stopping it.' : playable(s.video) ? 'Getting it from TikTok…' : `TikTok won’t play this one here${film[s.video] ? ` (code${film[s.video]!.slice(7)})` : ''}.`}</p>
                {#if own && real && /^\d+$/.test(s.video) && film[s.video] !== 'on' && film[s.video]}<a href={`${TIKTOK}/@_/video/${s.video}`} target="_blank" rel="noreferrer">Open on TikTok</a>{/if}
              </div>
              {#if playable(s.video) && mode === 'story' && (i === post || i === post + 1)}
                {#key s.video}<iframe class={{ on: film[s.video] === 'on' }} title="The video on TikTok" src={`${TIKTOK}/player/v1/${s.video}?rel=0&description=0&music_info=0&native_context_menu=0`}
                  sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" allow="autoplay; encrypted-media; fullscreen" referrerpolicy="no-referrer" {@attach player(s.video)}></iframe>{/key}
              {/if}
            </div>
          </div>
        {/if}
        {#if s.small}<p class="small">{s.small}</p>{/if}
        {#if s.emoji}<p class="emoji" aria-label={s.emoji[0]}>{s.emoji[0]}</p>{/if}
        {#if s.number}<h2 class={['number', { long: s.number >= 1e5 }]} aria-label={n.format(s.number)}>{n.format(i === post ? counted : s.number)}</h2>{/if}
        {#if s.big}<h2 class={['number', { word: s.big.length > 4 }]}>{s.big}</h2>{/if}
        {#if s.comment}
          <div class="comment"><i></i><div><p class="who">@you</p><p>{s.comment.text}</p></div></div>
        {/if}
        {#if s.title}<h2 class="title">{s.title}</h2>{/if}
        {#if s.chart}
          <svg class="chart" viewBox="0 0 100 100" role="img" aria-label="Videos by hour of the day">
            {#each s.chart.values as v, h}
              <line {...spoke(h, s.chart.values.length, v, Math.max(...s.chart.values))} stroke="currentColor" stroke-width="3.4" stroke-linecap="round" opacity={h === s.chart.hot ? 1 : 0.34} />
            {/each}
            {#each s.chart.labels as label, q}
              <text x={50 + [0, 13.5, 0, -13.5][q]!} y={51.3 + [-13.5, 0, 13.5, 0][q]!} text-anchor="middle" font-size="3.7" fill="currentColor" font-weight="600" font-family="TikTok Sans, sans-serif">{label}</text>
            {/each}
          </svg>
        {/if}
        {#if s.list}
          <div class={['ranked', { hidden: s.cover && !shown }]}>
            <ol inert={s.cover && !shown}>
              {#each s.list as [label, count], r}<li><span class="rank">{r + 1}</span><span class="label">{label}</span><span class="count">{n.format(count)}</span></li>{/each}
            </ol>
            {#if s.cover && !shown}<button class="pill reveal" onclick={() => (shown = true)}>Show my searches</button>{/if}
          </div>
        {/if}
        {#if s.grid}
          <dl>{#each s.grid as [label, value]}<div><dt>{label}</dt><dd>{value}</dd></div>{/each}</dl>
        {/if}
        {#if s.layout === 'object'}<div class="gap"></div>{/if}
        {#if s.text}<p class="text">{@render rich(s.text)}</p>{/if}
        {#if s.quiz}
          <div class="quiz">
            {#each s.quiz.options as option, o}
              <button class={{ right: choice >= 0 && o === s.quiz.right, wrong: choice === o && o !== s.quiz.right }} onclick={() => answer(o)}>{option}</button>
            {/each}
            <p aria-live="polite">{i !== post || choice < 0 ? '' : choice === s.quiz.right ? 'You know yourself' : 'Not quite'}</p>
          </div>
        {/if}
      </section>
    {/each}
  </main>
  {/key}

  {#if mode === 'story'}
  <header>
    <button class="round" aria-label={post ? 'Back' : 'Back to the start'} onclick={() => (post ? go(post - 1) : startOver())}><Icon name="back" /></button>
    <span class="tag">{own ? 'Your data' : 'Sample data'}</span>
    <button class="round" aria-label="Sound" aria-pressed={!muted} onclick={() => { sound.unlock(); muted = !muted; }}><Icon name={muted ? 'muted' : 'sound'} /></button>
  </header>
  <div class="bar"><i style:transform={`scaleX(${(post + 1) / stories.length})`}></i></div>
  <footer>
    <button class="round" aria-label="Next" disabled={post === stories.length - 1} onclick={() => { sound.unlock(); go(post + 1); }}><Icon name="next" /></button>
    {#if post === stories.length - 1}<button class="pill" onclick={() => (own ? go(0) : startOver())}>{own ? 'Watch again' : 'Use my own data'}</button>
    {:else if post === 0}<button class="pill" onclick={() => { sound.unlock(); go(1); }}>Let’s go</button>
    {:else if !story.quiz}<button class="pill" onclick={share}>{busy || 'Share this story'}</button>{/if}
    <button class="round" aria-label="How we counted" onclick={() => sheet.showModal()}><Icon name="comment" /></button>
  </footer>
  {/if}

  <!-- Hidden, not removed: once the page is locked, the pictures couldn't load again. -->
  <div class={['landing', { over, wait: status === 'loading' }]} hidden={mode === 'story'}>
    <p class="mark">Tiktok-Wrapped</p>
    {#if mode === 'found'}
      <p class="small">We found</p>
      <h1>{n.format(years.reduce((a, y) => a + y.total, 0))} videos</h1>
      <p class="text">{years.length === 1 ? `From ${span(years[0]!)}, ${years[0]!.year}.` : 'Pick the year you want to see.'}{#if skipped}{' '}{n.format(skipped)} {skipped === 1 ? 'line' : 'lines'} had no readable date, so we left {skipped === 1 ? 'it' : 'them'} out.{/if}</p>
      <div class="choices">
        {#if years.length === 1}<button class="pill" onclick={() => play(years[0])}>Show me my {years[0]!.year}</button>
        {:else}{#each years as y}<button class="pill" onclick={() => play(y)}>{y.year}: {n.format(y.total)} videos</button>{/each}{/if}
        <button class="plain" onclick={startOver}>Pick another file</button>
      </div>
      <label class="ask"><input type="checkbox" bind:checked={real} /><span>Show my real videos. They play from TikTok, so TikTok will see which ones (six at most).</span></label>
    {:else if mode === 'reading'}
      <h1>Counting your swipes…</h1>
      <p class="text">Big files can take up to a minute.</p>
    {:else}
      <h1><span>Your year,</span> <span>your wrapped</span></h1>
      <p class="text">Pick the file TikTok gave you. It’s read on this device and never uploaded.</p>
      <div class="choices">
        <label class={['pill', { off: locked !== 'yes' }]}>
          {over ? 'Drop it here' : locked === 'wait' ? 'Getting ready…' : 'Choose my TikTok file'}
          <input type="file" accept=".zip,.json,.txt" multiple disabled={locked !== 'yes'} onchange={(e) => { const f = [...e.currentTarget.files!]; e.currentTarget.value = ''; open(f); }} />
        </label>
        <div class="more">
          <button class="plain" onclick={() => guide.showModal()}>How do I get my file?</button>
          <button class="plain" onclick={() => play()}>Try it with made-up data</button>
        </div>
      </div>
      {#if trouble || locked === 'no'}<p class="trouble" role="alert">{trouble || 'This browser couldn’t shut off the page’s connection, so opening files is switched off. Reload, or try another browser.'}</p>{/if}
    {/if}
    <div class="fan">
      <button tabindex="-1" aria-hidden="true" disabled={mode !== 'start'} onclick={() => play()}>
        {#each [0, 4, 1, 3, 2] as c, n}<img src={`/cards/${CARDS[c]}.webp`} alt="" width="360" height="640" style:--i={c - 2} style:--n={n} draggable="false" />{/each}
      </button>
    </div>
    <p class="legal">Open source. Not affiliated with TikTok or Spotify. <button onclick={() => privacy.showModal()}>Privacy</button></p>
  </div>

  {#each hearts as h (h.id)}
    <div class="pop" style:left={`${h.x}px`} style:top={`${h.y}px`} style:--turn={`${h.turn}deg`}><Icon name="heart" /></div>
  {/each}
  {#if status !== 'ready'}<p class={['veil', status]} role="status">{status === 'loading' ? 'Counting your swipes…' : 'The moving background couldn’t start in this browser. Your story still works.'}</p>{/if}

  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (Esc already closes it) -->
  <dialog bind:this={sheet} aria-labelledby="how" onclick={(e) => e.target === sheet && sheet.close()}>
    <div class="sheet">
      <h2 id="how">How we counted</h2>
      <button class="round x" aria-label="Close" onclick={() => sheet.close()}><Icon name="close" /></button>
      <p>{story.how}</p>
    </div>
  </dialog>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (Esc already closes it) -->
  <dialog bind:this={guide} aria-labelledby="get" onclick={(e) => e.target === guide && guide.close()}>
    <div class="sheet">
      <h2 id="get">Get your TikTok file</h2>
      <button class="round x" aria-label="Close" onclick={() => guide.close()}><Icon name="close" /></button>
      <ol class="steps">
        <li>In TikTok, open your profile, tap ☰, then <b>Settings and privacy</b>.</li>
        <li>Tap <b>Account</b>, then <b>Download your data</b>.</li>
        <li>Choose <b>All data</b> and the <b>JSON</b> or <b>TXT</b> format. Then request it.</li>
        <li>Come back to the same screen when it’s ready. That can take a few days, and the download expires after about 4 days.</li>
        <li>Save the ZIP and pick it here. You don’t need to unpack it.</li>
      </ol>
      <p>Your file also holds private messages, so don’t send it to anyone.</p>
    </div>
  </dialog>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions (Esc already closes it) -->
  <dialog bind:this={privacy} aria-labelledby="private" onclick={(e) => e.target === privacy && privacy.close()}>
    <div class="sheet">
      <h2 id="private">Privacy</h2>
      <button class="round x" aria-label="Close" onclick={() => privacy.close()}><Icon name="close" /></button>
      <p><b>Your file</b> is read on this device. It’s never uploaded, and we never see it or your numbers. Closing or reloading the page clears them.</p>
      <p><b>We don’t use</b> cookies, accounts, ads or visitor tracking.</p>
      <p><b>TikTok’s player</b> loads only if “Show my real videos” is ticked when you start your own story. TikTok then gets your IP address, details about your browser and the videos it’s asked to play, six at most. It may set its own cookies. TikTok’s privacy policy covers that part.</p>
      <p><b>Cloudflare</b> hosts wrapped.drwn.net. Like any host, it handles your IP address and browser details to send you the page and keep the site safe. Your browser may also tell Cloudflare when a connection to the site fails.</p>
      <p><b>Pictures you save or share</b> go only where you send them.</p>
      <p>Questions? Open an issue at github.com/k6w/tiktok-wrapped. Never attach your export. Last updated December 24, 2026.</p>
    </div>
  </dialog>
</div>
