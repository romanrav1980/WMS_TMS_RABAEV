import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../../api";
import { DriverSleepPlace, pendingSleep } from "./DriverSleepPlace";

type Line = { driverId: number; name: string };
type Driver = { ID: number; FULL_NAME: string | null; SOBSTVENNYY: number | null };
type Template = { ID: number; NAME: string; SLEEP_START_MIN: number; SLEEP_END_MIN: number; IS_SYSTEM: number };
type ApiTemplate = { id: number; name: string; sleep_start_min: number; sleep_end_min: number; is_system: number };
type Duty = { start: number; end: number; version: number; isDefault: boolean; templateId?: number | null };

const baseDuty: Duty = { start: 22 * 60, end: 5 * 60, version: 0, isDefault: true, templateId: 1 };
const time = (value: number) => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
const minute = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
const templateTitle = (item: Template) => `${item.NAME} · работа ${time(item.SLEEP_END_MIN)}–${time(item.SLEEP_START_MIN)}`;
const toTemplate = (item: ApiTemplate): Template => ({ ID: item.id, NAME: item.name, SLEEP_START_MIN: item.sleep_start_min, SLEEP_END_MIN: item.sleep_end_min, IS_SYSTEM: item.is_system });

export function DriverDutyTemplates({ day, lines, duties, onSaved }: { day: string; lines: Line[]; duties: Record<number, Duty>; onSaved: (driverId: number, duty: Duty) => void }) {
  const [open, setOpen] = useState(false), [templates, setTemplates] = useState<Template[]>([]), [drivers, setDrivers] = useState<Driver[]>([]);
  const [selected, setSelected] = useState<number | null>(null), [picked, setPicked] = useState<number[]>([]), [templateId, setTemplateId] = useState(1), [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  const [rosterQuery, setRosterQuery] = useState("");
  const [newName, setNewName] = useState(""), [newWorkStart, setNewWorkStart] = useState("05:00"), [newWorkEnd, setNewWorkEnd] = useState("22:00");
  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.all([apiFetch<ApiTemplate[]>("/api/admin/transport/driver-duty-templates"), apiFetch<Driver[]>("/api/admin/transport/drivers")])
      .then(([values, roster]) => { if (active) { const items = values.map(toTemplate); setTemplates(items); setDrivers(roster); if (!items.some(item => item.ID === templateId)) setTemplateId(items[0]?.ID || 1); } })
      .catch(() => { if (active) setNote("Шаблоны ещё не загружены. После применения миграции обновите экран."); });
    return () => { active = false; };
  }, [open]);
  const allDrivers = useMemo(() => drivers.filter(d => (d.FULL_NAME || `#${d.ID}`).toLocaleLowerCase("ru").includes(rosterQuery.trim().toLocaleLowerCase("ru"))).sort((a, b) => (a.FULL_NAME || "").localeCompare(b.FULL_NAME || "", "ru")), [drivers, rosterQuery]);
  const savePersonal = async (driverId: number, template: Template | null, start: number, end: number) => {
    if (pendingSleep(driverId, day)) { setNote("Сначала повторите неподтверждённое сохранение режима и места сна."); return; }
    setBusy(true); setNote("");
    try {
      const current = duties[driverId] || baseDuty;
      const saved = await apiFetch<{ assignment_version: number; template_id: number | null; sleep_start_min: number; sleep_end_min: number }>(`/api/admin/transport/driver-duty-assignments/${driverId}?duty_date=${day}`, { method: "PUT", body: JSON.stringify({ template_id: template?.ID ?? null, sleep_start_min: start, sleep_end_min: end, expected_version: current.version }) });
      onSaved(driverId, { start: saved.sleep_start_min, end: saved.sleep_end_min, version: saved.assignment_version, isDefault: false, templateId: saved.template_id });
      setNote("Режим водителя сохранён на выбранную дату.");
    } catch { setNote("Не удалось сохранить режим. Обновите данные и повторите попытку."); } finally { setBusy(false); }
  };
  const applyMass = async () => {
    if (!picked.length) { setNote("Отметьте хотя бы одного водителя."); return; }
    if (picked.some(id => pendingSleep(id, day))) { setNote("У выбранного водителя есть неподтверждённое сохранение. Сначала повторите его."); return; }
    setBusy(true); setNote("");
    try {
      const chosen = templates.find(item => item.ID === templateId);
      if (!chosen) { setNote("Выберите действующий шаблон."); return; }
      const chunks = Array.from({ length: Math.ceil(picked.length / 300) }, (_, index) => picked.slice(index * 300, (index + 1) * 300));
      const current = (await Promise.all(chunks.map(ids => apiFetch<Array<{ driver_id: number; assignment_version: number }>>(`/api/admin/transport/driver-duty-assignments?driver_ids=${ids.join(",")}&duty_date=${day}`)))).flat();
      const expectedVersions = Object.fromEntries(picked.map(id => [String(id), current.find(row => row.driver_id === id)?.assignment_version || 0]));
      const saved = await apiFetch<Array<{ driver_id: number; assignment_version: number; template_id: number; sleep_start_min: number; sleep_end_min: number }>>("/api/admin/transport/driver-duty-assignments/mass", { method: "POST", body: JSON.stringify({ driver_ids: picked, duty_date: day, template_id: templateId, expected_versions: expectedVersions }) });
      saved.forEach(value => onSaved(value.driver_id, { start: value.sleep_start_min, end: value.sleep_end_min, version: value.assignment_version, isDefault: false, templateId: value.template_id }));
      setNote(`Шаблон «${chosen.NAME}» назначен: ${saved.length}.`);
    } catch { setNote("Не удалось назначить шаблон. Обновите данные и повторите попытку."); } finally { setBusy(false); }
  };
  const createTemplate = async () => {
    setBusy(true); setNote("");
    try {
      const created = toTemplate(await apiFetch<ApiTemplate>("/api/admin/transport/driver-duty-templates", { method: "POST", body: JSON.stringify({ name: newName, sleep_start_min: minute(newWorkEnd), sleep_end_min: minute(newWorkStart) }) }));
      setTemplates(current => [...current, created]); setTemplateId(created.ID); setNewName(""); setNote("Шаблон добавлен в библиотеку.");
    } catch { setNote("Не удалось создать шаблон. Проверьте название и повторите попытку."); } finally { setBusy(false); }
  };
  const selectedLine = lines.find(line => line.driverId === selected);
  const selectedDuty = selected ? duties[selected] || baseDuty : baseDuty;
  return <details className="driver-duty-templates" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary title="Настроить шаблоны режима труда и отдыха и назначить их водителям">Режимы труда и отдыха · шаблоны и массовое назначение</summary>
    <p>Режим действует в выбранную календарную дату. Если сон пересекает полночь, его утренняя и вечерняя части учитываются в эту дату; сон предыдущего дня может продлить утренний отдых. Дневная смена: работа 08:00–18:00.</p>
    {note && <div role="status">{note}</div>}
    <section className="driver-duty-section"><h4>Шаблоны</h4><div className="driver-duty-template-list">{templates.map(item => <button type="button" className={templateId === item.ID ? "selected" : ""} key={item.ID} onClick={() => setTemplateId(item.ID)} title="Выбрать шаблон">{templateTitle(item)}</button>)}</div>
      <div className="driver-duty-create"><input aria-label="Название нового шаблона" placeholder="Название шаблона" value={newName} onChange={event => setNewName(event.target.value)} /><label>Работа с <input type="time" value={newWorkStart} onChange={event => setNewWorkStart(event.target.value)} /></label><label>По <input type="time" value={newWorkEnd} onChange={event => setNewWorkEnd(event.target.value)} /></label><button type="button" disabled={busy || !newName.trim() || newWorkStart === newWorkEnd} onClick={() => void createTemplate()}>Создать шаблон</button></div>
    </section>
    <section className="driver-duty-section"><h4>Массово на {day}</h4><label>Поиск водителей <input value={rosterQuery} onChange={event => setRosterQuery(event.target.value)} /></label><p>Найдено {allDrivers.length}; показаны первые 100. Выбрано {picked.length}.</p><div className="driver-duty-roster">{allDrivers.slice(0, 100).map(driver => <label key={driver.ID}><input type="checkbox" checked={picked.includes(driver.ID)} onChange={event => setPicked(current => event.target.checked ? [...current, driver.ID] : current.filter(id => id !== driver.ID))} />{driver.FULL_NAME || `Водитель #${driver.ID}`}{driver.SOBSTVENNYY === 1 ? " · свой" : ""}</label>)}</div><button type="button" disabled={busy || !templates.length} onClick={() => void applyMass()}>Назначить выбранный шаблон ({picked.length})</button></section>
    <section className="driver-duty-section"><h4>Карточка нагрузки водителя</h4><div className="driver-duty-template-list">{lines.map(line => <button type="button" className={selected === line.driverId ? "selected" : ""} key={line.driverId} onClick={() => setSelected(line.driverId)}>{line.name}</button>)}</div>
      {selectedLine && <DriverCard day={day} line={selectedLine} duty={selectedDuty} templates={templates} busy={busy} onSave={savePersonal}
        onCombined={value => onSaved(selectedLine.driverId, {start: value.sleep_start_min, end: value.sleep_end_min, version: value.assignment_version, isDefault: false, templateId: value.template_id})} />}
    </section>
  </details>;
}

function DriverCard({ day, line, duty, templates, busy, onSave, onCombined }: { day: string; line: Line; duty: Duty; templates: Template[]; busy: boolean; onSave: (driverId: number, template: Template | null, start: number, end: number) => Promise<void>; onCombined: (value: {assignment_version: number; template_id: number | null; sleep_start_min: number; sleep_end_min: number}) => void }) {
  const [chosenId, setChosenId] = useState<number>(duty.templateId || 0), [start, setStart] = useState(time(duty.start)), [end, setEnd] = useState(time(duty.end));
  useEffect(() => { setChosenId(duty.templateId || 0); setStart(time(duty.start)); setEnd(time(duty.end)); }, [line.driverId, duty.templateId, duty.start, duty.end]);
  const chosen = templates.find(item => item.ID === chosenId) || null;
  const changeTemplate = (id: number) => { setChosenId(id); const item = templates.find(value => value.ID === id); if (item) { setStart(time(item.SLEEP_START_MIN)); setEnd(time(item.SLEEP_END_MIN)); } };
  return <div className="driver-duty-card"><strong>{line.name}</strong><label>Шаблон <select value={chosenId} title={chosen ? templateTitle(chosen) : "Персональный режим"} onChange={event => changeTemplate(Number(event.target.value))}><option value={0}>Персональный режим</option>{templates.map(item => <option key={item.ID} value={item.ID}>{templateTitle(item)}</option>)}</select></label><label>Сон с <input type="time" value={start} onChange={event => { setChosenId(0); setStart(event.target.value); }} /></label><label>По <input type="time" value={end} onChange={event => { setChosenId(0); setEnd(event.target.value); }} /></label><button type="button" disabled={busy} onClick={() => void onSave(line.driverId, chosen, minute(start), minute(end))}>Сохранить на дату</button>
    <DriverSleepPlace key={`${line.driverId}:${day}`} driver={line.driverId} day={day} version={duty.version} templateId={chosen?.ID ?? null} start={start ? minute(start) : NaN} end={end ? minute(end) : NaN} onSaved={onCombined} />
  </div>;
}
