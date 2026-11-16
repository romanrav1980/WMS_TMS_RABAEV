import { useEffect, useState } from "react";
import { apiFetch } from "../../api";

type Page = { items: { id: number; name: string }[]; next_after_id: number | null };

export function PlannerWarehouseSearch({ selected, chosen, onSelect, disabled, suggested }: { selected: number | null; chosen: boolean; onSelect: (id: number | null) => void; disabled: boolean; suggested?: string }) {
  const [query, setQuery] = useState(suggested || "");
  const [after, setAfter] = useState(0);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const abort = new AbortController(); setPage(null); setError("");
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ q: query, after: String(after), limit: "30" });
      apiFetch<Page>(`/api/admin/transport/planner/warehouses?${params}`, { signal: abort.signal })
        .then(data => { if (!abort.signal.aborted) setPage(data); }).catch(e => { if (!abort.signal.aborted) setError(String(e)); });
    }, 300);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [query, after]);
  return <section className="planner-hint" aria-label="Поиск склада">
    <div>Выберите склад-источник из доступных. При необходимости найдите его по названию или номеру.</div>
    {suggested && <div role="status">Предлагаемый склад заявки: {suggested}. {suggested === "9201" ? "В стенде СНС это техническая группировка разных источников; физический склад не определён." : "Проверьте фактическую точку отправления."}</div>}
    <label htmlFor="planner-warehouse-search">Поиск склада по названию или номеру</label>
    <input id="planner-warehouse-search" value={query} maxLength={100} disabled={disabled} title="Найти доступный склад" onChange={e => { setQuery(e.target.value); setAfter(0); }} />
    <select aria-label="Доступные склады" disabled={disabled || !page} value={chosen ? selected ?? "" : "__choose__"} title="Выбрать склад для отображения и расчёта" onChange={e => { if (e.target.value !== "__choose__") onSelect(e.target.value ? Number(e.target.value) : null); }}>
      <option value="__choose__" disabled>Выберите склад</option>
      <option value="">Все доступные склады</option>
      {selected && !page?.items.some(item => item.id === selected) && <option value={selected}>Выбран склад {selected}</option>}
      {page?.items.map(item => <option key={item.id} value={item.id}>{item.name} ({item.id})</option>)}
    </select>
    {page?.next_after_id && <button type="button" disabled={disabled} title="Показать следующую страницу доступных складов" onClick={() => setAfter(page.next_after_id!)}>Далее</button>}
    {after > 0 && <button type="button" disabled={disabled} title="Вернуться к первой странице поиска" onClick={() => setAfter(0)}>В начало</button>}
    {error && <div role="alert">Не удалось получить доступные склады: {error}</div>}
    {page && !page.items.length && <div role="status">Склады не найдены.</div>}
  </section>;
}
