import { defaultSiteTiming, type SiteTiming } from "./manualNearby";

export function ManualNearbyControls({ adjacent, setAdjacent, radius, setRadius, maxWait, setMaxWait }: { adjacent: boolean; setAdjacent: (v: boolean) => void; radius: number; setRadius: (v: number) => void; maxWait: number; setMaxWait: (v: number) => void }) {
  return <span className="manual-nearby-controls"><label title="Показать нераспределённые заявки предыдущего и следующего дня"><input type="checkbox" checked={adjacent} onChange={e => setAdjacent(e.target.checked)} /> ±1 день</label><label title="Радиус поиска по прямой; время переезда рассчитывается по дорогам">Радиус, км <input type="number" min="1" max="500" value={radius} onChange={e => setRadius(Math.max(1, Math.min(500, Number(e.target.value) || 1)))} /></label><label title="Максимальное время от прибытия до начала приёмки, включая норматив прибытия заранее">Ожидание, мин <input type="number" min="0" max="1440" value={maxWait} onChange={e => setMaxWait(Math.max(0, Math.min(1440, Number(e.target.value) || 0)))} /></label></span>;
}

const clock = (minutes: number) => minutes === 1440 ? "24:00" : `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const parseClock = (value: string) => { const match = /^(\d\d):(\d\d)$/.exec(value); if (!match) return null; const h = Number(match[1]), m = Number(match[2]); return h <= 24 && m < 60 && (h < 24 || !m) ? h * 60 + m : null; };

export function SiteTimingEditor({ value, onChange, onReset }: { value?: SiteTiming; onChange: (timing: SiteTiming) => void; onReset?: () => void }) {
  const timing = value || defaultSiteTiming;
  const numberField = (key: "lead" | "documents" | "unload" | "returns", name: string) => <label>{name}, мин <input type="number" min="0" max="1440" value={timing[key]} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0 && n <= 1440) onChange({ ...timing, [key]: n }); }} /></label>;
  const timeField = (key: "open" | "close", name: string) => <label>{name} <input type="text" pattern="[0-2][0-9]:[0-5][0-9]" defaultValue={clock(timing[key])} key={`${key}:${timing[key]}`} onBlur={e => { const n = parseClock(e.target.value); if (n != null && (key === "open" ? n < timing.close : n > timing.open)) onChange({ ...timing, [key]: n }); else e.target.value = clock(timing[key]); }} /></label>;
  return <details className="manual-site-timing"><summary>Время работы и операции точки</summary><div>{timeField("open", "Открытие")}{timeField("close", "Закрытие")}{numberField("lead", "Прибытие заранее")}{numberField("documents", "Передача документов")}{numberField("unload", "Разгрузка")}{numberField("returns", "Отъезд и получение документов")}</div><p>Общие нормативы берутся из ТМС. Изменения этой точки хранятся в браузере.</p>{onReset && <button type="button" onClick={onReset}>Вернуть общие нормативы</button>}</details>;
}
