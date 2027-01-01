// Resolve the appearance before loading styles, including when offline.
(() => {
  const key = "norven.theme";
  const isTheme = (value) => value === "dark" || value === "light";
  const apply = (theme) => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]').content =
      theme === "light" ? "#ffffff" : "#171716";
  };
  let initial = window.eloDesktop?.theme;
  if (!isTheme(initial)) {
    try {
      initial = localStorage.getItem(key);
    } catch {}
  }
  apply(isTheme(initial) ? initial : "dark");
  // A cor de destaque independe do modo claro/escuro. Aplique antes do React.
  const paletteKey = "norven.palette";
  function applyPalette(value) {
    document.documentElement.dataset.palette = ["blue", "lilac"].includes(value) ? value : "yellow";
    window.dispatchEvent(new Event("norven-palette-change"));
  }
  let palette = window.eloDesktop?.palette;
  if (!palette) {
    try { palette = localStorage.getItem(paletteKey); } catch {}
  }
  applyPalette(palette);
  const eventName = "norven-theme-change";
  function notify(value) {
    apply(value);
    window.dispatchEvent(new CustomEvent(eventName, { detail: value }));
  }
  window.norvenAppearance = {
    async setPalette(value) {
      if (!["yellow", "lilac", "blue"].includes(value)) return;
      applyPalette(value);
      if (window.eloDesktop?.setPalette) return window.eloDesktop.setPalette(value);
      localStorage.setItem(paletteKey, value);
    },
    async set(theme) {
      if (!isTheme(theme)) return;
      notify(theme);
      // Electron starts a new loopback port per session. Store its choice in userData.
      if (window.eloDesktop?.setTheme) return window.eloDesktop.setTheme(theme);
      localStorage.setItem(key, theme);
    },
    subscribe(onChange) {
      const change = (event) => onChange(event.detail);
      window.addEventListener(eventName, change);
      return () => window.removeEventListener(eventName, change);
    },
  };
  window.addEventListener("storage", (event) => {
    if (!window.eloDesktop?.setPalette && event.key === paletteKey) applyPalette(event.newValue);
    if (!window.eloDesktop?.setTheme && event.key === key) {
      notify(event.newValue === "light" ? "light" : "dark");
    }
  });
})();
