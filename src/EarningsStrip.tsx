import { useEffect, useState } from "react";

type UpcomingItem = {
  ticker: string;
  date: string;
  daysAway: number;
  hour: string | null;
  epsEstimate: number | null;
};

export function EarningsStrip({
  onOpenTicker,
}: {
  onOpenTicker: (symbol: string) => void;
}) {
  const [items, setItems] = useState<UpcomingItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/stocks/metrics?calendar=1");
        if (!res.ok) return;
        const data = (await res.json()) as { upcoming?: UpcomingItem[] };
        if (active && Array.isArray(data.upcoming)) {
          setItems(data.upcoming);
        }
      } catch {
        // Non-critical strip
      } finally {
        if (active) setLoaded(true);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  if (!loaded || items.length === 0) return null;

  return (
    <div className="earnings-strip-card" aria-label="Upcoming earnings">
      <div className="earnings-strip-head">
        <span>Upcoming earnings (next 35 days)</span>
        <span className="earnings-strip-count">{items.length} reporting</span>
      </div>
      <div className="earnings-strip-list">
        {items.map((item) => (
          <button
            className={`earnings-chip ${item.daysAway <= 14 ? "soon" : ""}`}
            key={`${item.ticker}-${item.date}`}
            onClick={() => onOpenTicker(item.ticker)}
            type="button"
          >
            <strong>{item.ticker}</strong>
            <span>{item.date.slice(5)}</span>
            <em>
              {item.daysAway === 0 ? "Today" : `${item.daysAway}d`}
              {item.hour ? ` · ${item.hour.toUpperCase()}` : ""}
            </em>
          </button>
        ))}
      </div>
    </div>
  );
}
