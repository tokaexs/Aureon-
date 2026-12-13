import { memo } from 'react';
import { motion } from 'framer-motion';
import type { MapTopology } from '@/utils/lyricDirector';

const ROUTE_WAYPOINTS: Record<MapTopology, ReadonlyArray<readonly [number, number]>> = {
  'coastal-bay': [
    [130, 360],
    [255, 292],
    [390, 232],
    [520, 178],
    [655, 130],
  ],
  'city-grid': [
    [155, 360],
    [315, 360],
    [315, 225],
    [515, 225],
    [515, 130],
  ],
  'roundabout-paris': [
    [140, 290],
    [290, 250],
    [400, 198],
    [505, 178],
    [645, 152],
  ],
  'alpine-switchback': [
    [150, 385],
    [350, 345],
    [255, 260],
    [525, 220],
    [420, 145],
    [625, 115],
  ],
  'desert-canyon': [
    [120, 355],
    [295, 295],
    [475, 235],
    [605, 195],
    [655, 135],
  ],
  'island-bridges': [
    [135, 330],
    [265, 278],
    [410, 238],
    [545, 195],
    [655, 145],
  ],
};

function buildSvgPath(points: ReadonlyArray<readonly [number, number]>): string {
  return points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`).join(' ');
}

export function getRoutePointForTopology(
  topology: MapTopology,
  progress: number
): { xPercent: number; yPercent: number } {
  const pts = ROUTE_WAYPOINTS[topology] ?? ROUTE_WAYPOINTS['roundabout-paris'];
  const clamped = Math.min(1, Math.max(0, progress));

  const segLens: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dy);
    segLens.push(len);
    totalLen += len;
  }

  let target = clamped * totalLen;
  for (let i = 0; i < segLens.length; i++) {
    const seg = segLens[i];
    if (target <= seg || i === segLens.length - 1) {
      const t = seg > 0 ? Math.min(1, target / seg) : 0;
      const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t;
      const y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
      return { xPercent: (x / 800) * 100, yPercent: (y / 500) * 100 };
    }
    target -= seg;
  }

  const last = pts[pts.length - 1];
  return { xPercent: (last[0] / 800) * 100, yPercent: (last[1] / 500) * 100 };
}

export function getDestinationPointForTopology(
  topology: MapTopology
): { xPercent: number; yPercent: number } {
  const pts = ROUTE_WAYPOINTS[topology] ?? ROUTE_WAYPOINTS['roundabout-paris'];
  const last = pts[pts.length - 1];
  return { xPercent: (last[0] / 800) * 100, yPercent: (last[1] / 500) * 100 };
}

interface MapTopologySvgProps {
  topology: MapTopology;
  bgColor: string;
  featureColor: string;
  roadColor: string;
  secondaryRoadColor?: string;
  routeColor: string;
  routeProgress?: number;
  variant?: 'daylight' | 'dark-gps' | 'transit-mini';
  reducedMotion?: boolean;
  className?: string;
}

export const MapTopologySvg = memo(function MapTopologySvg({
  topology,
  bgColor,
  featureColor,
  roadColor,
  secondaryRoadColor,
  routeColor,
  routeProgress = 1,
  variant = 'daylight',
  reducedMotion = false,
  className = '',
}: MapTopologySvgProps) {
  const pts = ROUTE_WAYPOINTS[topology] ?? ROUTE_WAYPOINTS['roundabout-paris'];
  const routeD = buildSvgPath(pts);
  const subRoad = secondaryRoadColor || roadColor;
  const strokeScale = variant === 'transit-mini' ? 0.68 : 1;

  return (
    <svg
      viewBox="0 0 800 500"
      className={className}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <rect width="800" height="500" fill={bgColor} />

      {topology === 'coastal-bay' && (
        <g>
          {/* Sweeping ocean shoreline & harbor bay */}
          <path d="M 0 0 L 800 0 L 800 185 Q 590 225 460 155 Q 290 75 0 190 Z" fill={featureColor} />
          <path d="M 48 345 Q 195 310 290 420 L 245 500 L 0 500 Z" fill={featureColor} opacity="0.55" />
          {/* Coastal boulevard & diagonal harbor bridges */}
          <g fill="none" stroke={subRoad} strokeWidth={12 * strokeScale} strokeLinecap="round">
            <path d="M 0 235 Q 320 140 800 225" />
            <path d="M 270 0 L 420 500" />
            <path d="M 555 0 L 495 500" />
          </g>
          <path
            d="M 0 405 Q 320 260 800 110"
            fill="none"
            stroke={roadColor}
            strokeWidth={22 * strokeScale}
            strokeLinecap="round"
          />
        </g>
      )}

      {topology === 'city-grid' && (
        <g>
          {/* Central park & civic blocks */}
          <rect x="335" y="110" width="160" height="100" rx="14" fill={featureColor} />
          <rect x="65" y="250" width="120" height="90" rx="10" fill={featureColor} opacity="0.65" />
          {/* Dense Manhattan avenue grid */}
          <g fill="none" stroke={subRoad} strokeWidth={10 * strokeScale}>
            <path d="M 0 95 L 800 95" />
            <path d="M 0 225 L 800 225" />
            <path d="M 0 360 L 800 360" />
            <path d="M 155 0 L 155 500" />
            <path d="M 315 0 L 315 500" />
            <path d="M 515 0 L 515 500" />
            <path d="M 675 0 L 675 500" />
          </g>
          <g fill="none" stroke={roadColor} strokeWidth={18 * strokeScale}>
            <path d="M 0 225 L 800 225" />
            <path d="M 315 0 L 315 500" />
            <path d="M 515 0 L 515 500" />
          </g>
        </g>
      )}

      {topology === 'roundabout-paris' && (
        <g>
          <path d="M 35 315 Q 175 280 265 405 L 210 500 L 0 500 Z" fill={featureColor} />
          <path d="M 540 35 Q 685 25 775 160 L 725 270 Q 595 215 540 130 Z" fill={featureColor} />
          {/* Grand radial boulevard star */}
          <g fill="none" stroke={subRoad} strokeWidth={14 * strokeScale}>
            <path d="M 0 315 L 800 120" />
            <path d="M 145 0 L 645 500" />
            <path d="M 535 0 L 285 500" />
            <path d="M 0 155 L 800 315" />
          </g>
          {/* Double circular roundabout */}
          <circle cx="400" cy="216" r="56" fill={bgColor} stroke={roadColor} strokeWidth={20 * strokeScale} />
          <circle cx="400" cy="216" r="22" fill={featureColor} />
        </g>
      )}

      {topology === 'alpine-switchback' && (
        <g>
          {/* Topographic elevation contour rings */}
          <g fill="none" stroke={featureColor} strokeWidth="2.5" opacity="0.85">
            <ellipse cx="420" cy="240" rx="340" ry="190" />
            <ellipse cx="440" cy="230" rx="250" ry="135" />
            <ellipse cx="460" cy="215" rx="160" ry="85" />
            <ellipse cx="480" cy="205" rx="80" ry="42" />
          </g>
          <path d="M 590 40 L 740 165 L 650 220 L 520 110 Z" fill={featureColor} opacity="0.65" />
          {/* Winding mountain switchbacks */}
          <path
            d="M 80 410 L 350 345 L 255 260 L 525 220 L 420 145 L 700 95"
            fill="none"
            stroke={roadColor}
            strokeWidth={20 * strokeScale}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </g>
      )}

      {topology === 'desert-canyon' && (
        <g>
          {/* Canyon mesa silhouettes */}
          <path d="M 50 55 L 245 45 L 295 140 L 180 185 L 30 160 Z" fill={featureColor} />
          <path d="M 480 285 L 710 265 L 770 390 L 560 445 L 440 375 Z" fill={featureColor} />
          <g fill="none" stroke={subRoad} strokeWidth={12 * strokeScale} strokeLinecap="round">
            <path d="M 0 185 Q 240 215 475 235" />
            <path d="M 380 0 L 415 500" />
          </g>
          {/* Long desert highway with sweeping exit */}
          <path
            d="M 40 385 L 605 195 Q 665 170 680 90"
            fill="none"
            stroke={roadColor}
            strokeWidth={22 * strokeScale}
            strokeLinecap="round"
          />
        </g>
      )}

      {topology === 'island-bridges' && (
        <g>
          {/* Winding river channel */}
          <path
            d="M 275 0 Q 345 145 290 260 Q 245 370 325 500 L 495 500 Q 425 365 475 255 Q 525 135 455 0 Z"
            fill={featureColor}
          />
          {/* Twin island bridge crossings */}
          <g fill="none" stroke={subRoad} strokeWidth={14 * strokeScale} strokeLinecap="round">
            <path d="M 0 140 L 800 120" />
            <path d="M 0 380 L 800 355" />
          </g>
          <path
            d="M 60 365 L 410 238 L 740 115"
            fill="none"
            stroke={roadColor}
            strokeWidth={22 * strokeScale}
            strokeLinecap="round"
          />
        </g>
      )}

      {/* Active Route Polyline */}
      <motion.path
        d={routeD}
        fill="none"
        stroke={routeColor}
        strokeWidth={(variant === 'transit-mini' ? 6 : 9) * 1}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={variant === 'daylight' ? '12 9' : undefined}
        initial={{ pathLength: reducedMotion ? 1 : variant === 'dark-gps' ? 0.16 : 1 }}
        animate={{ pathLength: variant === 'dark-gps' ? Math.min(1, 0.16 + routeProgress * 0.9) : 1 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
      />

      {variant !== 'daylight' && (
        <g>
          <circle
            cx={pts[pts.length - 1][0]}
            cy={pts[pts.length - 1][1]}
            r={variant === 'transit-mini' ? 16 : 22}
            fill={routeColor}
            fillOpacity="0.24"
          />
          <circle
            cx={pts[pts.length - 1][0]}
            cy={pts[pts.length - 1][1]}
            r={variant === 'transit-mini' ? 6 : 9}
            fill={routeColor}
            stroke="#ffffff"
            strokeWidth="3"
          />
        </g>
      )}
    </svg>
  );
});
