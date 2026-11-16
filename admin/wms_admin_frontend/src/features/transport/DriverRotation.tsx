import { useState } from "react";
import { apiFetch } from "../../api";
import { rotationForDay, type Rotation } from "./rotationOnDay";

type Line = { id: number; name: string };

export function DriverRotation({ day, lines, rotations, onSaved }: { day: string; lines: Line[]; rotations: Rotation[]; onSaved: (row: Rotation) => void }) {
  const [selected, setSelected] = useState(""), [start, setStart] = useState(day), [cycle, setCycle] = useState("20/10"), [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  const save = async () => {
    const id = Number(selected), [work, rest] = cycle.split("/").map(Number);
    if (!id || !start) { setNote("Выберите водителя и дату начала цикла."); return; }
    const current = rotations.find(item => item.driver_id === id && item.start_date.slice(0, 10) === start);
    setBusy(true); setNote("");
    try {
      const saved = await apiFetch<Rotation>(`/api/admin/transport/driver-rotations/${id}`, { method: "PUT", body: JSON.stringify({ start_date: start, work_days: work, rest_days: rest, expected_version: current?.rotation_version || 0 }) });
      onSaved(saved); setNote("График сохранён. Первый день цикла считается рабочим.");
    } catch { setNote("Не удалось сохранить график. Обновите данные и повторите попытку."); } finally { setBusy(false); }
  };
  return <details className="driver-duty-templates"><summary>График работы и межвахтового отдыха</summary>
    <p>Выберите водителя и первый рабочий день цикла. Новый график действует с указанной даты; предыдущие записи сохраняются.</p>
    <label>Водитель <select value={selected} onChange={event => { const id = event.target.value; setSelected(id); const current = rotationForDay(rotations, Number(id), day); setCycle(current ? `${current.work_days}/${current.rest_days}` : "20/10"); setStart(day); setNote(""); }}><option value="">Выберите водителя</option>{lines.map(line => <option key={line.id} value={line.id}>{line.name}</option>)}</select></label>{" "}
    {selected && <p>{(() => { const current = rotationForDay(rotations, Number(selected), day); return current ? `На ${day} действует ${current.work_days}/${current.rest_days}, начало цикла ${current.start_date.slice(0, 10)}.` : "На выбранную дату график не назначен."; })()}</p>}
    <label>Первый рабочий день <input type="date" value={start} onChange={event => setStart(event.target.value)} /></label>{" "}
    <label>График <select value={cycle} onChange={event => setCycle(event.target.value)}>{["20/10", "15/15", "30/15", "45/15", "24/6", "45/7"].map(value => <option key={value}>{value}</option>)}</select></label>{" "}
    <button type="button" disabled={busy} onClick={() => void save()}>Сохранить график</button>{note && <div role="status">{note}</div>}
  </details>;
}
