/* Other Half Photobooth - front end.
 *
 * Two people, two places, one strip. Person A fills the left half of each
 * frame, picks the film, and sends a link. Person B fills the right half and
 * the strip prints out of the booth, where either of them can restyle it.
 *
 * Modes (chosen automatically):
 *   server - a shared store is available (Supabase from config.js, or the
 *            FastAPI backend): short links (?s=abc123), and A's page prints the
 *            strip as soon as B finishes.
 *   static - no backend (GitHub Pages): A's photos, film and name travel inside
 *            the link (#a=...&f=...&c=...), and the strip prints on B's side.
 *
 * GSAP (loaded from a CDN) drives the motion; everything still works without it.
 */
(() => {
  "use strict";

  const CFG = Object.assign(
    { API_BASE: "", song: { src: "", start: 0 }, lines: [] },
    window.BOOTH_CONFIG || {}
  );
  const G = window.gsap || null;
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const MOTION = !!G && !REDUCED;

  const POSES = 4;
  const READY_MS = 1400;
  const TICK_MS = 850;
  const SHOT_W = 480;   // one half of a frame, 5:6
  const SHOT_H = 576;

  const FILTERS = {
    bw:    { label: "B&W",   css: "grayscale(1) contrast(1.15) brightness(1.03)" },
    sepia: { label: "Sepia", css: "sepia(.9) contrast(1.1) brightness(1.02)" },
    faded: { label: "Faded", css: "saturate(.7) contrast(.88) brightness(1.08)" },
    flash: { label: "Flash", css: "grayscale(1) contrast(1.6) brightness(1.18)" },
  };

  const THEMES = {
    classic:  { label: "Classic",  paper: "#fbfaf7", ink: "#141414", muted: "#8b867d", frame: "#151515", sticker: "#e0453a", sticker2: "#f2b632", grain: 0.05 },
    blush:    { label: "Blush",    paper: "#f5dcdc", ink: "#5b1d2a", muted: "#a0646f", frame: "#2a1418", sticker: "#d63a6a", sticker2: "#ffffff", grain: 0.05 },
    midnight: { label: "Midnight", paper: "#171717", ink: "#f3efe6", muted: "#8e8a83", frame: "#000000", sticker: "#ffd84d", sticker2: "#ff6b8b", grain: 0.07 },
    kraft:    { label: "Kraft",    paper: "#c8a57a", ink: "#33241a", muted: "#6e543c", frame: "#2b2018", sticker: "#b5302b", sticker2: "#fff4e0", grain: 0.1 },
  };

  const $ = (id) => document.getElementById(id);
  const el = {
    booth: $("booth"), eyebrow: $("eyebrow"), headline: $("headline"), sub: $("sub"),
    controls: $("controls"), actions: $("actions"), strip: $("strip"), frames: $("frames"),
    counter: $("counter"), stripCaption: $("stripCaption"), stripDate: $("stripDate"),
    lyric: $("lyric"), hint: $("hint"), progress: $("progress"), ticker: $("ticker"),
    printer: $("printer"), cabinet: $("cabinet"), stripOut: $("stripOut"), finalImg: $("finalImg"),
    lamp: $("lamp"), lampText: $("lampText"), finish: $("finish"), themeChips: $("themeChips"),
    stickerToggle: $("stickerToggle"), downloadBtn: $("downloadBtn"), shareBtn: $("shareBtn"),
    flash: $("flash"), cam: $("cam"), camHolder: document.querySelector(".cam-holder"),
    curtain: $("curtain"), viewer: $("viewer"), viewerImg: $("viewerImg"), viewerHint: $("viewerHint"),
    viewerClose: $("viewerClose"), viewLink: $("viewLink"),
  };

  const state = {
    role: "a",            // "a" = left halves, "b" = right halves
    mode: "static",       // "server" | "static"
    sid: null,
    filter: "bw",
    cityA: "",
    cityB: "",
    other: [],            // the other person's photos when role is "b"
    mine: [],             // canvases captured in this browser
    final: null,          // { a, b } photo lists for the printed strip
    theme: "classic",
    stickers: true,
    stream: null,
    pollTimer: null,
    audio: null,
  };

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const pageBase = () => location.origin + location.pathname;
  const api = (path) => (CFG.API_BASE ? CFG.API_BASE.replace(/\/?$/, "/") : "") + path;
  const line = (i) => CFG.lines[i] || { text: `Pose ${i + 1}`, hint: "" };
  const today = () => new Date().toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
  const cleanCity = (s) => (s || "").replace(/\s+/g, " ").trim().slice(0, 40);

  function caption() {
    const a = cleanCity(state.cityA), b = cleanCity(state.cityB);
    if (a && b) return `${a} & ${b}`;
    return a || b || "other half ★";
  }

  // ================================================================ decoration
  function buildTicker() {
    const words = ["4 poses", "1 song", "2 cities", "other half", "say cheese", "long distance, short strip"];
    const chunk = words.map((w) => `<span>${w}</span><span class="dot">★</span>`).join("");
    el.ticker.innerHTML = chunk.repeat(4);
  }

  function buildBulbs() {
    document.querySelectorAll(".bulbs").forEach((b) => {
      b.innerHTML = "<i></i>".repeat(Number(b.dataset.n) || 10);
    });
  }

  function openCurtain() {
    setTimeout(() => el.curtain.classList.add("open"), REDUCED ? 0 : 350);
    setTimeout(() => el.curtain.remove(), REDUCED ? 50 : 1900);
  }

  function introMotion() {
    if (!MOTION) return;
    G.from(".frame", { y: -24, opacity: 0, duration: .7, stagger: .12, ease: "power3.out", delay: .7 });
    G.from(".strip", { rotate: -6, y: 30, duration: 1.1, ease: "elastic.out(1, .6)", delay: .55 });
    G.from([".right .lyric", ".right .hint"], { x: 30, opacity: 0, duration: .8, stagger: .1, ease: "power3.out", delay: .9 });
  }

  // ================================================================ strip DOM
  function buildStrip() {
    el.frames.innerHTML = "";
    for (let i = 0; i < POSES; i++) {
      const frame = document.createElement("div");
      frame.className = "frame";
      frame.innerHTML =
        '<div class="half" data-side="a"><img alt=""></div>' +
        '<div class="half" data-side="b"><img alt=""></div>';
      el.frames.appendChild(frame);
    }
    el.stripDate.textContent = today();
    labelHalves();
    updateCaption();
  }

  function labelHalves() {
    const mine = state.role, theirs = mine === "a" ? "b" : "a";
    el.frames.querySelectorAll(`[data-side="${mine}"]`).forEach((h) => (h.dataset.label = mine === "a" ? "you" : "your half"));
    el.frames.querySelectorAll(`[data-side="${theirs}"]`).forEach((h) => (h.dataset.label = "their half"));
  }

  const halfEl = (i, side) => el.frames.children[i].querySelector(`[data-side="${side}"]`);

  function setPhoto(i, side, url, fresh = false) {
    const h = halfEl(i, side);
    const img = h.querySelector("img");
    img.alt = `${side === state.role ? "Your" : "Their"} pose ${i + 1}`;
    img.src = url;
    img.classList.toggle("fresh", fresh);
    h.classList.add("filled");
  }

  function updateCaption() {
    el.stripCaption.textContent = caption();
  }

  function applyLiveFilter() {
    document.documentElement.style.setProperty("--live-filter", FILTERS[state.filter].css);
  }

  // ================================================================ left panel
  function setHeadline(html) {
    const lines = html.split(/<br\s*\/?>/i);
    el.headline.innerHTML = lines.map((l) => `<span class="ln">${l}</span>`).join("");
    if (MOTION) G.from(el.headline.children, { yPercent: 60, opacity: 0, duration: .6, stagger: .08, ease: "power3.out" });
  }

  function setPanel({ eyebrow, headline, sub = "", error = false, controls = [], actions = [] }) {
    if (eyebrow !== undefined) el.eyebrow.textContent = eyebrow;
    if (headline !== undefined) setHeadline(headline);
    el.sub.textContent = sub;
    el.sub.classList.toggle("error", error);
    el.controls.innerHTML = "";
    controls.forEach((c) => el.controls.appendChild(c));
    el.actions.innerHTML = "";
    actions.forEach((a) => el.actions.appendChild(a));
    if (MOTION && (controls.length || actions.length)) {
      G.from([...el.controls.children, ...el.actions.children], { y: 14, opacity: 0, duration: .5, stagger: .06, ease: "power2.out", delay: .15 });
    }
  }

  function button(label, onClick, cls = "btn") {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = label;
    b.addEventListener("click", onClick);
    return b;
  }

  function chipGroup(label, options, current, onPick) {
    const wrap = document.createElement("div");
    if (label) {
      const l = document.createElement("p");
      l.className = "label";
      l.textContent = label;
      wrap.appendChild(l);
    }
    const row = document.createElement("div");
    row.className = "chips";
    row.setAttribute("role", "radiogroup");
    row.setAttribute("aria-label", label || "options");
    Object.entries(options).forEach(([key, opt]) => {
      const c = document.createElement("button");
      c.type = "button";
      c.className = "chip";
      c.setAttribute("role", "radio");
      c.setAttribute("aria-checked", String(key === current));
      c.innerHTML = `<span class="swatch sw-${key}"></span>${opt.label}`;
      c.addEventListener("click", () => {
        row.querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-checked", "false"));
        c.setAttribute("aria-checked", "true");
        if (MOTION) G.fromTo(c, { scale: .92 }, { scale: 1, duration: .4, ease: "back.out(3)" });
        onPick(key);
      });
      row.appendChild(c);
    });
    wrap.appendChild(row);
    return wrap;
  }

  function cityField(label, value, onInput) {
    const wrap = document.createElement("label");
    wrap.className = "field";
    wrap.innerHTML = `<p class="label">${label}</p>`;
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 40;
    input.placeholder = "e.g. Maya";
    input.autocomplete = "given-name";
    input.value = value;
    input.addEventListener("input", () => onInput(input.value));
    wrap.appendChild(input);
    return wrap;
  }

  function setLyric(text, hint = "") {
    el.lyric.classList.remove("swap");
    void el.lyric.offsetWidth;
    el.lyric.textContent = text;
    el.hint.textContent = hint;
    el.lyric.classList.add("swap");
  }

  function buildProgress() {
    el.progress.className = "progress";
    el.progress.innerHTML = "<div class='seg'><i></i></div>".repeat(POSES);
  }

  function progressTo(i) {
    [...el.progress.children].forEach((s, k) => {
      s.classList.toggle("done", k < i);
      s.classList.toggle("on", k === i);
    });
  }

  // ================================================================ screens
  const HEAD_A = "4 poses<br>1 song<br>2 cities";
  const HEAD_B = "Your half<br>is waiting";

  function screenIntro() {
    applyLiveFilter();
    if (state.role === "a") {
      setPanel({
        eyebrow: "other half",
        headline: HEAD_A,
        sub: "A photobooth for two people in two places. Take your half, send the link, and they fill in the rest.",
        controls: [
          chipGroup("Film", FILTERS, state.filter, (k) => { state.filter = k; applyLiveFilter(); }),
          cityField("Your name", state.cityA, (v) => { state.cityA = v; updateCaption(); }),
        ],
        actions: [button("Start the booth", runBooth)],
      });
      setLyric("Allow your camera", "4 photos · about 20 seconds · your film is shared with them");
    } else {
      setPanel({
        eyebrow: state.cityA ? `from ${cleanCity(state.cityA)}` : "from your other half",
        headline: HEAD_B,
        sub: `${cleanCity(state.cityA) || "They"} already posed and picked ${FILTERS[state.filter].label} film. Your camera fills the empty side of each frame.`,
        controls: [cityField("Your name", state.cityB, (v) => { state.cityB = v; updateCaption(); })],
        actions: [button("Take your half", runBooth)],
      });
      setLyric("Line up with them", "match their poses, then the strip prints");
    }
    el.progress.innerHTML = "";
  }

  function screenError(message, retry) {
    const actions = [];
    if (retry) actions.push(button("Try again", retry));
    actions.push(button("Start a new booth", () => (location.href = pageBase()), "text-link"));
    setPanel({ eyebrow: "hmm", headline: "Something<br>went wrong", sub: message, error: true, actions });
  }

  function screenShare(link) {
    const field = document.createElement("input");
    field.className = "link-field";
    field.readOnly = true;
    field.value = link;
    field.setAttribute("aria-label", "Link for your other half");
    field.addEventListener("focus", () => field.select());

    const copy = button("Copy link", async () => {
      try {
        await navigator.clipboard.writeText(link);
      } catch {
        field.select();
        document.execCommand("copy");
      }
      copy.textContent = "Copied ✓";
      if (MOTION) G.fromTo(copy, { scale: .9 }, { scale: 1, duration: .5, ease: "elastic.out(1, .4)" });
      setTimeout(() => (copy.textContent = "Copy link"), 1800);
    });
    const actions = [copy];
    if (navigator.share) {
      actions.push(button("Share", () => navigator.share({ title: "Your half is waiting", text: "Take your half of our photo strip ★", url: link }).catch(() => {}), "btn ghost"));
    }
    actions.push(button("retake my half", () => (location.href = pageBase()), "text-link"));

    setPanel({
      eyebrow: "your half is done",
      headline: "Send it to<br>your other half",
      sub: state.mode === "server"
        ? "Keep this page open. The strip prints here as soon as they finish."
        : "When they finish, the full strip prints on their screen. Ask them to send it back to you.",
      controls: [field],
      actions,
    });
    el.counter.textContent = "";
    if (state.mode === "server") {
      buildProgress();
      el.progress.classList.add("waiting");
      setLyric("Waiting for their half", "they need the link and a camera");
    } else {
      el.progress.innerHTML = "";
      setLyric("Their half prints on their screen", "the link carries your four photos");
    }
  }

  // ================================================================ camera
  async function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("This browser can't open a camera here. Try Chrome or Safari over https.");
    }
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false,
    });
    el.cam.srcObject = state.stream;
    await el.cam.play();
    if (!el.cam.videoWidth) await new Promise((r) => el.cam.addEventListener("loadedmetadata", r, { once: true }));
  }

  function stopCamera() {
    if (state.stream) state.stream.getTracks().forEach((t) => t.stop());
    state.stream = null;
    el.cam.srcObject = null;
    el.camHolder.appendChild(el.cam);
  }

  // Mirrored, centre-cropped frame with the chosen film applied.
  function capture() {
    const v = el.cam;
    const c = document.createElement("canvas");
    c.width = SHOT_W;
    c.height = SHOT_H;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    const vw = v.videoWidth, vh = v.videoHeight, target = SHOT_W / SHOT_H;
    let sw = vw, sh = vh;
    if (vw / vh > target) sw = vh * target;
    else sh = vw / target;
    ctx.translate(SHOT_W, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(v, (vw - sw) / 2, (vh - sh) / 2, sw, sh, 0, 0, SHOT_W, SHOT_H);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    develop35mm(ctx, SHOT_W, SHOT_H, state.filter);
    return c;
  }

  const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

  function develop35mm(ctx, w, h, film) {
    const img = ctx.getImageData(0, 0, w, h);
    const p = img.data;
    const cx = w / 2, cy = h / 2, maxD = Math.hypot(cx, cy);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const d = Math.hypot(x - cx, y - cy) / maxD;            // 0 centre .. 1 corner
        const grain = (Math.random() - 0.5);
        let r = p[i], g = p[i + 1], b = p[i + 2];
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;

        if (film === "bw") {
          let v = (luma - 128) * 1.22 + 136 + grain * 14;
          v *= 1 - 0.18 * d * d;
          r = g = b = v;
        } else if (film === "sepia") {
          let v = (luma - 128) * 1.15 + 134 + grain * 12;
          v *= 1 - 0.22 * d * d;
          r = v * 1.07 + 10; g = v * 0.94 + 2; b = v * 0.74 - 4;
        } else if (film === "faded") {
          r = luma + (r - luma) * 0.72; g = luma + (g - luma) * 0.72; b = luma + (b - luma) * 0.72;
          r = 26 + ((r - 128) * 0.84 + 128) * 0.86 + 8;
          g = 24 + ((g - 128) * 0.84 + 128) * 0.86 + 2;
          b = 30 + ((b - 128) * 0.84 + 128) * 0.84 - 2;
          const n = grain * 9; r += n; g += n; b += n;
          const v = 1 - 0.12 * d * d; r *= v; g *= v; b *= v;
        } else { // flash
          let v = (luma - 118) * 1.6 + 150 + grain * 16;
          v += 40 * Math.max(0, 1 - d * 2.2);                   // hot spot from the flash
          v *= 1 - 0.45 * d * d;                                // hard fall-off
          r = g = b = v;
        }
        p[i] = clamp(r); p[i + 1] = clamp(g); p[i + 2] = clamp(b);
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  function encode(canvas, width, quality) {
    if (width >= canvas.width) return canvas.toDataURL("image/jpeg", quality);
    const c = document.createElement("canvas");
    c.width = width;
    c.height = Math.round(width * canvas.height / canvas.width);
    const ctx = c.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(canvas, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", quality);
  }

  // ================================================================ sound
  let audioCtx = null;
  function audio() {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function noiseBurst(seconds, gainValue, filterHz) {
    const ctx = audio();
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = filterHz;
    gain.gain.value = gainValue;
    src.buffer = buf;
    src.connect(f).connect(gain).connect(ctx.destination);
    src.start();
  }

  function shutter() {
    try { noiseBurst(0.09, 0.35, 9000); setTimeout(() => noiseBurst(0.05, 0.2, 5000), 70); } catch { /* optional */ }
  }

  function beep(freq) {
    try {
      const ctx = audio();
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.2);
    } catch { /* optional */ }
  }

  let whirNodes = null;
  function whir(on) {
    try {
      const ctx = audio();
      if (on && !whirNodes) {
        const o = ctx.createOscillator(), lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain(), g = ctx.createGain(), f = ctx.createBiquadFilter();
        o.type = "sawtooth";
        o.frequency.value = 58;
        lfo.frequency.value = 24;
        lfoGain.gain.value = 0.02;
        g.gain.value = 0.045;
        f.type = "lowpass";
        f.frequency.value = 650;
        lfo.connect(lfoGain).connect(g.gain);
        o.connect(f).connect(g).connect(ctx.destination);
        o.start();
        lfo.start();
        whirNodes = { o, lfo, g };
      } else if (!on && whirNodes) {
        const { o, lfo, g } = whirNodes;
        g.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
        o.stop(ctx.currentTime + 0.2);
        lfo.stop(ctx.currentTime + 0.2);
        whirNodes = null;
      }
    } catch { /* optional */ }
  }

  function clunk() {
    try {
      const ctx = audio();
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(110, ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.15);
      g.gain.setValueAtTime(0.25, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.22);
      noiseBurst(0.06, 0.12, 1800);
    } catch { /* optional */ }
  }

  function playSong() {
    if (!CFG.song || !CFG.song.src) return;
    state.audio = new Audio(CFG.song.src);
    state.audio.currentTime = CFG.song.start || 0;
    state.audio.play().catch(() => {});
  }

  function stopSong() {
    if (!state.audio) return;
    const a = state.audio;
    const fade = setInterval(() => {
      a.volume = Math.max(0, a.volume - 0.1);
      if (a.volume <= 0) { clearInterval(fade); a.pause(); }
    }, 80);
  }

  // ================================================================ the booth
  async function runBooth() {
    setPanel({ sub: "Opening your camera…" });
    try {
      await startCamera();
    } catch (err) {
      const denied = err && (err.name === "NotAllowedError" || err.name === "SecurityError");
      screenError(denied
        ? "Camera access was blocked. Allow the camera for this site in your browser's address bar, then try again."
        : (err && err.message) || "Couldn't open your camera.", runBooth);
      return;
    }

    applyLiveFilter();
    setPanel({ headline: state.role === "a" ? HEAD_A : HEAD_B });
    buildProgress();
    playSong();

    const side = state.role;
    state.mine = [];
    const count = document.createElement("div");
    count.className = "count";

    for (let i = 0; i < POSES; i++) {
      const h = halfEl(i, side);
      h.classList.add("live");
      h.appendChild(el.cam);
      el.cam.play().catch(() => {});
      if (matchMedia("(max-width: 820px)").matches) h.scrollIntoView({ block: "center", behavior: "smooth" });
      el.counter.textContent = `${i + 1}/${POSES}`;
      const l = line(i);
      setLyric(l.text, l.hint);
      progressTo(i);

      await wait(READY_MS);
      for (const n of [3, 2, 1]) {
        count.textContent = n;
        count.style.animation = "none";
        void count.offsetWidth;
        count.style.animation = "";
        h.appendChild(count);
        beep(n === 1 ? 880 : 660);
        await wait(TICK_MS);
      }
      count.remove();

      el.flash.classList.remove("go");
      void el.flash.offsetWidth;
      el.flash.classList.add("go");
      shutter();
      const shot = capture();
      state.mine[i] = shot;
      h.classList.remove("live");
      setPhoto(i, side, shot.toDataURL("image/jpeg", 0.9), true);
      if (MOTION) G.fromTo(el.frames.children[i], { scale: 1.04 }, { scale: 1, duration: .5, ease: "power2.out" });
      await wait(650);
    }

    stopCamera();
    stopSong();
    progressTo(POSES);
    el.counter.textContent = "";
    screenReview();
  }

  // Nothing is saved until the person is happy, so they can retake freely.
  function screenReview() {
    const keep = state.role === "a" ? "Keep & get link" : "Keep & print strip";
    setPanel({
      eyebrow: "your half",
      headline: "Happy with<br>your half?",
      sub: "Nothing is saved yet. Retake as many times as you like.",
      actions: [button(keep, develop), button("Retake", retake, "btn ghost")],
    });
    setLyric("Check your poses", "keep them, or try again");
  }

  function retake() {
    for (let i = 0; i < POSES; i++) {
      const h = halfEl(i, state.role);
      h.classList.remove("filled");
      const img = h.querySelector("img");
      img.removeAttribute("src");
      img.classList.remove("fresh");
    }
    state.mine = [];
    void runBooth();   // runBooth shows its own errors on screen
  }

  async function develop() {
    setPanel({ eyebrow: state.role === "a" ? "other half" : "from your other half", headline: "Developing<br>your half", sub: "saving your half…" });
    setLyric("Hold still", "almost there");
    el.strip.classList.add("developing");
    const started = Date.now();

    try {
      if (state.role === "a") {
        const link = await saveFirstHalf();
        await wait(Math.max(0, 2200 - (Date.now() - started)));
        el.strip.classList.remove("developing");
        screenShare(link);
        if (state.mode === "server") startPolling();
      } else {
        const both = await saveSecondHalf();
        await wait(Math.max(0, 2200 - (Date.now() - started)));
        el.strip.classList.remove("developing");
        await showPrinter(both.a, both.b);
      }
    } catch (err) {
      el.strip.classList.remove("developing");
      screenError((err && err.message) || "Couldn't save your half.", develop);
    }
  }

  // ---------------------------------------------------------------- storage
  // One interface, three backends:
  //   supabase - SUPABASE_URL + SUPABASE_KEY set in config.js (works on GitHub Pages)
  //   fastapi  - main.py is reachable (local run, or API_BASE set)
  //   static   - neither: photos travel inside the link
  const Store = {
    kind: "static",

    async detect() {
      if (CFG.SUPABASE_URL && CFG.SUPABASE_KEY) return (this.kind = "supabase");
      return (this.kind = (await hasServer()) ? "fastapi" : "static");
    },

    // ---- Supabase (PostgREST RPC calls; see supabase.sql)
    async rpc(fn, args) {
      const key = CFG.SUPABASE_KEY;
      const headers = { "Content-Type": "application/json", apikey: key };
      if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;  // legacy anon JWT
      const res = await fetch(`${CFG.SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/rpc/${fn}`, {
        method: "POST",
        headers,
        body: JSON.stringify(args),
        cache: "no-store",
      });
      if (!res.ok) {
        let msg = `Supabase said ${res.status}.`;
        try { const j = await res.json(); if (j.message) msg = j.message; } catch { /* keep default */ }
        if (res.status === 404) msg = "The booth database isn't set up yet. Run supabase.sql in your Supabase project (see README).";
        throw new Error(msg);
      }
      return res.json();
    },

    // ---- FastAPI
    async http(path, body) {
      const res = await fetch(api(path), body
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : { cache: "no-store" });
      if (res.status === 409) return { taken: true };
      if (!res.ok) throw new Error(await errorText(res));
      return res.json();
    },

    async create({ photos, city, filter }) {
      if (this.kind === "supabase") return this.rpc("create_booth", { photos, city, film: filter });
      return (await this.http("api/sessions", { photos, city, filter })).id;
    },

    async get(id) {
      if (this.kind === "supabase") {
        const s = await this.rpc("get_booth", { booth_id: id });
        if (!s) throw new Error("This booth link has expired or never existed.");
        return s;
      }
      return this.http(`api/sessions/${encodeURIComponent(id)}`);
    },

    async complete(id) {
      if (this.kind === "supabase") return (await this.rpc("booth_status", { booth_id: id })) === true;
      return (await this.http(`api/sessions/${encodeURIComponent(id)}/status`)).complete;
    },

    // resolves to "ok" or "taken"
    async join(id, { photos, city }) {
      if (this.kind === "supabase") {
        const r = await this.rpc("join_booth", { booth_id: id, photos, city });
        if (r === "missing") throw new Error("This booth link has expired or never existed.");
        return r;
      }
      const r = await this.http(`api/sessions/${encodeURIComponent(id)}/join`, { photos, city });
      return r.taken ? "taken" : "ok";
    },
  };

  const shared = () => Store.kind !== "static";

  async function saveFirstHalf() {
    const city = cleanCity(state.cityA);
    if (shared()) {
      const photos = state.mine.map((c) => encode(c, 400, 0.8));
      const id = await Store.create({ photos, city, filter: state.filter });
      state.sid = id;
      localStorage.setItem(`otherhalf:own:${id}`, "1");
      history.replaceState(null, "", `${pageBase()}?s=${id}`);
      return `${pageBase()}?s=${id}`;
    }
    // Static mode: pack everything into the link, shrinking until it's chat-friendly.
    let quality = 0.6, width = 200, parts;
    for (let tries = 0; tries < 6; tries++) {
      parts = state.mine.map((c) => encode(c, width, quality).split(",")[1].replace(/\+/g, "-").replace(/\//g, "_"));
      if (parts.join(".").length < 40000) break;
      quality -= 0.08;
      if (tries === 2) width = 170;
    }
    let hash = `a=${parts.join(".")}&f=${state.filter}`;
    if (city) hash += `&c=${encodeURIComponent(city)}`;
    return `${pageBase()}#${hash}`;
  }

  async function saveSecondHalf() {
    const mine = state.mine.map((c) => encode(c, 400, 0.82));
    if (shared()) {
      const result = await Store.join(state.sid, { photos: mine, city: cleanCity(state.cityB) });
      if (result === "taken") {
        const s = await Store.get(state.sid);
        state.cityB = s.cityB || "";
        return { a: s.a, b: s.b };
      }
    }
    return { a: state.other, b: mine };
  }

  async function errorText(res) {
    try {
      const j = await res.json();
      if (typeof j.detail === "string") return j.detail;
    } catch { /* fall through */ }
    return `The server said ${res.status}.`;
  }

  function startPolling() {
    clearInterval(state.pollTimer);
    state.pollTimer = setInterval(async () => {
      try {
        if (!(await Store.complete(state.sid))) return;
        clearInterval(state.pollTimer);
        const s = await Store.get(state.sid);
        state.cityA = s.cityA || state.cityA;
        state.cityB = s.cityB || "";
        await showPrinter(s.a, s.b);
      } catch { /* keep waiting */ }
    }, 4000);
  }

  // ================================================================ final strip
  function loadImg(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  let noisePattern = null;
  function grainPattern(ctx) {
    if (noisePattern) return noisePattern;
    const n = document.createElement("canvas");
    n.width = n.height = 160;
    const nctx = n.getContext("2d");
    const img = nctx.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    nctx.putImageData(img, 0, 0);
    noisePattern = ctx.createPattern(n, "repeat");
    return noisePattern;
  }

  // --- sticker shapes (drawn with a white "die-cut" outline)
  function sticker(ctx, x, y, rot, scale, draw, fill, outline = "#ffffff") {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    draw(ctx);
    ctx.lineJoin = "round";
    ctx.strokeStyle = outline;
    ctx.lineWidth = 7;
    ctx.shadowColor = "rgba(0,0,0,.25)";
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.stroke();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
  }
  const heart = (c) => {
    c.beginPath();
    c.moveTo(0, 12);
    c.bezierCurveTo(-26, -6, -14, -26, 0, -12);
    c.bezierCurveTo(14, -26, 26, -6, 0, 12);
    c.closePath();
  };
  const star5 = (c) => {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 9 : 20, a = (Math.PI / 5) * i - Math.PI / 2;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.closePath();
  };
  const sparkle = (c) => {
    c.beginPath();
    c.moveTo(0, -20);
    c.quadraticCurveTo(3, -3, 20, 0);
    c.quadraticCurveTo(3, 3, 0, 20);
    c.quadraticCurveTo(-3, 3, -20, 0);
    c.quadraticCurveTo(-3, -3, 0, -20);
    c.closePath();
  };

  function handText(ctx, text, x, y, rot, color, outline) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.font = '700 40px "Caveat", cursive';
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = 8;
    ctx.strokeStyle = outline;
    ctx.shadowColor = "rgba(0,0,0,.25)";
    ctx.shadowBlur = 6;
    ctx.strokeText(text, 0, 0);
    ctx.shadowColor = "transparent";
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  function drawStickers(ctx, t, L) {
    const { pad, hw, hh, gap, W } = L;
    const rowY = (i) => pad + i * (hh + gap);
    const outline = t === THEMES.midnight ? "#2a2a2a" : "#ffffff";
    sticker(ctx, W - pad - 6, rowY(0) + 10, 0.25, 1.5, heart, t.sticker, outline);
    sticker(ctx, pad + 8, rowY(1) + hh - 6, -0.2, 1.2, star5, t.sticker2, outline);
    sticker(ctx, pad + hw, rowY(1) + 30, 0, 0.9, sparkle, t.sticker2, outline);
    handText(ctx, "miss u", pad + hw, rowY(2) + hh + gap / 2 + 12, -0.08, t.sticker, outline);
    sticker(ctx, W - pad - 18, rowY(3) + hh - 18, 0.1, 1.1, sparkle, t.sticker, outline);
    sticker(ctx, pad + 30, rowY(3) + 26, -0.3, 0.9, heart, t.sticker2, outline);
  }

  async function renderStrip(a, b) {
    if (document.fonts) {
      await Promise.all([
        document.fonts.load('800 34px "Barlow Condensed"'),
        document.fonts.load('700 40px "Caveat"'),
        document.fonts.load('500 15px "Inter"'),
      ]).catch(() => {});
    }
    const t = THEMES[state.theme];
    const pad = 28, hw = 260, hh = 312, gap = 18, foot = 92;
    const W = pad * 2 + hw * 2;
    const H = pad + POSES * hh + (POSES - 1) * gap + foot;
    const L = { pad, hw, hh, gap, W, H };
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d");

    // paper with rounded corners
    roundRect(ctx, 0, 0, W, H, 14);
    ctx.clip();
    ctx.fillStyle = t.paper;
    ctx.fillRect(0, 0, W, H);

    // photos
    for (let i = 0; i < POSES; i++) {
      const y = pad + i * (hh + gap);
      ctx.save();
      roundRect(ctx, pad, y, hw * 2, hh, 6);
      ctx.clip();
      ctx.fillStyle = t.frame;
      ctx.fillRect(pad, y, hw * 2, hh);
      for (const [j, list] of [[0, a], [1, b]]) {
        if (list && list[i]) {
          try { ctx.drawImage(await loadImg(list[i]), pad + j * hw, y, hw, hh); } catch { /* leave dark */ }
        }
      }
      // soft inner shadow so photos sit "in" the paper
      const sh = ctx.createLinearGradient(0, y, 0, y + 14);
      sh.addColorStop(0, "rgba(0,0,0,.25)");
      sh.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sh;
      ctx.fillRect(pad, y, hw * 2, 14);
      ctx.restore();
    }

    // paper grain over everything
    ctx.save();
    ctx.globalAlpha = t.grain;
    ctx.globalCompositeOperation = "overlay";
    ctx.fillStyle = grainPattern(ctx);
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    if (state.stickers) drawStickers(ctx, t, L);

    // footer: caption (cities) + date
    const fy = H - foot + 40;
    const cap = caption().toUpperCase();
    let size = 36;
    ctx.font = `800 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    while (ctx.measureText(cap).width > W - pad * 2 - 150 && size > 18) {
      size -= 2;
      ctx.font = `800 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    }
    ctx.fillStyle = t.ink;
    ctx.textAlign = "left";
    ctx.fillText(cap, pad, fy);
    ctx.font = '700 20px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.textAlign = "right";
    ctx.fillText(today().toUpperCase(), W - pad, fy);
    ctx.textAlign = "left";
    ctx.fillStyle = t.muted;
    ctx.font = '500 15px "Inter", system-ui, sans-serif';
    ctx.fillText("4 poses · 1 song · 2 cities", pad, fy + 28);
    ctx.textAlign = "right";
    ctx.fillText(`${FILTERS[state.filter].label} film`, W - pad, fy + 28);
    return c;
  }

  let shareFile = null;
  let blobUrl = null;
  let dataUrl = "";

  // Phones and in-app browsers (WhatsApp, Instagram, Facebook...) often ignore
  // <a download>, so saving goes: share sheet -> normal download -> hold-to-save view.
  const IN_APP = /FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|TikTok|musical_ly|; wv\)/i.test(navigator.userAgent);
  const TOUCH = matchMedia("(pointer: coarse)").matches;

  async function paintFinal() {
    const canvas = await renderStrip(state.final.a, state.final.b);
    dataUrl = canvas.toDataURL("image/png");
    el.finalImg.src = dataUrl;
    const blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = blob ? URL.createObjectURL(blob) : null;
    el.downloadBtn.href = blobUrl || dataUrl;
    shareFile = null;
    el.shareBtn.hidden = true;
    if (blob) {
      const file = new File([blob], "other-half-strip.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        shareFile = file;
        el.shareBtn.hidden = TOUCH;   // on phones the Save button already opens the share sheet
      }
    }
  }

  function openViewer() {
    el.viewerImg.src = dataUrl;
    el.viewerHint.textContent = IN_APP
      ? "Press and hold the strip, then tap Save image. If that doesn't work, open this page in Chrome or Safari (menu ⋮ or ⋯ → Open in browser)."
      : "Press and hold the strip (or right-click it), then choose Save image.";
    if (typeof el.viewer.showModal === "function") el.viewer.showModal();
    else el.viewer.setAttribute("open", "");
    el.viewerClose.focus();
  }

  function closeViewer() {
    if (typeof el.viewer.close === "function") el.viewer.close();
    else el.viewer.removeAttribute("open");
  }

  async function saveStrip(e) {
    if (TOUCH && shareFile) {
      e.preventDefault();
      try {
        await navigator.share({ files: [shareFile], title: "Our photo strip" });
      } catch (err) {
        if (err && err.name !== "AbortError") openViewer();
      }
      return;
    }
    if (IN_APP || TOUCH) {
      e.preventDefault();
      openViewer();
    }
    // desktop: let the normal download happen
  }

  function setLamp(mode) {
    el.lamp.classList.toggle("ready", mode === "ready");
    el.lampText.textContent = mode === "ready" ? "ready" : "printing";
  }

  function buildFinishControls() {
    const group = chipGroup("", THEMES, state.theme, async (k) => {
      state.theme = k;
      await paintFinal();
      if (MOTION) G.fromTo(el.finalImg, { opacity: .3, y: -6 }, { opacity: 1, y: 0, duration: .45, ease: "power2.out" });
    });
    el.themeChips.replaceWith(group.querySelector(".chips"));
    el.themeChips = document.querySelector(".finish .chips");
    el.themeChips.setAttribute("aria-label", "Strip paper");
    el.stickerToggle.checked = state.stickers;
    el.stickerToggle.onchange = async () => {
      state.stickers = el.stickerToggle.checked;
      await paintFinal();
      if (MOTION) G.fromTo(el.finalImg, { rotate: -1 }, { rotate: 0, duration: .5, ease: "elastic.out(1, .4)" });
    };
    el.shareBtn.onclick = () => {
      if (shareFile) navigator.share({ files: [shareFile], title: "Our photo strip" }).catch(() => {});
    };
    el.downloadBtn.onclick = saveStrip;
    el.viewLink.onclick = openViewer;
    // <dialog> closes itself on Escape; also close on the button or a tap outside the strip
    el.viewerClose.onclick = closeViewer;
    el.viewer.onclick = (e) => { if (e.target === el.viewer) closeViewer(); };
  }

  function revealFinish() {
    setLamp("ready");
    el.finish.classList.add("show");
    if (MOTION) G.from(".finish > *", { y: 16, opacity: 0, duration: .5, stagger: .06, ease: "power2.out" });
  }

  async function showPrinter(a, b) {
    clearInterval(state.pollTimer);
    state.final = { a, b };
    await paintFinal();
    buildFinishControls();

    el.booth.hidden = true;
    el.printer.hidden = false;
    window.scrollTo(0, 0);
    setLamp("printing");
    el.finish.classList.remove("show");

    const so = el.stripOut;
    if (!MOTION) {
      so.classList.remove("printing");
      void so.offsetWidth;
      so.classList.add("printing");
      setTimeout(revealFinish, REDUCED ? 0 : 5800);
      return;
    }

    G.from(el.cabinet, { y: 40, opacity: 0, duration: .7, ease: "power3.out" });
    // Take over the CSS starting offset so GSAP's yPercent is the only one applied.
    so.classList.remove("printing");
    G.set(so, { x: 0, y: 0, yPercent: -102, rotation: 0 });
    const tl = G.timeline({ delay: .9, onComplete: revealFinish });
    [-78, -52, -26].forEach((y) => {
      tl.call(() => whir(true));
      tl.to(so, { yPercent: y, duration: .95, ease: "none" });
      tl.call(() => whir(false));
      tl.to(so, { x: 1, duration: .05, repeat: 3, yoyo: true });   // motor judder
      tl.to({}, { duration: .3 });
    });
    tl.call(() => whir(true));
    tl.to(so, { yPercent: 0, duration: .8, ease: "none" });
    tl.call(() => { whir(false); clunk(); });
    tl.to(so, { yPercent: 3, rotation: -2, duration: .6, ease: "bounce.out" });
    tl.to(el.cabinet, { x: 3, duration: .05, repeat: 5, yoyo: true, ease: "none" }, "<");
    tl.set(el.cabinet, { x: 0 });
  }

  // ================================================================ start up
  async function hasServer() {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 2500);
      const res = await fetch(api("api/health"), { signal: ctrl.signal, cache: "no-store" });
      clearTimeout(t);
      if (!res.ok) return false;
      const j = await res.json();
      return j && j.ok === true;
    } catch {
      return false;
    }
  }

  function linkFromHash() {
    if (!location.hash.startsWith("#a=")) return null;
    const params = new URLSearchParams(location.hash.slice(1));
    const raw = params.get("a") || "";
    if (!/^[A-Za-z0-9_\-=.]+$/.test(raw)) return null;
    const parts = raw.split(".");
    if (parts.length !== POSES) return null;
    const f = params.get("f");
    return {
      photos: parts.map((p) => "data:image/jpeg;base64," + p.replace(/-/g, "+").replace(/_/g, "/")),
      filter: FILTERS[f] ? f : "bw",
      city: cleanCity(params.get("c") || ""),
    };
  }

  async function init() {
    buildTicker();
    buildBulbs();
    buildStrip();
    openCurtain();
    introMotion();

    const sid = new URLSearchParams(location.search).get("s");
    const fromHash = linkFromHash();

    if (fromHash) {
      state.role = "b";
      state.other = fromHash.photos;
      state.filter = fromHash.filter;
      state.cityA = fromHash.city;
      labelHalves();
      updateCaption();
      fromHash.photos.forEach((p, i) => setPhoto(i, "a", p));
      screenIntro();
      return;
    }

    setLyric("", "");
    state.mode = (await Store.detect()) === "static" ? "static" : "server";

    if (sid) {
      if (state.mode !== "server") {
        screenError("This short link needs the booth database, which isn't connected. Check SUPABASE_URL and SUPABASE_KEY in config.js.");
        return;
      }
      let s;
      try {
        s = await Store.get(sid);
      } catch (err) {
        screenError(err.message);
        return;
      }
      state.sid = sid;
      state.filter = FILTERS[s.filter] ? s.filter : "bw";
      state.cityA = s.cityA || "";
      state.cityB = s.cityB || "";
      if (s.b) {
        await showPrinter(s.a, s.b);
        return;
      }
      const own = localStorage.getItem(`otherhalf:own:${sid}`);
      state.role = own ? "a" : "b";
      labelHalves();
      updateCaption();
      s.a.forEach((p, i) => setPhoto(i, "a", p));
      if (own) {
        screenShare(`${pageBase()}?s=${sid}`);
        startPolling();
      } else {
        state.other = s.a;
        screenIntro();
      }
      return;
    }

    state.role = "a";
    labelHalves();
    screenIntro();
  }

  void init();   // init shows its own errors on screen
})();
