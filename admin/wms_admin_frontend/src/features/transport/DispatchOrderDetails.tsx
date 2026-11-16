import { useState } from "react";
import { apiFetch } from "../../api";

type SourceRow = { line: number; fields: Record<string, string | number> };
type Goods = { trip: string; delivery?: string; operation?: string; material?: string; name?: string; quantity?: number; uom?: string; weight?: number };
type Details = { rows: SourceRow[]; goods: Goods[] };
const documents = ["Номер EDI заказа", "Заявка(предложение) YNOR", "Пакет отгрузки", "Торговый документ", "Поставка", "Номер операции BLC", "№ транспортировки"];

export function DispatchOrderDetails({ number, warehouse, day }: { number: string; warehouse?: number | null; day?: string | null }) {
  const [data, setData] = useState<Details | null>(null), [error, setError] = useState(""), [loading, setLoading] = useState(false);
  const load = async () => {
    if (data || loading) return;
    if (!warehouse || !day) { setError("Не указан склад или дата заявки"); return; }
    setError(""); setLoading(true);
    try { setData(await apiFetch<Details>(`/api/admin/transport/sns-order-details?${new URLSearchParams({ st_number: number, ware_id: String(warehouse), day: day.slice(0, 10) })}`)); }
    catch { setData(null); setError("Не удалось загрузить документы: проверьте доступ и доступность выгрузки."); }
    finally { setLoading(false); }
  };
  return <details className="dispatch-order-details" onToggle={event => { if (event.currentTarget.open) void load(); }}>
    <summary>Документы и состав</summary>
    {loading && <p role="status">Загрузка…</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => void load()}>Повторить</button></p>}
    {data && <>
      <p>Источник: EXPORT1.XLSX · Sheet1. Номера и типы документов:</p>
      <dl>{documents.map(name => { const values = [...new Set(data.rows.map(row => row.fields[name]).filter(v => v != null && v !== "").map(String))]; return <div key={name}><dt>{name}</dt><dd>{values.join(", ") || "—"}</dd></div>; })}</dl>
      <details><summary>Строки выгрузки ({data.rows.length})</summary><div className="dispatch-detail-table"><table><tbody>{data.rows.map(row => <tr key={row.line}><th>EXPORT1 · строка {row.line}</th><td>{Object.entries(row.fields).map(([key, value]) => <div key={key}><b>{key}:</b> {String(value)}</div>)}</td></tr>)}</tbody></table></div></details>
      <details><summary>Товарные строки поставок ({data.goods.length})</summary><p>Источник: trip_details.json; связь по транспортировке и поставке. Строки относятся к поставке и могут включать товары других заказов.</p>
        {data.goods.length ? <div className="dispatch-detail-table"><table><thead><tr><th>Поставка</th><th>BLC</th><th>Артикул</th><th>Товар</th><th>Количество</th><th>Вес, кг</th></tr></thead><tbody>{data.goods.map((item, i) => <tr key={i}><td>{item.delivery || "—"}</td><td>{item.operation || "—"}</td><td>{item.material || "—"}</td><td>{item.name || "—"}</td><td>{item.quantity ?? "—"} {item.uom}</td><td>{item.weight ?? "—"}</td></tr>)}</tbody></table></div> : <p>Товарные строки по связанным документам не найдены.</p>}</details>
    </>}
  </details>;
}
