import { useState } from "react";

export type FleetDriver = { ID: number; FULL_NAME: string; PHONE: string | null; LICENSE_NUMBER: string | null; COMPANY: string | null; COMPANY_LEGACY: string | null };

export function DriverFleetTable({ drivers, loading, onEdit, onDelete }: { drivers: FleetDriver[]; loading: boolean; onEdit: (driver: FleetDriver) => void; onDelete: (id: number, name: string) => void }) {
  const [query, setQuery] = useState(""), [page, setPage] = useState(0);
  const search = query.trim().toLocaleLowerCase("ru"), found = drivers.filter(d => [d.ID, d.FULL_NAME, d.PHONE, d.LICENSE_NUMBER, d.COMPANY, d.COMPANY_LEGACY].some(value => String(value ?? "").toLocaleLowerCase("ru").includes(search)));
  const last = Math.max(0, Math.ceil(found.length / 100) - 1), current = Math.min(page, last), visible = found.slice(current * 100, current * 100 + 100);
  return <>
    <label>Поиск водителей <input value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} /></label>
    <p>Найдено: {found.length} · страница {current + 1} из {last + 1} <button disabled={current === 0} onClick={() => setPage(current - 1)}>Назад</button> <button disabled={current === last} onClick={() => setPage(current + 1)}>Вперёд</button></p>
    <table className="fleet-table"><thead><tr><th>ID</th><th>ФИО</th><th>Телефон</th><th>Удостоверение</th><th>ТК (наёмный)</th><th></th></tr></thead><tbody>
      {visible.map(d => <tr key={d.ID}><td className="fleet-id">{d.ID}</td><td>{d.FULL_NAME}</td><td>{d.PHONE ?? "—"}</td><td>{d.LICENSE_NUMBER ?? "—"}</td><td>{d.COMPANY ?? "—"}{d.COMPANY_LEGACY && d.COMPANY_LEGACY !== d.COMPANY && <span> · старое поле: {d.COMPANY_LEGACY} (не подтверждено)</span>}</td><td className="fleet-actions"><button className="fleet-edit-btn" title="Редактировать водителя" onClick={() => onEdit(d)}>✏</button><button className="fleet-del-btn" title="Удалить водителя" onClick={() => onDelete(d.ID,d.FULL_NAME)}>✕</button></td></tr>)}
      {!loading && found.length === 0 && <tr><td colSpan={6} className="fleet-empty">Нет водителей</td></tr>}
    </tbody></table>
  </>;
}
