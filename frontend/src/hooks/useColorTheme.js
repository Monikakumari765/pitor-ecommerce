import { useEffect, useRef, useState } from 'react';

const themeStorageKey = 'pitor-theme';
const colorSchemeQuery = '(prefers-color-scheme: dark)';

function savedTheme() {
  try {
    const value = localStorage.getItem(themeStorageKey);
    if (value === 'light' || value === 'dark') return value;
  } catch {
    // The theme can still be changed for this session.
  }
  return null;
}

export function useColorTheme() {
  const [theme, setTheme] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const preference = useRef(null);

  useEffect(() => {
    const system = window.matchMedia(colorSchemeQuery);
    const followSystem = () => setTheme(preference.current ?? (system.matches ? 'dark' : 'light'));
    const syncPreference = () => {
      preference.current = savedTheme();
      followSystem();
    };
    const handleStorage = (event) => {
      if (event.key === themeStorageKey || event.key === null) syncPreference();
    };
    syncPreference();
    system.addEventListener('change', followSystem);
    window.addEventListener('storage', handleStorage);
    return () => {
      system.removeEventListener('change', followSystem);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    preference.current = next;
    try {
      localStorage.setItem(themeStorageKey, next);
    } catch {
      // Keep the override in memory when browser storage is unavailable.
    }
    setTheme(next);
  }

  return { isDark: theme === 'dark', toggleTheme };
}
