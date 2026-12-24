<div align="center">

# Tiktok-Wrapped

**Your year, your wrapped.** A year in review made from your own TikTok data, on your own device.

**[wrapped.drwn.net](https://wrapped.drwn.net)**

<img src="docs/images/landing.webp" alt="The first page: the words Your year, your wrapped above a fan of story cards" width="860">

</div>

Most TikTok Wrapped sites ask you to hand over a file that also holds your private messages, login history and email address. This one doesn't take it. The page reads the file in your browser, shows you the story, and forgets it when you close or reload the tab.

## What you get

Up to 33 swipeable stories, with 3D charms and a soundtrack. If your file has nothing for a story, it's left out.

<img src="docs/images/stories.webp" alt="Eight stories: videos watched, busiest hour, latest night, streak, hearts, comments, top emoji and scroller type" width="860">

- **Watching:** your first video, the total, a time estimate, busiest hour, latest night, biggest day, longest sitting, streak and most rewatched video.
- **Reacting:** likes, saves, comments, favourite words, top emoji and your longest comment.
- **Looking and sharing:** searches (covered until you tap), shares and reposts.
- **Wrapping up:** your year in four parts, what kind of scroller you are, and a summary.

Any story except the quiz can be saved as a 1080 × 1920 picture. The speech bubble button shows how that number was counted.

Pictures here use made-up data.

## Get your TikTok file

1. In TikTok, open your profile, tap **☰**, then **Settings and privacy**.
2. Tap **Account**, then **Download your data**.
3. Choose **All data**, pick **JSON** or **TXT**, and request it. HTML won't work.
4. Check the same screen again later. It can take a few days, and the download expires after about four.
5. Open the ZIP in Tiktok-Wrapped. You don't need to unpack it.

Don't send that ZIP to anyone, and don't attach it to an issue here.

## Run it

Use [wrapped.drwn.net](https://wrapped.drwn.net), or run your own copy. For that you need [Node.js](https://nodejs.org) 22.12 or newer, 24, or 26 and up.

```sh
npm install
npm run build
npm run preview
```

Open the address it prints. You can try the whole story with made-up data before you have your own file.

## How your data stays yours

- **There's no server to upload to.** The whole app is static files.
- **The page cuts itself off first.** Before the file button works, the page tells the browser to block its background connections (TikTok's video player is the one exception, see below), then makes a test request to confirm it was blocked. If the test fails, the button stays off.
- **The file is read in a separate worker** that is served with a rule forbidding every request.
- **You choose whether TikTok's player loads.** Your first video and your most rewatched one play from TikTok, so TikTok sees those video IDs and your IP address, and may set cookies. If it won't play your most rewatched video, the page tries the next ones, so TikTok can see up to six IDs. Untick "Show my real videos" before you start, and nothing is requested at all.
- **Only results come back.** The page gets counts and video IDs, plus the few words, searches and comments the stories show, for each year in your file. Closing or reloading the tab clears them. Nothing is saved in cookies or browser storage.

You can check this yourself: load the page, turn off your internet, then open your file.

To check that a hosted copy is really this code, build it and compare every file:

```sh
npm ci
npm run build
npm run checksums
npm run checksums https://wrapped.drwn.net
```

`checksums.txt` in this repo lists the files as last published, so `git diff checksums.txt` should show nothing after the third step. This checks what the site sent you, at that moment.

**What this can't promise:**

- Browser extensions can read any page you open, including this one.
- Like any website, the host (Cloudflare, for wrapped.drwn.net) sees your IP address when the page loads. It never sees your file.
- If someone else hosts a copy, you're trusting that they didn't change it. Running your own is safest.
- A JSON export is one big file, so your messages pass through the worker's memory while it's read. We ignore them. With a TXT export, the message, login and profile files are never opened.

## What the numbers mean

TikTok's export lists when a video was shown, but not for how long, who made it or what it was called. So:

- Hours are an estimated range, worked out from the gaps between videos.
- The export has links but no videos, so real ones play in TikTok's own player. Some can't be played outside TikTok, so those get an "Open on TikTok" button. Saved pictures use art drawn from the video's ID instead.
- There are no top creators or sounds. Looking them up would tell TikTok what you watched.
- Watch history often goes back only a few months. The story says so when yours starts late.

## Put it online

With Cloudflare, put your own name and domain in `wrangler.jsonc`, then run `npm run build` and `npx wrangler deploy`. Or upload `dist/` to Cloudflare Pages or Netlify. All of them read `public/_headers`, which holds the privacy rules. Don't use a host that ignores that file, such as GitHub Pages: the worker would lose the rule that blocks its requests.

## Work on it

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app with live reload. The page lock is off here, so use made-up data. |
| `npm test` | Runs the unit tests |
| `npm run check` | Checks the types |
| `npm run checksums` | Lists the built files' checksums, or compares them with a live site |

| File | What's in it |
|---|---|
| `src/export.ts` | Reads the ZIP, JSON and TXT layouts |
| `src/reader.ts` | Locks the page and talks to the worker |
| `src/stats.ts` | Turns the raw lists into numbers |
| `src/stories.ts` | Every story, its wording and its look |
| `src/shaders.ts`, `src/stage.ts` | Draw the light and the 3D charms |
| `src/sound.ts` | Makes the music, note by note |
| `src/share.ts` | Makes the picture you share |

It's Svelte and plain WebGL2, with no 3D library.

Pull requests are welcome. **Never include a real export**, not even a small piece: tests use made-up data only. If a file won't open, run `python tools/export_structure.py your-export.zip`. It prints field names without the values. Read it over, then paste it into an issue.

**Tested:** by hand on real phones and in Safari, and with automated tests in Chromium, Firefox and WebKit on Windows using made-up exports. Reports are still very useful, above all if a JSON export won't open.

## Not affiliated with TikTok or Spotify

Tiktok-Wrapped is an independent fan project. It isn't affiliated with, endorsed by or sponsored by TikTok, ByteDance or Spotify. "TikTok" is a trademark of its owner and is used only to say which export this project reads. "Spotify" and "Spotify Wrapped" belong to Spotify. No logos or artwork from either are used.

## Licence

[AGPL-3.0](LICENSE). If you host a changed version, you must offer its source code to the people who use it. The font, TikTok Sans, is under the [Open Font License](public/fonts).
