import { formatPercent } from "./format";

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  switch (name) {
    case "grid":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="8" height="8" rx="2" />
          <rect x="13" y="3" width="8" height="5" rx="2" />
          <rect x="13" y="10" width="8" height="11" rx="2" />
          <rect x="3" y="13" width="8" height="8" rx="2" />
        </svg>
      );
    case "bookmark":
      return (
        <svg {...common}>
          <path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-4-6 4V4.75Z" />
        </svg>
      );
    case "bookmark-filled":
      return (
        <svg {...common} fill="currentColor">
          <path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-4-6 4V4.75Z" />
        </svg>
      );
    case "compass":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="m15.7 8.3-2.1 5.3-5.3 2.1 2.1-5.3 5.3-2.1Z" />
        </svg>
      );
    case "arrow":
      return (
        <svg {...common}>
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      );
    case "mail":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m4 7 8 6 8-6" />
        </svg>
      );
    case "clock":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case "shield":
      return (
        <svg {...common}>
          <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case "spark":
      return (
        <svg {...common}>
          <path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" />
          <path d="m19 14 .9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14Z" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      );
    case "chevron-down":
      return (
        <svg {...common}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      );
    case "chevron-up":
      return (
        <svg {...common}>
          <path d="m6 15 6-6 6 6" />
        </svg>
      );
    case "close":
      return (
        <svg {...common}>
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      );
    case "download":
      return (
        <svg {...common}>
          <path d="M12 3v12m0 0-4-4m4 4 4-4" />
          <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
        </svg>
      );
    case "sun":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      );
    case "moon":
      return (
        <svg {...common}>
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79Z" />
        </svg>
      );
    case "external":
      return (
        <svg {...common}>
          <path d="M14 4h6v6M20 4l-9 9" />
          <path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" />
        </svg>
      );
    default:
      return null;
  }
}

/**
 * Minimalist inline SVG price-move sparkline.
 * Plots real closing prices when available; otherwise renders the 1D move curve.
 */

export function MoveSparkline({
  changePercent,
  points,
  width = 72,
  height = 24,
}: {
  changePercent: number;
  points?: number[];
  width?: number;
  height?: number;
}) {
  const hasRealPoints = Array.isArray(points) && points.length >= 2;
  const isPositive = hasRealPoints
    ? (points[points.length - 1] ?? 0) >= (points[0] ?? 0)
    : changePercent >= 0;
  const stroke = isPositive ? "#2f765d" : "#a85240";
  const fill = isPositive ? "rgba(47,118,93,0.12)" : "rgba(168,82,64,0.12)";

  if (hasRealPoints) {
    const minVal = Math.min(...points);
    const maxVal = Math.max(...points);
    const span = Math.max(0.0001, maxVal - minVal);
    const padX = 2;
    const padY = 3;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;
    const coords = points.map((value, idx) => {
      const x = padX + (idx / (points.length - 1)) * innerW;
      const y = padY + innerH - ((value - minVal) / span) * innerH;
      return [x, y] as const;
    });
    const lineD = coords
      .map(([x, y], idx) => `${idx === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`)
      .join(" ");
    const firstX = coords[0]?.[0] ?? padX;
    const last = coords[coords.length - 1] ?? [width - padX, height / 2];
    const areaD = `${lineD} L ${last[0].toFixed(1)} ${height - 1} L ${firstX.toFixed(1)} ${height - 1} Z`;

    return (
      <svg
        aria-label={`${points.length}-day price trend`}
        className="move-sparkline"
        height={height}
        role="img"
        viewBox={`0 0 ${width} ${height}`}
        width={width}
      >
        <path d={areaD} fill={fill} />
        <path
          d={lineD}
          fill="none"
          stroke={stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.65"
        />
        <circle cx={last[0]} cy={last[1]} fill={stroke} r="2.2" />
      </svg>
    );
  }

  const clamped = Math.max(-10, Math.min(10, changePercent));
  const midY = height / 2;
  const deltaY = (clamped / 10) * (height * 0.38);
  const startY = Math.max(3, Math.min(height - 3, midY + deltaY * 0.45));
  const endY = Math.max(3, Math.min(height - 3, midY - deltaY));
  const cp1Y = startY + (midY - startY) * 0.6;
  const cp2Y = midY + (endY - midY) * 0.35;
  const pathD = `M 2 ${startY.toFixed(1)} C ${(width * 0.32).toFixed(1)} ${cp1Y.toFixed(1)}, ${(width * 0.62).toFixed(1)} ${cp2Y.toFixed(1)}, ${(width - 4).toFixed(1)} ${endY.toFixed(1)}`;
  const areaD = `${pathD} L ${(width - 4).toFixed(1)} ${height - 1} L 2 ${height - 1} Z`;

  return (
    <svg
      aria-label={`Daily move ${formatPercent(changePercent)}`}
      className="move-sparkline"
      height={height}
      role="img"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
    >
      <line
        stroke="#e3e8e3"
        strokeDasharray="2 2"
        strokeWidth="1"
        x1="2"
        x2={width - 4}
        y1={startY}
        y2={startY}
      />
      <path d={areaD} fill={fill} />
      <path
        d={pathD}
        fill="none"
        stroke={stroke}
        strokeLinecap="round"
        strokeWidth="1.75"
      />
      <circle cx={width - 4} cy={endY} fill={stroke} r="2.2" />
    </svg>
  );
}

