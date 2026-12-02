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
docs/             the website (GitHub Pages publishes this folder)
  index.html
  style.css
  app.js
  config.js       edit this to change the pose prompts, add a song, or point to a server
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

### What changes on GitHub Pages

GitHub Pages can only host static files, so it can't run Python or FastAPI. The site
notices this automatically and switches to **link mode**:

| | With the FastAPI server | GitHub Pages only |
|---|---|---|
| Share link | short (`?s=abc123`) | long (A's 4 photos are packed into the link) |
| Where the strip prints | on **both** screens (A's page updates automatically) | on B's screen; B downloads or shares it back to A |
| Photos stored | on the server for 7 days | nowhere, they only travel inside the link |

### Optional: short links + live printing on GitHub Pages

Host `main.py` on a free Python host and point the GitHub Pages site at it:

1. Sign in to https://render.com with GitHub → **New → Blueprint** → pick this repo
   (it reads `render.yaml`).
2. Copy the URL Render gives you (e.g. `https://other-half-photobooth.onrender.com`).
3. In `docs/config.js`, set `API_BASE: "https://other-half-photobooth.onrender.com/"`, then commit and push.

Note: Render's free plan sleeps when idle (the first visit takes ~30 s to wake up) and
its disk resets on redeploy, so old booth links can disappear. You can also just use
the Render URL directly, because the FastAPI app serves the website too.

## Customise

All in `docs/config.js`:

- **Pose prompts**: edit `lines` (one `text` + `hint` per pose).
- **Song**: create `docs/assets/`, add an mp3 you have the rights to use, and set
  `song: { src: "assets/your-song.mp3", start: 30 }` (`start` = seconds into the track).
  You can then swap the pose prompts for your own lyric lines.

Colours and fonts are at the top of `docs/style.css`. Film looks are in `develop35mm()`
and paper themes/stickers are in `THEMES` / `drawStickers()` in `docs/app.js`.
