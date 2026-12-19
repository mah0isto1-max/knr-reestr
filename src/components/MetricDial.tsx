export function MetricDial({ percent }: { percent?: number }) {
  if (percent === undefined) {
    return (
      <span className="metric-radar" aria-hidden="true">
        <span />
      </span>
    );
  }
  const value = Math.min(100, Math.max(0, percent));
  return (
    <svg className="metric-dial" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <circle cx="24" cy="24" r="20" stroke="currentColor" strokeOpacity=".15" strokeWidth="4" />
      {value > 0 && (
        <circle
          cx="24"
          cy="24"
          r="20"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          transform="rotate(-90 24 24)"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={100 - value}
        />
      )}
      <circle
        cx="24"
        cy="24"
        r="12"
        stroke="currentColor"
        strokeOpacity=".55"
        pathLength="48"
        strokeDasharray="1 3"
        strokeWidth="3"
      />
    </svg>
  );
}
