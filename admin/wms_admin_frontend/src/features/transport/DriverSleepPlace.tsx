import { useEffect, useState } from "react";
import { API_BASE, ApiRequestError, apiFetch, currentSessionCredentials } from "../../api";

type Request = { operation_id: string; duty_date: string; expected_version: number; template_id: number | null;
  sleep_start_min: number; sleep_end_min: number; sleep_place: string | null };
type Saved = { assignment_version: number; template_id: number | null; sleep_start_min: number; sleep_end_min: number; sleep_place: string | null };
const key = (driver: number, day: string) => "transport.sleep.pending:" + JSON.stringify([API_BASE, currentSessionCredentials().username, driver, day]);

export function pendingSleep(driver: number, day: string): boolean {
  try { return localStorage.getItem(key(driver, day)) !== null; } catch { return true; }
}

export function DriverSleepPlace({ driver, day, version, templateId, start, end, onSaved }: {
  driver: number; day: string; version: number; templateId: number | null; start: number; end: number;
  onSaved: (value: Saved) => void;
}) {
  const [place, setPlace] = useState(""), [loaded, setLoaded] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const [pending, setPending] = useState(() => pendingSleep(driver, day));
  const path = `/api/admin/transport/driver-duty-assignments/${driver}`;
  useEffect(() => {
    let active = true; setLoaded(false); setPlace(""); setPending(pendingSleep(driver, day));
    apiFetch<{sleep_place: string | null; assignment_version: number} | null>(`${path}/sleep-place?duty_date=${encodeURIComponent(day)}`, {cache: "no-store"})
      .then(value => { if (!active) return; if ((value?.assignment_version || 0) !== version) { setMessage("Режим изменился. Обновите экран."); return; }
        setPlace(value?.sleep_place || ""); setLoaded(true); })
      .catch(() => { if (active) setMessage("Не удалось прочитать место сна. Обновите экран или обратитесь к администратору."); });
    return () => { active = false; };
  }, [driver, day, version]);

  const send = async (retry: boolean) => {
    setBusy(true); setMessage("");
    let raw: string | null = null;
    try {
      const storageKey = key(driver, day);
      raw = localStorage.getItem(storageKey);
      if (retry && raw === null) throw new Error("Нет сохранённой операции для повтора.");
      if (!retry) {
        if (raw !== null) throw new Error("Сначала повторите сохранённую операцию.");
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < 0 || start >= 1440 || end >= 1440 || start === end)
          throw new Error("Укажите разные границы сна в пределах суток.");
        const body: Request = { operation_id: crypto.randomUUID(), duty_date: day, expected_version: version, template_id: templateId,
          sleep_start_min: start, sleep_end_min: end, sleep_place: place.trim() || null };
        raw = JSON.stringify(body); localStorage.setItem(storageKey, raw);
        if (localStorage.getItem(storageKey) !== raw) throw new Error("Не удалось сохранить запрос для повтора; отправка отменена.");
      }
      const savedRequest = JSON.parse(raw!) as Request;
      if (!savedRequest || savedRequest.duty_date !== day || typeof savedRequest.operation_id !== "string")
        throw new Error("Сохранённый запрос повреждён. Обратитесь к администратору.");
      setPending(true);
      const saved = await apiFetch<Saved>(`${path}/sleep-schedule`, {method: "POST", body: raw!});
      if (localStorage.getItem(storageKey) !== raw) throw new Error("Запрос изменился в другом окне. Обновите экран.");
      localStorage.removeItem(storageKey);
      if (localStorage.getItem(storageKey) !== null) throw new Error("Не удалось завершить сверку операции.");
      setPending(false); onSaved(saved); setMessage("Режим и место сна сохранены.");
    } catch (error) {
      if (!retry && raw && error instanceof ApiRequestError && (error.status === 409 || error.status === 422)) {
        try { if (localStorage.getItem(key(driver, day)) === raw) localStorage.removeItem(key(driver, day)); } catch { /* retain for recovery */ }
      }
      setPending(pendingSleep(driver, day));
      setMessage(`${pendingSleep(driver, day) ? "Результат не подтверждён. Повторите сохранённую операцию с теми же данными. " : "Сохранение не выполнено. "}${error instanceof Error ? error.message : ""}`);
    } finally { setBusy(false); }
  };
  const resolve = async () => {
    setBusy(true);
    try {
      const storageKey = key(driver, day), raw = localStorage.getItem(storageKey);
      if (!raw) throw new Error("Сохранённый запрос отсутствует.");
      const result = await apiFetch<{state: string; result?: Saved; message?: string}>(`${path}/sleep-schedule/resolve`, {method: "POST", body: raw});
      if (result.state !== "RECORDED" || !result.result) { setMessage(result.message || "Операция ещё не подтверждена. Повторите сохранение."); return; }
      if (localStorage.getItem(storageKey) !== raw) throw new Error("Запрос изменился в другом окне. Обновите экран.");
      localStorage.removeItem(storageKey);
      if (localStorage.getItem(storageKey) !== null) throw new Error("Не удалось завершить сверку операции.");
      setPending(false); onSaved(result.result); setMessage("Режим и место сна сохранены.");
    } catch (error) { setMessage(`Не удалось проверить сохранение. ${error instanceof Error ? error.message : ""}`); }
    finally { setBusy(false); }
  };
  return <div className="driver-duty-sleep-place"><label>Место сна <input value={place} maxLength={300} disabled={!loaded || pending || busy} onChange={event => setPlace(event.target.value)} title="Текстовое описание места сна" data-help-id="transport.driver_sleep_place" /></label>
    <button type="button" disabled={busy || (!loaded && !pending)} onClick={() => void send(pending)} data-help-id="transport.driver_sleep_save" title={pending ? "Повторить сохранённую операцию" : "Сохранить режим и место сна вместе"}>
      {pending ? "Повторить сохранение" : "Сохранить режим и место сна"}</button>
    {pending && <button type="button" disabled={busy} onClick={() => void resolve()} title="Проверить результат сохранённой операции" data-help-id="transport.driver_sleep_resolve">Проверить сохранение</button>}
    {message && <p role="status">{message}</p>}
  </div>;
}
