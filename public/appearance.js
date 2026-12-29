// Resolve the appearance before loading styles, including when offline.
(() => {
  const key = "norven.theme";
  const isTheme = (value) => value === "dark" || value === "light";
  const apply = (theme) => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]').content =
      theme === "light" ? "#f5f7fa" : "#08090b";
  };
  let initial = window.eloDesktop?.theme;
  if (!isTheme(initial)) {
    try {
      initial = localStorage.getItem(key);
    } catch {}
  }
  apply(isTheme(initial) ? initial : "dark");
  const eventName = "norven-theme-change";
  function notify(value) {
    apply(value);
    window.dispatchEvent(new CustomEvent(eventName, { detail: value }));
  }
  window.norvenAppearance = {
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
    if (!window.eloDesktop?.setTheme && event.key === key) {
      notify(event.newValue === "light" ? "light" : "dark");
    }
  });
})();
