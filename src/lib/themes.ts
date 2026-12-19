export const themes = [
  { id: 'sunset', name: 'Закат' },
  { id: 'polar', name: 'Полярная ночь' },
  { id: 'taiga', name: 'Тайга' },
  { id: 'amethyst', name: 'Аметист' },
  { id: 'ruby', name: 'Рубин' },
  { id: 'ocean', name: 'Океан' },
  { id: 'amber', name: 'Янтарь' },
  { id: 'graphite', name: 'Графит' },
  { id: 'day', name: 'Светлая' },
  { id: 'sakura', name: 'Сакура' },
  { id: 'sand', name: 'Песчаник' },
  { id: 'mint', name: 'Мята' },
] as const;

export const themeKey = 'knr.theme';
export const motionKey = 'knr.motion';
export const reducedMotionQuery = '(prefers-reduced-motion: reduce)';

export function motionEnabled() {
  return (
    document.documentElement.dataset.motion !== 'off' &&
    !window.matchMedia(reducedMotionQuery).matches
  );
}

export const defaultTheme = themes[0].id;

// This script contains only build-time constants. Apply the palette before the first paint.
export const initTheme = `try {
  if (localStorage.getItem('${motionKey}') === 'off') document.documentElement.dataset.motion = 'off';
  const theme = localStorage.getItem('${themeKey}');
  if (${JSON.stringify(themes.map(({ id }) => id))}.includes(theme))
    document.documentElement.dataset.theme = theme;
} catch {}`;
