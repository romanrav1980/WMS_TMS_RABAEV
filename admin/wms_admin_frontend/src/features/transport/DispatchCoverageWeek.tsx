import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../api";

type Trip = { ID: number; SHIPMENT_DATE: string | null; CONDITION: string | null; DELETED: number | null; VODITEL_ID: number | null; TRANSPORT: string | null };
type Day = { date: string; trips: number; unassigned: number; withoutDriver: number; withoutVehicle: number };
type Unassigned = { date: string; unassigned: number };

function daysFrom(date: string): string[] | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const day = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return null;
  return Array.from({ length: 7 }, (_, i) => {
    const value = new Date(day); value.setUTCDate(value.getUTCDate() + i); return value.toISOString().slice(0, 10);
  });
}

export function DispatchCoverageWeek({ date, onSelectDate }: { date: string; onSelectDate: (date: string) => void }) {
  const [rows, setRows] = useState<Day[] | null>(null);
  const [message, setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const generation = useRef(0);
  useEffect(() => { generation.current++; setRows(null); setMessage(""); return () => { generation.current++; }; }, [date]);

  async function load() {
    const days = daysFrom(date);
    if (!days) { setRows(null); setMessage("Укажите дату начала обзора."); return; }
    const request = ++generation.current;
    setRows(null); setMessage("Загружаем рейсы…");
    try {
      const params = new URLSearchParams({ date_from: days[0], date_to: days[6] });
      const [trips, orders] = await Promise.all([
        apiFetch<Trip[]>(`/api/admin/transport/tasks?${params}`),
        apiFetch<Unassigned[]>(`/api/admin/transport/unassigned-coverage?start=${days[0]}`),
      ]);
      if (request !== generation.current) return;
      if (!Array.isArray(orders) || orders.length !== days.length || days.some(day =>
        orders.filter(item => item.date === day && Number.isSafeInteger(item.unassigned) && item.unassigned >= 0).length !== 1
      )) throw new Error("Неполные данные заявок");
      const result = days.map(day => {
        const active = trips.filter(t => t.SHIPMENT_DATE?.slice(0, 10) === day && !t.DELETED && t.CONDITION !== "Отгружен" && t.CONDITION !== "Отменён");
        return { date: day, trips: active.length, unassigned: orders.find(item => item.date === day)!.unassigned, withoutDriver: active.filter(t => !t.VODITEL_ID).length, withoutVehicle: active.filter(t => !t.TRANSPORT?.trim()).length };
      });
      setRows(result); setMessage("");
    } catch {
      if (request === generation.current) { setRows(null); setMessage("Обзор недоступен: проверьте доступ и повторите загрузку."); }
    }
  }

  return <div className="dispatch-week-coverage">
    <button type="button" title="Проверить рейсы без водителя или машины за семь дней" onClick={() => dialog.current?.showModal()}>Покрытие рейсов на семь дней</button>
    <dialog ref={dialog} aria-label="Покрытие рейсов на семь дней" onClose={() => { generation.current++; setRows(null); setMessage(""); }} style={{ maxWidth: "min(95vw, 600px)", maxHeight: "90vh", overflow: "auto", padding: 16, border: "1px solid #94a3b8", borderRadius: 8 }}>
    <h3>Покрытие рейсов на семь дней</h3>
    <p>Видимые заявки и рейсы с {date}; отгруженные и отменённые рейсы исключены. Занятость и доезд не проверяются.</p>
    <button type="button" onClick={() => void load()} title="Обновить ограниченную выборку доступных рейсов">Загрузить обзор</button>
    {message && <p role="status">{message}</p>}
    {rows && <table style={{ width: "100%", fontSize: 13, borderSpacing: "6px 4px" }}><thead><tr><th>Дата</th><th>Без рейса</th><th>Рейсы</th><th>Без водителя</th><th>Без машины</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.date}><td><button type="button" style={{ whiteSpace: "nowrap" }} onClick={() => { dialog.current?.close(); onSelectDate(row.date); }} title="Открыть заявки и рейсы на эту дату">{row.date}</button></td><td>{row.unassigned}</td><td>{row.trips}</td><td>{row.withoutDriver}</td><td>{row.withoutVehicle}</td></tr>)}</tbody>
    </table>}
    <form method="dialog"><button type="submit">Закрыть</button></form>
    </dialog>
  </div>;
}
