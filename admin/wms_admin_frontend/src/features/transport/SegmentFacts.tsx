import {useEffect, useRef, useState} from "react";

type Fact = {start: string; end: string | null};
type Segment = {number: number; code: string; start_at: string; finish_at: string; address?: string; rest_kind?: string; fact: Fact | null};
type Report = {version: number; approval_status: string; time_zone: string | null; segments: Segment[]};
type Command = {operation_id: string; version: number; segment: number; action: "START" | "DONE"; fact_at: string};
const labels: Record<string, string> = {DOCK_ASSIGN:"Назначение ворот", WAIT_LOAD:"Ожидание погрузки", LOADING:"Погрузка", CLOSE_GATE:"Закрытие ворот", DOCUMENTS:"Документы", DEPART:"Отправление", DRIVE:"Движение", DRIVE_BACK:"Возвращение", UNLOAD:"Разгрузка", LOAD_RETURNS:"Погрузка возвратов", RETURN_HANDOVER:"Сдача возвратов", CLEAN_RETURNS:"Завершение рейса", REST:"Отдых", WAIT:"Ожидание"};
const label = (segment: Segment) => segment.rest_kind === "SLEEP" ? "Сон" : labels[segment.code] || segment.code;

export function SegmentFacts({tripId, apiBase, headers, actor}: {tripId: number; apiBase: string; headers: HeadersInit; actor: string}) {
  const [report, setReport] = useState<Report | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [time, setTime] = useState("");
  const key = `segment-fact:${actor}:${tripId}`, [pending, setPending] = useState<Command | null>(null), [rejected, setRejected] = useState(false);
  const generation = useRef(0);
  async function load() {
    const token = ++generation.current;
    try {
      const response = await fetch(`${apiBase}/api/admin/transport/trips/${tripId}/segment-facts`, {headers});
      const body: unknown = await response.json();
      if (!response.ok) throw new Error("Не удалось прочитать факты маршрута");
      const value = body as Report;
      if (!Array.isArray(value.segments)) throw new Error("Ответ не содержит сегментов");
      if (token === generation.current) {setReport(value); setError("");}
    } catch (e) {if (token === generation.current) {setReport(null); setError(e instanceof Error ? e.message : "Данные недоступны");}}
  }
  useEffect(() => {
    let stored: Command | null = null; try {stored = JSON.parse(sessionStorage.getItem(key) || "null") as Command | null;} catch {stored = null;}
    setPending(stored); setRejected(false); setTime(""); setReport(null); void load();
    return () => {generation.current++;};
  }, [tripId, actor, apiBase]);
  const next = report?.segments.find(segment => !segment.fact || !segment.fact.end);
  async function send(command: Command) {
    setBusy(true); setError(""); setRejected(false); sessionStorage.setItem(key, JSON.stringify(command)); setPending(command);
    try {
      const response = await fetch(`${apiBase}/api/admin/transport/trips/${tripId}/segment-facts`, {
        method: "POST", headers: {...Object.fromEntries(new Headers(headers).entries()), "Content-Type": "application/json"}, body: JSON.stringify(command),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        const detail = (body as {detail?: {message?: string}})?.detail;
        setRejected(response.status >= 400 && response.status < 500);
        throw new Error(detail?.message || `Сохранение отклонено (${response.status})`);
      }
      sessionStorage.removeItem(key); setPending(null); setTime(""); await load();
    } catch (e) {setError(e instanceof Error ? e.message : "Ответ не получен. Повторите ту же запись.");}
    finally {setBusy(false);}
  }
  function record() {
    if (!report || !next || !time) return;
    const normalized = time.replace("T", " ");
    const fact_at = normalized.length === 16 ? normalized + ":00" : normalized;
    void send({operation_id: `seg.${crypto.randomUUID()}`, version: report.version, segment: next.number, action: next.fact ? "DONE" : "START", fact_at});
  }
  return <section aria-label="Факты сегментов маршрута" style={{marginTop: 12, padding: 10, border: "1px solid #b9c9dc", borderRadius: 6}}>
    <strong>Выполнение маршрута</strong>
    <p>Отмечайте начало и окончание участков по порядку. Указывайте фактическое время.</p>
    {error && <p role="alert">{error}</p>}
    {!report && !error && <p role="status">Загружаем маршрут…</p>}
    {report && !report.segments.length && <p>У рейса пока нет утверждённого маршрута с сегментами.</p>}
    {report && report.segments.length > 0 && <>
      <p>Версия {report.version} · {report.time_zone || "часовой пояс не указан"} · завершено {report.segments.filter(s => s.fact?.end).length} из {report.segments.length}.</p>
      <details><summary>Показать участки и факты</summary><ol>{report.segments.map(s => <li key={s.number}>
        {label(s)}{s.address ? ` · ${s.address}` : ""}: план {s.start_at} — {s.finish_at}; факт {s.fact?.start || "не начат"}{s.fact?.start ? ` — ${s.fact.end || "не завершён"}` : ""}
      </li>)}</ol></details>
      {next && !pending && <div><p>Следующий участок {next.number}: {label(next)}. {next.fact ? "Укажите фактическое окончание." : "Укажите фактическое начало."}</p>
        <label>Фактическое время <input type="datetime-local" step="1" value={time} onChange={e => setTime(e.target.value)}/></label>{" "}
        <button type="button" disabled={!time || busy} onClick={record}>{next.fact ? "Зафиксировать окончание" : "Зафиксировать начало"}</button></div>}
      {!next && <p role="status">Все участки завершены.</p>}
    </>}
    {pending && <div role="status"><p>Запись участка {pending.segment}, {pending.action === "START" ? "начало" : "окончание"}, {pending.fact_at}: результат нужно подтвердить.</p>
      <button type="button" disabled={busy} onClick={() => void send(pending)}>Повторить ту же запись</button>{" "}
      {rejected && <button type="button" disabled={busy} onClick={() => {sessionStorage.removeItem(key); setPending(null); setRejected(false);}}>Исправить ввод</button>}</div>}
  </section>;
}
