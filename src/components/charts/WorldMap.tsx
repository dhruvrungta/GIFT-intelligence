import { useMemo, useState } from "react";
import { geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { Feature, Geometry } from "geojson";
import world from "world-atlas/countries-110m.json";
import { cx } from "../ui";

// Stated-mandate regions mapped to ISO 3166 numeric country codes. This is a classification of each fund's
// declared investment geography, not of its holdings.
const DM = ["840", "124", "826", "250", "276", "392", "036", "756", "528", "752", "380", "724", "208", "578", "246", "056", "040", "372", "554", "620", "376", "702", "344"];
const EM = ["156", "356", "410", "158", "076", "710", "484", "360", "682", "764", "458", "608", "152", "170", "604", "818", "784", "634", "414", "616", "203", "348", "300", "792", "032"];
export const REGION_COUNTRIES: Record<string, string[]> = {
  us: ["840"], india: ["356"], china: ["156", "344", "158"], japan: ["392"], global: DM, em: EM,
};

const topo = world as unknown as Topology<{ countries: GeometryCollection<{ name: string }> }>;
const countries = (feature(topo, topo.objects.countries) as unknown as { features: Feature<Geometry, { name: string }>[] }).features;

export function WorldMap({ counts, selected, onSelect, height = 300 }: { counts: Record<string, number>; selected?: string | null; onSelect?: (iso: string | null, name: string) => void; height?: number }) {
  const W = 760, H = 380;
  const path = useMemo(() => geoPath(geoNaturalEarth1().fitExtent([[4, 4], [W - 4, H - 4]], { type: "Sphere" })), []);
  const max = Math.max(1, ...Object.values(counts));
  const [hover, setHover] = useState<{ name: string; n: number; x: number; y: number } | null>(null);
  return (
    <div className="relative" style={{ height }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full" role="img" aria-label="Map of stated geographic exposure across researched funds">
        <path d={path({ type: "Sphere" }) ?? ""} fill="rgb(var(--bg2))" stroke="rgb(var(--line))" />
        {countries.map((c) => {
          const id = String(c.id).padStart(3, "0");
          const n = counts[id] ?? 0;
          const t = n / max;
          const isSel = selected === id;
          return (
            <path key={id + c.properties.name} d={path(c) ?? ""}
              fill={n ? `rgb(var(--accent) / ${0.18 + t * 0.72})` : "rgb(var(--line) / 0.55)"}
              stroke={isSel ? "rgb(var(--fg))" : "rgb(var(--bg))"} strokeWidth={isSel ? 1.2 : 0.4}
              className={cx(n && onSelect && "cursor-pointer")}
              onMouseMove={(e) => {
                const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                setHover({ name: c.properties.name, n, x: e.clientX - r.left, y: e.clientY - r.top });
              }}
              onMouseLeave={() => setHover(null)}
              onClick={() => n && onSelect?.(isSel ? null : id, c.properties.name)} />
          );
        })}
      </svg>
      {hover && (
        <div className="absolute pointer-events-none rounded-md border border-line bg-bg2 px-2 py-1 text-xs shadow-xl" style={{ left: Math.min(hover.x + 12, 600), top: hover.y + 12 }}>
          <div className="text-fg font-medium">{hover.name}</div>
          <div className="text-mute">{hover.n ? `${hover.n} researched fund${hover.n > 1 ? "s" : ""} with stated exposure` : "No researched fund states exposure"}</div>
        </div>
      )}
      <div className="absolute left-2 bottom-1 flex items-center gap-2 text-2xs text-mute">
        <span>Funds</span>
        <span className="h-1.5 w-24 rounded-full" style={{ background: "linear-gradient(90deg, rgb(var(--accent) / .18), rgb(var(--accent) / .9))" }} />
        <span className="num">1 to {max}</span>
      </div>
    </div>
  );
}
