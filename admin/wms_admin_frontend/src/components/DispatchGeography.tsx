import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { apiFetch } from "../api";
import { retailNetwork } from "../features/transport";

export type DispatchAddress = { city: string; district: string; address: string; receiver: string };
type Row = { ST_NUMBER: string; ADDR: string | null; REGION: string | null; RAION: string | null };

export function useDispatchSort<T extends Row>(rows: T[], addresses: Record<string, DispatchAddress>) {
  const [field, setField] = useState<string | null>(null);
  const [dir, setDir] = useState<"asc" | "desc">("asc");
  const toggle = (name: string) => {
    if (field === name) setDir(d => d === "asc" ? "desc" : "asc");
    else { setField(name); setDir("asc"); }
  };
  const sorted = useMemo(() => {
    if (!field) return rows;
    return [...rows].sort((a, b) => {
      const placeField = field === "REGION" ? "city" : field === "RAION" ? "district" : field === "ADDR" ? "address" : null;
      const va = placeField ? geography(a, addresses)[placeField] : (a as Record<string, unknown>)[field];
      const vb = placeField ? geography(b, addresses)[placeField] : (b as Record<string, unknown>)[field];
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      const cmp = va < vb ? -1 : va > vb ? 1 : 0;
      return dir === "asc" ? cmp : -cmp;
    });
  }, [rows, addresses, field, dir]);
  return { field, dir, toggle, sorted };
}

export function useSnsAddresses(): { addresses: Record<string, DispatchAddress>; error: boolean } {
  const [addresses, setAddresses] = useState<Record<string, DispatchAddress>>({});
  const [error, setError] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    apiFetch<Record<string, DispatchAddress>>("/api/admin/transport/sns-addresses", { signal: ctrl.signal })
      .then(data => { setAddresses(data); setError(false); }).catch(() => { if (!ctrl.signal.aborted) { setAddresses({}); setError(true); } });
    return () => ctrl.abort();
  }, []);
  return { addresses, error };
}

export function geography(row: Row, addresses: Record<string, DispatchAddress>): DispatchAddress {
  if (row.ST_NUMBER.startsWith("SNSD-")) return addresses[row.ST_NUMBER] ?? { city: "", district: "", address: "", receiver: row.REGION ?? "" };
  return { city: row.REGION ?? "", district: row.RAION ?? "", address: row.ADDR ?? "", receiver: "" };
}

export function RetailNetworkBadge({ name }: { name: string }) {
  const brand = retailNetwork(name);
  return brand ? <span className={`dispatch-network-badge dispatch-network-${brand.style}`} title={brand.name} aria-label={brand.name}>{brand.label}</span> : null;
}

export function DispatchGeography<T extends Row>({ rows, addresses, selected, onSelect, renderRow }: {
  rows: T[]; addresses: Record<string, DispatchAddress>; selected: Set<string>;
  onSelect: (numbers: string[]) => void; renderRow: (row: T) => ReactNode;
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const groups = useMemo(() => {
    const cities = new Map<string, Map<string, T[]>>();
    for (const row of rows) {
      const place = geography(row, addresses), city = place.city || "Город не определён", district = place.district || "Район не определён";
      if (!cities.has(city)) cities.set(city, new Map());
      const districts = cities.get(city)!;
      if (!districts.has(district)) districts.set(district, []);
      districts.get(district)!.push(row);
    }
    const sort = (a: string, b: string) => a.localeCompare(b, "ru");
    return [...cities].sort(([a], [b]) => sort(a, b)).map(([city, districts]) => ({ city,
      districts: [...districts].sort(([a], [b]) => sort(a, b)).map(([district, items]) => ({ district,
        items: items.sort((a, b) => sort(geography(a, addresses).receiver || geography(a, addresses).address, geography(b, addresses).receiver || geography(b, addresses).address)) })) }));
  }, [rows, addresses]);
  const toggle = (key: string) => setCollapsed(old => { const next = new Set(old); next.has(key) ? next.delete(key) : next.add(key); return next; });
  return <>{groups.map(({ city, districts }) => {
    const cityKey = JSON.stringify([city]), cityRows = districts.flatMap(d => d.items);
    return <Fragment key={cityKey}><GroupRow label={city} level="city" items={cityRows} selected={selected} collapsed={collapsed.has(cityKey)} toggle={() => toggle(cityKey)} onSelect={onSelect} />
      {!collapsed.has(cityKey) && districts.map(({ district, items }) => {
        const key = JSON.stringify([city, district]);
        return <Fragment key={key}><GroupRow label={district} level="district" items={items} selected={selected} collapsed={collapsed.has(key)} toggle={() => toggle(key)} onSelect={onSelect} />
          {!collapsed.has(key) && items.map(renderRow)}</Fragment>;
      })}</Fragment>;
  })}</>;
}

function GroupRow({ label, level, items, selected, collapsed, toggle, onSelect }: {
  label: string; level: string; items: Row[]; selected: Set<string>; collapsed: boolean; toggle: () => void; onSelect: (numbers: string[]) => void;
}) {
  const nums = items.map(x => x.ST_NUMBER);
  return <tr className={`dispatch-geography-${level}`}><td colSpan={17}>
    <input type="checkbox" aria-label={`Выделить заявки: ${label}`} checked={nums.length > 0 && nums.every(n => selected.has(n))} onChange={() => onSelect(nums)} />
    <button type="button" className="dispatch-geography-toggle" aria-expanded={!collapsed} onClick={toggle} title={`${collapsed ? "Развернуть" : "Свернуть"}: ${label}`}>{collapsed ? "▸" : "▾"} {label}</button>
    <span> · {items.length} заявок</span>
  </td></tr>;
}
