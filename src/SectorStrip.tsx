import { getCompanySector } from "../server/company-names.js";
import type { StockPick } from "../server/types.js";

const SECTOR_COLORS = [
  "#2f765d",
  "#4c9477",
  "#73b297",
  "#3b6e8c",
  "#b5854b",
  "#8c7b65",
  "#6e6fa0",
  "#a85c4e",
];

export function SectorStrip({
  picks,
  activeSector,
  onSelectSector,
}: {
  picks: StockPick[];
  activeSector: string;
  onSelectSector: (sector: string) => void;
}) {
  if (picks.length === 0) return null;

  const counts = new Map<string, number>();
  for (const pick of picks) {
    const sector = pick.sector ?? getCompanySector(pick.ticker);
    counts.set(sector, (counts.get(sector) ?? 0) + 1);
  }

  const total = picks.length;
  const segments = [...counts.entries()]
    .map(([sector, count], idx) => ({
      sector,
      count,
      percent: Math.round((count / total) * 100),
      color: SECTOR_COLORS[idx % SECTOR_COLORS.length] ?? "#2f765d",
    }))
    .sort((a, b) => b.count - a.count || a.sector.localeCompare(b.sector));

  return (
    <div className="sector-strip-card" aria-label="Sector concentration">
      <div className="sector-strip-head">
        <span>Sector concentration</span>
        {activeSector !== "all" && (
          <button
            className="sector-reset-btn"
            onClick={() => onSelectSector("all")}
            type="button"
          >
            Clear filter
          </button>
        )}
      </div>
      <div className="sector-bar" role="img" aria-label={segments.map((s) => `${s.sector} ${s.percent}%`).join(", ")}>
        {segments.map((seg) => (
          <button
            className={`sector-seg ${activeSector === seg.sector ? "active" : ""}`}
            key={seg.sector}
            onClick={() =>
              onSelectSector(activeSector === seg.sector ? "all" : seg.sector)
            }
            style={{ width: `${(seg.count / total) * 100}%`, background: seg.color }}
            title={`${seg.sector}: ${seg.count} pick${seg.count === 1 ? "" : "s"} (${seg.percent}%) — click to filter`}
            type="button"
          />
        ))}
      </div>
      <div className="sector-legend">
        {segments.map((seg) => (
          <button
            className={`sector-legend-item ${activeSector === seg.sector ? "active" : ""}`}
            key={seg.sector}
            onClick={() =>
              onSelectSector(activeSector === seg.sector ? "all" : seg.sector)
            }
            type="button"
          >
            <i style={{ background: seg.color }} />
            <span>{seg.sector}</span>
            <strong>{seg.percent}%</strong>
          </button>
        ))}
      </div>
    </div>
  );
}
