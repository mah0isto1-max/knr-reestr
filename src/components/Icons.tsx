import type { MarkerCategory, VehicleType } from '@/types/database';

/**
 * Главный логотип КНР — минималистичная открытая белая картонная коробка
 */
export function KnrBoxLogo({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="КНР"
    >
      {/* Left open flap */}
      <path
        d="M5.5 10.5L2.2 6.8L10.6 4.2L14 7.6L5.5 10.5Z"
        fill="currentColor"
        fillOpacity="0.92"
      />
      {/* Right open flap */}
      <path
        d="M22.5 10.5L25.8 6.8L17.4 4.2L14 7.6L22.5 10.5Z"
        fill="currentColor"
        fillOpacity="0.72"
      />
      {/* Inner dark opening */}
      <path
        d="M5.5 10.5L14 7.6L22.5 10.5L14 13.4L5.5 10.5Z"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Left front wall */}
      <path
        d="M5.5 10.5V19.6L14 23.2V13.4L5.5 10.5Z"
        fill="currentColor"
        fillOpacity="0.95"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Right front wall */}
      <path
        d="M22.5 10.5V19.6L14 23.2V13.4L22.5 10.5Z"
        fill="currentColor"
        fillOpacity="0.58"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Raw SVG paths for custom vector tactical marker icons (reused in both React UI and Leaflet hex tokens)
 */
export function getMarkerSvgInner(category: MarkerCategory, color = 'currentColor'): string {
  switch (category) {
    case 'hq':
      // Штаб: чёткая командная звезда с внутренней заливкой
      return `
        <polygon points="12,2.2 14.9,8.3 21.6,9.2 16.7,13.9 17.9,20.6 12,17.4 6.1,20.6 7.3,13.9 2.4,9.2 9.1,8.3" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="12" cy="12.2" r="2.1" fill="${color}"/>
      `;
    case 'base':
      // База: укреплённая крепость с зубцами и воротами
      return `
        <path d="M4 20V8h3v2.5h3V8h4v2.5h3V8h3v12H4z" fill="${color}" fill-opacity="0.2" stroke="${color}" stroke-width="1.9" stroke-linejoin="round"/>
        <path d="M9.5 20v-5a2.5 2.5 0 0 1 5 0v5" fill="${color}" fill-opacity="0.35" stroke="${color}" stroke-width="1.8"/>
        <path d="M12 8V3.5l4 1.5-4 1.5" fill="${color}" stroke="${color}" stroke-width="1.6" stroke-linejoin="round"/>
      `;
    case 'bz':
      // Боевая задача: тактический прицел с перекрестием
      return `
        <circle cx="12" cy="12" r="7.5" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-width="2"/>
        <circle cx="12" cy="12" r="2.6" fill="${color}"/>
        <line x1="12" y1="2" x2="12" y2="6.5" stroke="${color}" stroke-width="2.1" stroke-linecap="round"/>
        <line x1="12" y1="17.5" x2="12" y2="22" stroke="${color}" stroke-width="2.1" stroke-linecap="round"/>
        <line x1="2" y1="12" x2="6.5" y2="12" stroke="${color}" stroke-width="2.1" stroke-linecap="round"/>
        <line x1="17.5" y1="12" x2="22" y2="12" stroke="${color}" stroke-width="2.1" stroke-linecap="round"/>
      `;
    case 'enemy':
      // Противник: боевой треугольник опасности с восклицательным знаком
      return `
        <path d="M12 3L21.2 19.5H2.8L12 3Z" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
        <line x1="12" y1="9" x2="12" y2="13.8" stroke="${color}" stroke-width="2.3" stroke-linecap="round"/>
        <circle cx="12" cy="16.8" r="1.2" fill="${color}"/>
      `;
    case 'aa':
      // ПВО: радар и зенитная установка с дугами сканирования
      return `
        <path d="M4.5 19.5h15" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
        <path d="M7.5 19.5L12 11.5l4.5 8" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="1.9" stroke-linejoin="round"/>
        <line x1="12" y1="11.5" x2="18.5" y2="5" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>
        <path d="M9.5 5.2a7.5 7.5 0 0 1 9.3 9.3" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>
        <path d="M11.5 8.2a4.3 4.3 0 0 1 4.5 4.5" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round"/>
      `;
    case 'recon':
      // Разведка: тактический глаз / оптика с сеткой
      return `
        <path d="M2.5 12s3.8-6.5 9.5-6.5S21.5 12 21.5 12s-3.8 6.5-9.5 6.5S2.5 12 2.5 12z" fill="${color}" fill-opacity="0.18" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="12" cy="12" r="3.4" fill="${color}" fill-opacity="0.3" stroke="${color}" stroke-width="1.9"/>
        <circle cx="12" cy="12" r="1.3" fill="${color}"/>
      `;
    case 'airfield':
      // Аэродром: выразительный силуэт истребителя сверху
      return `
        <path d="M12 2.5L13.8 8.5L21 12.8V15L13.8 13.2L13.4 18.2L16.2 20V21.5L12 20.3L7.8 21.5V20L10.6 18.2L10.2 13.2L3 15V12.8L10.2 8.5L12 2.5Z" fill="${color}" fill-opacity="0.28" stroke="${color}" stroke-width="1.7" stroke-linejoin="round"/>
      `;
    case 'resource':
      // Ресурсы: капля нефти / кристалл с бликом
      return `
        <path d="M12 2.5C12 2.5 5.5 9.8 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 9.8 12 2.5 12 2.5z" fill="${color}" fill-opacity="0.24" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
        <path d="M9.2 14.8a2.8 2.8 0 0 0 2.8 2.8" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round"/>
      `;
    default:
      // Прочее: тактический ромб-маяк
      return `
        <polygon points="12,3 21,12 12,21 3,12" fill="${color}" fill-opacity="0.2" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="12" cy="12" r="2.5" fill="${color}"/>
      `;
  }
}

export function getMarkerSvgMarkup(
  category: MarkerCategory,
  size = 16,
  color = 'currentColor'
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" style="display:block;flex-shrink:0;">${getMarkerSvgInner(
    category,
    color
  )}</svg>`;
}

export function MarkerCategoryIcon({
  category,
  className = 'w-4 h-4',
}: {
  category: MarkerCategory;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center justify-center ${className}`}
      dangerouslySetInnerHTML={{ __html: getMarkerSvgMarkup(category, 16) }}
    />
  );
}

/**
 * Custom monochrome vector icons for Vehicle Types
 */
export function VehicleTypeIcon({
  type,
  className = 'w-5 h-5',
}: {
  type: VehicleType;
  className?: string;
}) {
  switch (type) {
    case 'ground':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
        >
          <path d="M8 10h7l2 3H6l2-3z" />
          <line x1="15" y1="11" x2="22" y2="10" />
          <rect x="3" y="13" width="18" height="5" rx="2.5" />
          <circle cx="6.5" cy="15.5" r="0.8" fill="currentColor" />
          <circle cx="10.2" cy="15.5" r="0.8" fill="currentColor" />
          <circle cx="13.8" cy="15.5" r="0.8" fill="currentColor" />
          <circle cx="17.5" cy="15.5" r="0.8" fill="currentColor" />
        </svg>
      );
    case 'air':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
        >
          <path d="M12 2.5v19" />
          <path d="M12 7.5l9 5.5v2l-9-2.8L3 15v-2l9-5.5z" />
          <path d="M8.5 19.5L12 18l3.5 1.5" />
        </svg>
      );
    case 'sea':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
        >
          <path d="M3 15l2 4h14l2-4H3z" />
          <path d="M7 15V9h10v6" />
          <path d="M10 9V6h4v3" />
          <path d="M2 21c2-1 4-1 6 0s4 1 6 0 4-1 6 0" />
        </svg>
      );
    case 'rail':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
        >
          <rect x="4" y="6" width="16" height="10" rx="2" />
          <line x1="4" y1="11" x2="20" y2="11" />
          <circle cx="8" cy="18.5" r="1.5" />
          <circle cx="16" cy="18.5" r="1.5" />
          <line x1="2" y1="21" x2="22" y2="21" />
        </svg>
      );
  }
}
