const gameTheme = (() => {
  const root = document.documentElement;
  const key = 'component-wordle-theme';
  try {
    root.classList.toggle('dark', localStorage.getItem(key) === 'dark');
  } catch (_) {}

  return {
    toggle() {
      const dark = root.classList.toggle('dark');
      try {
        localStorage.setItem(key, dark ? 'dark' : 'light');
      } catch (_) {}
    },
  };
})();
