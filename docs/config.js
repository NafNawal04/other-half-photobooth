// Edit this file to customise your booth.
window.BOOTH_CONFIG = {
  // Leave empty when the FastAPI server hosts the site (or on GitHub Pages
  // with no server). If you host main.py somewhere else (e.g. Render) and the
  // site on GitHub Pages, put the server address here, e.g.
  // "https://other-half-photobooth.onrender.com/"
  API_BASE: "",

  // Optional song. Put an mp3 you have the rights to in docs/assets/ and set
  // src to "assets/your-song.mp3". `start` is the second to start playing from.
  song: { src: "", start: 0 },

  // One line per pose, shown on the right while the camera counts down.
  // If you add a song, you can swap these for your own lyrics.
  lines: [
    { text: "Say hi from your side of the map", hint: "wave at the camera" },
    { text: "Make half a heart", hint: "hands toward the middle, they'll finish it" },
    { text: "Pretend you're not crying", hint: "dramatic face please" },
    { text: "Point at the one you miss", hint: "point toward the middle" },
  ],
};
