// Coordinates follow the 1254 × 1254 illustration. Both crops share the same sky.
export function OutpostScene() {
  return (
    <div className="scene-crop" aria-hidden="true">
      <div className="scene-art">
        <svg viewBox="0 0 1254 1254" focusable="false">
          <g className="flight" fill="#182033" shapeRendering="crispEdges">
            {[
              [0, 0, 1],
              [-38, -16, 0.78],
              [-57, 15, 0.88],
              [-93, 22, 0.62],
              [-75, -29, 0.6],
            ].map(([x, y, size], i) => (
              <g key={i} transform={`translate(${x} ${y}) scale(${size})`}>
                <path d="M-6 0h4v-2h8v2h3v2H-4V1h-2Z" />
                <path
                  className="wings"
                  style={{ animationDelay: `-${i * 0.32}s` }}
                  d="M-1 1v-4h-3v-3h-5v-2h-5v-2h8v2h5v3h3v2h2v-3h4v-2h6v2h-4v2H7v3H4v2Z"
                />
              </g>
            ))}
          </g>
          <g className="beacons">
            <circle cx="861" cy="32" r="5" />
            <circle cx="917" cy="166" r="4" />
            <circle cx="555" cy="242" r="4" />
          </g>
          <g className="glints" fill="#fff1c0">
            <path d="M120 782h18v3h-18zM171 799h11v3h-11zM119 827h24v3h-24z" />
            <path d="M163 778h16v3h-16zM125 808h21v3h-21zM136 844h13v2h-13z" />
          </g>
        </svg>
        <div className="sun-halo" />
      </div>
    </div>
  );
}
