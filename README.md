# Other Half ★ a photobooth for two cities

Four poses, one song, two cities. You take your half of a vintage photo strip,
send a link, and your friend fills in the other half from wherever they are.
When they finish, the strip prints out of the booth and you can download it.

## How it works

1. **Person A** picks a film (B&W, Sepia, Faded or Flash), types their city, and presses
   **Start the booth**. The camera takes 4 photos (3-2-1 countdown each) into the **left**
   half of each frame while pose prompts show on the right.
2. A gets a link and sends it to **Person B**.
3. B opens the link, types their city, and takes 4 photos into the **right** halves
   (same film as A).
4. The strip prints out of the booth machine with the caption "CITY A ✦ CITY B". Either person
   can switch the paper (Classic, Blush, Midnight, Kraft), turn stickers on/off, and
   **Download strip** as a PNG.

### Visual extras
- Velvet-curtain intro, animated headlines, spinning star and a scrolling ticker
- Live camera preview with the chosen film, countdown beeps, flash and shutter sound
- Photos "develop" from overexposed to normal; film grain and vignette baked in
- Booth machine with marquee bulbs, brushed metal, PRINTING/READY lamp, motor whirr,
  stepped printing and a shake when the strip lands
- Animation uses [GSAP](https://gsap.com) from a CDN (no build step). If it can't load,
  the site falls back to plain CSS animation.

## Project layout

```
main.py           FastAPI backend: serves the site and stores booth sessions
requirements.txt  Python packages
render.yaml       optional: deploy the backend on Render
supabase.sql      database setup for short links on GitHub Pages
docs/             the website (GitHub Pages publishes this folder)
  index.html
  style.css
  app.js
  config.js       Supabase keys, pose prompts, song, optional server address
```

## Run it on your computer (FastAPI)

```bash
pip install -r requirements.txt
uvicorn main:app --reload
```

Then open http://127.0.0.1:8000. Browsers only allow the camera on `localhost` or `https`,
so use that address rather than your computer's IP address.

To test both people on one computer, open the share link in a private/incognito window.

## Publish free on GitHub Pages

```bash
git init
git add .
git commit -m "Other Half photobooth"
git branch -M main
git remote add origin https://github.com/<your-username>/other-half-photobooth.git
git push -u origin main
```

Then on GitHub, go to **Settings → Pages → Build and deployment**:
- Source: **Deploy from a branch**
- Branch: **main**, folder: **/docs** → Save

After a minute your site is live at `https://<your-username>.github.io/other-half-photobooth/`.

## Short links with Supabase (recommended, free)

Without a database, GitHub Pages can only put the photos *inside* the link, which makes it
thousands of characters long. Connect a free Supabase database once and links become
`https://<your-username>.github.io/other-half-photobooth/?s=8f3k2m9q1d`. The strip also
prints on **both** screens.

1. Sign up at https://supabase.com (free) → **New project**. Pick any name, set a database
   password, and choose the region nearest to you. Wait ~2 minutes for it to start.
2. Left sidebar → **SQL Editor** → **New query**. Paste the whole of `supabase.sql` → **Run**.
   You should see "Success. No rows returned".
3. Left sidebar → **Project Settings** → **API Keys** (or **Data API**). Copy:
   - the **Project URL**, e.g. `https://abcdefghijkl.supabase.co`
   - the **publishable** key (`sb_publishable_...`), or on older projects the **anon public** key (`eyJ...`)

   Never use the `secret` / `service_role` key here.
4. Paste them into `docs/config.js`:
   ```js
   SUPABASE_URL: "https://abcdefghijkl.supabase.co",
   SUPABASE_KEY: "sb_publishable_xxxxxxxx",
   ```
5. Commit and push:
   ```bash
   git add docs/config.js
   git commit -m "Connect Supabase"
   git push
   ```

**Is it safe that the key is public?** Yes. The publishable key is designed to be public,
and `supabase.sql` locks the table: visitors can't list, browse, edit or delete booths.
They can only create a booth, fill in the second half once, and open a booth whose random
link they already have. Booths are deleted automatically after 7 days.

**Free plan note:** Supabase pauses free projects after about a week with no visits. If links
stop working, open the Supabase dashboard and click **Restore project**.

### Which mode am I in?

The site picks automatically:

| Setup | Share link | Where the strip prints |
|---|---|---|
| Supabase keys in `config.js` | short (`?s=8f3k2m9q1d`) | both screens |
| No keys, FastAPI running (`uvicorn main:app`) | short | both screens |
| No keys, GitHub Pages only | very long (photos inside the link) | the second person's screen |

### Alternative: host the FastAPI server instead

Host `main.py` on a free Python host and point the GitHub Pages site at it:

1. Sign in to https://render.com with GitHub → **New → Blueprint** → pick this repo
   (it reads `render.yaml`).
2. Copy the URL Render gives you (e.g. `https://other-half-photobooth.onrender.com`).
3. In `docs/config.js`, set `API_BASE: "https://other-half-photobooth.onrender.com/"`, then commit and push.

Note: Render's free plan sleeps after ~15 minutes idle (the next visit takes ~30 s to wake
up), and its disk is wiped whenever it sleeps or redeploys. A booth link can therefore
break if the second person opens it after a quiet spell, which is why Supabase is the
recommended option. Leave `SUPABASE_URL` empty if you use this route.

## Customise

All in `docs/config.js`:

- **Pose prompts**: edit `lines` (one `text` + `hint` per pose).
- **Song**: create `docs/assets/`, add an mp3 you have the rights to use, and set
  `song: { src: "assets/your-song.mp3", start: 30 }` (`start` = seconds into the track).
  You can then swap the pose prompts for your own lyric lines.

Colours and fonts are at the top of `docs/style.css`. Film looks are in `develop35mm()`
and paper themes/stickers are in `THEMES` / `drawStickers()` in `docs/app.js`.
