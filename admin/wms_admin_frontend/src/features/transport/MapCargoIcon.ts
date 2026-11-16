type Cargo = { ST_NUMBER: string; WEIGHT_KG: number | null; WEIGHT_ORIGIN?: string | null; VOLUME_M3: number | null; VOLUME_ORIGIN?: string | null };
const TRUCK_VOLUME_M3 = 80; // Existing SNS demo reference; not a selected vehicle's capacity.
const TRUCK_WEIGHT_KG = 20000; // Capacity of SNS-DEMO-01/02/04; selected vehicle may differ.

export function mapCargoLoad(orders: Cargo[]) {
  const drinks = orders.filter(order => order.ST_NUMBER.startsWith("SNSD-DRI-"));
  const tobacco = orders.filter(order => order.ST_NUMBER.startsWith("SNSD-TOB-"));
  const other = orders.filter(order => !order.ST_NUMBER.startsWith("SNSD-DRI-") && !order.ST_NUMBER.startsWith("SNSD-TOB-"));
  const parts = [{ rows: drinks, weight: true, label: "Н" }, { rows: tobacco, weight: false, label: "С" }, { rows: other, weight: false, label: "О" }].filter(part => part.rows.length);
  let maxPercent = 0;
  const descriptions: string[] = [];
  const labels = parts.map(({ rows, weight, label }) => {
    const values = rows.map(row => weight ? row.WEIGHT_KG : row.VOLUME_M3);
    const prefix = parts.length > 1 ? `${label} ` : "";
    if (values.some(value => value == null || !Number.isFinite(value) || value < 0)) {
      descriptions.push(`Не хватает данных: ${weight ? "масса напитков" : "объём остальных заявок"}`);
      return `${prefix}—`;
    }
    const total = values.reduce<number>((sum, value) => sum + value!, 0);
    const capacity = weight ? TRUCK_WEIGHT_KG : label === "С" ? TRUCK_VOLUME_M3 * 0.73 : TRUCK_VOLUME_M3;
    const percent = total / capacity * 100;
    maxPercent = Math.max(maxPercent, percent);
    const estimated = rows.some(row => (weight ? row.WEIGHT_ORIGIN : row.VOLUME_ORIGIN)?.startsWith("ESTIMATED"));
    descriptions.push(`${weight ? "Масса" : "Объём"} ${total.toFixed(2)} ${weight ? "кг" : "м³"} / ${label === "С" ? "73% учебной фуры 80 м³ = " : "учебная фура "}${capacity} ${weight ? "кг" : "м³"}${estimated ? "; данные оценочные" : ""}`);
    return `${prefix}${estimated ? "≈" : ""}${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(percent)}%`;
  });
  return { text: labels.join(" · ") || "—", title: descriptions.join("; ") || "Нет заявок", count: maxPercent > 66 ? 3 : maxPercent > 33 ? 2 : 1, percent: maxPercent, complete: orders.length > 0 && !labels.some(label => label.includes("—")) };
}

export function palletIcon(count: number) {
  const pallet = '<svg viewBox="0 0 32 30" aria-hidden="true" shape-rendering="crispEdges"><path fill="#8d5a32" d="M2 23 15 16 30 23 17 30Z"/><path fill="#c28a4d" d="M2 21 15 14 30 21 17 28Z"/><path fill="#e4c291" d="M4 10 15 4 27 10 16 16Z"/><path fill="#bd8f5d" d="M4 10 16 16 16 25 4 19Z"/><path fill="#a77345" d="M16 16 27 10 27 19 16 25Z"/><path fill="none" stroke="#f3dcba" stroke-width="1" d="M10 7 21 13M10 13v9m12-9v9M4 15l12 6 11-6"/></svg>';
  return `<span class="map-cargo-pallets">${pallet.repeat(count)}</span>`;
}
