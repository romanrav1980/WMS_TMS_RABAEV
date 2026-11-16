import { mapCargoLoad } from "./MapCargoIcon";
import { retailNetwork } from "./retailNetwork";

type Cargo = { ST_NUMBER: string; WEIGHT_KG: number | null; VOLUME_M3: number | null; WEIGHT_ORIGIN?: string | null; VOLUME_ORIGIN?: string | null };
type Part = { id: string; index: number; label: string; color: string; share: number; valid: boolean; text: string };
const SLOTS = 26;

export function slotsFor(parts: Part[]): (Part | null)[] {
  const total = parts.reduce((sum, part) => sum + part.share, 0);
  const scale = total > 100 ? 100 / total : 1;
  const quotas = parts.map(part => part.share * scale * SLOTS / 100);
  const counts = quotas.map(Math.floor);
  const needed = Math.round(quotas.reduce((sum, value) => sum + value, 0)) - counts.reduce((sum, value) => sum + value, 0);
  const ranked = quotas.map((value, i) => ({ i, remainder: value - counts[i] })).sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  for (let i = 0; i < needed; i++) counts[ranked[i].i]++;
  const slots: (Part | null)[] = [];
  parts.forEach((part, i) => { for (let n = 0; n < counts[i]; n++) slots.push(part); });
  while (slots.length < SLOTS) slots.push(null);
  return slots;
}

export function RouteTruckLoad<T extends Cargo>({ orders, complete, place }: { orders: T[]; complete: boolean; place: (order: T) => string }) {
  const groups = new Map<string, Part[]>();
  orders.forEach((order, index) => {
    const kind = order.ST_NUMBER.startsWith("SNSD-DRI-") ? "drinks" : order.ST_NUMBER.startsWith("SNSD-TOB-") ? "tobacco" : "other";
    const load = mapCargoLoad([order]);
    const label = place(order);
    const part = { id: order.ST_NUMBER, index: index + 1, label, color: retailNetwork(label)?.style || "unknown", share: load.complete ? load.percent : 0, valid: load.complete, text: load.text };
    groups.set(kind, [...(groups.get(kind) || []), part]);
  });
  return <div className="route-trucks">{[...groups].map(([kind, parts]) => {
    const sum = parts.reduce((total, part) => total + part.share, 0);
    const valid = complete && parts.every(part => part.valid);
    const type = kind === "drinks" ? "Масса · 20 т" : kind === "tobacco" ? "Объём · 58,4 м³" : "Объём · 80 м³";
    const text = valid ? `${parts.some(part => part.text.includes("≈")) ? "≈" : ""}${sum.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}%` : "нет данных";
    return <div className="route-truck-group" key={kind}>
      <div className="route-truck-caption"><span>{type}</span><strong className={valid && sum >= 100 ? "route-truck-full" : ""}>{text}</strong></div>
      <div className={`route-truck ${kind === "drinks" ? "pallets" : "boxes"}${valid && sum >= 100 ? " full" : ""}`} role="img" aria-label={`${type}: ${text}. Условная схема на 26 ячеек, не фактическое количество паллет или коробок`}>
        <div className="route-truck-body">{slotsFor(parts).map((part, i) => <span key={i} className={part ? `route-truck-cargo dispatch-network-${part.color}` : "route-truck-empty"} title={part ? `${part.index}. ${part.label}: ${part.text}` : "Свободная доля"}>{part ? part.index : ""}</span>)}</div>
        <div className="route-truck-cab"><span /></div>
      </div>
      <div className="route-truck-legend">{parts.map(part => <span key={part.id} title={`${part.label} · ${part.id} · ${part.text}`}><i className={`dispatch-network-${part.color}`}>{part.index}</i>{part.text}</span>)}</div>
    </div>;
  })}</div>;
}
