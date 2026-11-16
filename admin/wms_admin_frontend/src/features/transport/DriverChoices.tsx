import { useState } from "react";
import type { DriverChoice } from "./DriverSelect";

export function DriverChoices({ drivers, value, onChange, label }: { drivers: DriverChoice[]; value: number | null; onChange: (id: number | null) => void; label: (driver: DriverChoice) => string }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const text = query.trim().toLocaleLowerCase("ru");
  const matches = drivers.filter(driver => !text || `${driver.ID} ${driver.FULL_NAME || ""} ${driver.TRANSPORT_NUM || ""}`.toLocaleLowerCase("ru").includes(text));
  const current = Math.min(page, Math.max(0, Math.ceil(matches.length / 100) - 1));
  const shown = matches.slice(current * 100, (current + 1) * 100);
  const selected = value ? drivers.find(driver => driver.ID === value) : undefined;
  if (selected && !shown.some(driver => driver.ID === selected.ID)) shown.push(selected);
  return <>
    <label>Поиск водителя или машины <input aria-label="Поиск водителя или машины" title="Ищите по имени, идентификатору или номеру машины" data-help-id="transport.driver_search" value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} /></label>
    <label className="dispatch-dialog-field"><span>Водитель · плановая занятость и приоритет собственных</span>
      <select value={value ?? ""} onChange={event => onChange(event.target.value ? Number(event.target.value) : null)}>
        <option value="">— не выбран —</option>
        {shown.map(driver => <option key={driver.ID} value={driver.ID}>{label(driver)}</option>)}
      </select>
      <span>Найдено: {matches.length}. {matches.length > 100 ? `Показаны ${current * 100 + 1}–${Math.min((current + 1) * 100, matches.length)}.` : ""}</span>
      {matches.length > 100 && <span><button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>Предыдущие водители</button> <button type="button" disabled={(current + 1) * 100 >= matches.length} onClick={() => setPage(current + 1)}>Следующие водители</button></span>}
    </label>
  </>;
}
