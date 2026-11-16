import { useEffect, useState } from "react";
import { API_BASE } from "../../api";
import { applyProposal, clearProposalPending, readProposalPending, type PendingProposal, type ProposalDraft } from "./proposalApply";
import { capacityMessage } from "./capacityMessage";

export function ProposalApply({ endpoint, draft, disabled, visible, estimatedCount = 0, coarseCount = 0, onApplied }: {
  endpoint: PendingProposal["endpoint"]; draft: ProposalDraft | null; disabled?: boolean; visible?: boolean; estimatedCount?: number; coarseCount?: number; onApplied: (result: { tasks_created: number }) => void;
}) {
  const [supported, setSupported] = useState(false);
  const [pending, setPending] = useState<PendingProposal | null>(() => readProposalPending());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [departures, setDepartures] = useState<Record<number, string>>({});
  useEffect(() => {
    const abort = new AbortController();
    fetch(`${API_BASE}/openapi.json`, { signal: abort.signal }).then(r => r.ok ? r.json() : null)
      .then(data => setSupported(Boolean(data?.paths?.[`/api/admin/transport/${endpoint}`]?.post))).catch(() => setSupported(false));
    return () => abort.abort();
  }, [endpoint]);
  const timedDraft: ProposalDraft | null = draft && draft.routes.every(route => /^([01]\d|2[0-3]):[0-5]\d$/.test(departures[route.vehicle_id] || ""))
    ? { ...draft, routes: draft.routes.map(route => {
        const [hour, minute] = departures[route.vehicle_id].split(":").map(Number);
        return { ...route, departure_min: hour * 60 + minute };
      }) }
    : null;
  const execute = async (request: ProposalDraft) => {
    setBusy(true); setMessage("");
    try { const result = await applyProposal(endpoint, request); setMessage(`Создано рейсов: ${result.tasks_created}`); onApplied(result); }
    catch (error) { setMessage(`Не удалось подтвердить применение: ${capacityMessage(error)}`); }
    finally { setBusy(false); setPending(readProposalPending()); }
  };
  if (!draft && !pending && !message && !visible) return null;
  return <section aria-label="Применение предложения" className="planner-hint">
    {!supported && <div>Применение пока недоступно: серверный контракт не загружен.</div>}
    {estimatedCount > 0 && draft && <div role="status">В {estimatedCount} заявках вес или объём расчётные. {coarseCount > 0 && `У ${coarseCount} из них короба, вес и объём — грубая оценка по общей выборке, не подтверждено. `}Проверьте габариты перед выполнением.</div>}
    {draft && <div>Укажите время отправления каждого рейса:
      {draft.routes.map(route => <label key={route.vehicle_id} style={{ display: "inline-flex", gap: 6, alignItems: "center", margin: "6px 12px" }}>
        {route.vehicle_num}<input type="time" required aria-label={`Время отправления ${route.vehicle_num}`}
          value={departures[route.vehicle_id] || ""} disabled={busy || !!pending}
          onChange={event => setDepartures(values => ({ ...values, [route.vehicle_id]: event.target.value }))} />
      </label>)}
    </div>}
    {pending && <div role="status">Исход операции {pending.operation_id} не подтверждён. Проверьте созданные рейсы; повтор отправит тот же состав и ключ.
      {pending.endpoint === endpoint && <button type="button" disabled={disabled || busy || !supported} onClick={() => execute(pending.draft)}>Повторить исходную операцию</button>}
      <button type="button" disabled={busy} onClick={() => { clearProposalPending(); setPending(null); }}>Результат сверён</button>
    </div>}
    {!pending && <button type="button" disabled={disabled || busy || !supported || !timedDraft}
      onClick={() => timedDraft && execute(timedDraft)} title="Создать рейсы из показанного состава; сервер повторно проверит заявки и машины">
      {busy ? "Создание рейсов…" : "Создать рейсы из предложения"}
    </button>}
    {message && <div role="status">{message}</div>}
  </section>;
}
