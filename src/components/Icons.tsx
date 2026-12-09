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
 * Raw SVG paths for custom vector tactical marker icons (reused in both React UI and Leaflet pins)
 */
export function getMarkerSvgMarkup(category: MarkerCategory, size = 14): string {
  const common = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"`;

  switch (category) {
    case 'hq':
      return `<svg ${common}><polygon points="12 2.5 14.9 8.4 21.4 9.3 16.7 13.9 17.8 20.4 12 17.3 6.2 20.4 7.3 13.9 2.6 9.3 9.1 8.4 12 2.5"/></svg>`;
    case 'base':
      return `<svg ${common}><path d="M4 21V9l4-4h8l4 4v12"/><path d="M4 21h16"/><path d="M9 21v-6h6v6"/><path d="M12 5V2"/></svg>`;
    case 'bz':
      return `<svg ${common}><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg>`;
    case 'enemy':
      return `<svg ${common}><path d="M12 3L21 19H3L12 3Z"/><line x1="12" y1="9" x2="12" y2="13.5"/><circle cx="12" cy="16.5" r="0.6" fill="currentColor"/></svg>`;
    case 'aa':
      return `<svg ${common}><path d="M5 19h14"/><path d="M8 19l4-8 4 8"/><path d="M12 11l6-6"/><path d="M9 6a7 7 0 0 1 9 9"/><path d="M11 8.5a4 4 0 0 1 4.5 4.5"/></svg>`;
    case 'recon':
      return `<svg ${common}><path d="M3 16c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M4 12h16"/><path d="M6 12V8m12 4V8M6 8h12"/></svg>`;
    case 'airfield':
      return `<svg ${common}><path d="M12 3v18"/><path d="M12 8l8 5v2l-8-2.5L4 15v-2l8-5z"/><path d="M9 19l3-1.5 3 1.5"/></svg>`;
    case 'resource':
      return `<svg ${common}><path d="M12 2.5C12 2.5 6 9.5 6 14a6 6 0 0 0 12 0c0-4.5-6-11.5-6-11.5z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/></svg>`;
    default:
      return `<svg ${common}><polygon points="12 3 21 12 12 21 3 12 12 3"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>`;
  }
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
