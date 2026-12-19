export const themes = [
  { id: 'sunset', name: 'Закат' },
  { id: 'polar', name: 'Полярная ночь' },
  { id: 'taiga', name: 'Тайга' },
  { id: 'day', name: 'Светлая' },
] as const;

export const themeKey = 'knr.theme';
export const defaultTheme = themes[0].id;

// This script contains only build-time constants. Apply the palette before the first paint.
export const initTheme = `try {
  const theme = localStorage.getItem('${themeKey}');
  if (${JSON.stringify(themes.map(({ id }) => id))}.includes(theme))
    document.documentElement.dataset.theme = theme;
} catch {}`;
