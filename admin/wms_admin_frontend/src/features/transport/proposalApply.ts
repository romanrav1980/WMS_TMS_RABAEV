import { API_BASE, ApiRequestError, apiFetch, currentSessionCredentials } from "../../api";

export type ProposalRoute = { vehicle_id: number; vehicle_num: string; stops: string[]; departure_min?: number };
export type ProposalDraft = { shipment_date: string; routes: ProposalRoute[]; dock: string | null; source_plan_id?: number; calculation_basis?: "STRAIGHT_LINE_TRAINING" };
export type PendingProposal = { endpoint: "sns-demo/apply" | "planner/apply-edited"; operation_id: string; draft: ProposalDraft };
const key = () => "retailcase.transport.proposal.pending:" + JSON.stringify([API_BASE, currentSessionCredentials().username]);

export function readProposalPending(): PendingProposal | null {
  try { const raw = localStorage.getItem(key()); return raw ? JSON.parse(raw) as PendingProposal : null; } catch { return null; }
}

export function clearProposalPending(): void { localStorage.removeItem(key()); }

/** A lost response can only be retried using the exact same operation and body. */
export async function applyProposal(endpoint: PendingProposal["endpoint"], draft: ProposalDraft): Promise<{ tasks_created: number }> {
  const previous = readProposalPending();
  if (previous && (previous.endpoint !== endpoint || JSON.stringify(previous.draft) !== JSON.stringify(draft)))
    throw new Error("Исход предыдущего применения не подтверждён. Сверьте рейсы или повторите исходное предложение.");
  const intent = previous || { endpoint, operation_id: crypto.randomUUID(), draft };
  const raw = JSON.stringify(intent);
  try { localStorage.setItem(key(), raw); if (localStorage.getItem(key()) !== raw) throw new Error("verify"); }
  catch { throw new Error("Не удалось сохранить ключ и состав операции. Применение не отправлено."); }
  try {
    const result = await apiFetch<{ tasks_created: number }>(`/api/admin/transport/${endpoint}`, {
      method: "POST", body: JSON.stringify({ operation_id: intent.operation_id, ...intent.draft }),
    });
    clearProposalPending();
    return result;
  } catch (error) {
    if (!previous && error instanceof ApiRequestError && error.status >= 400 && error.status < 500) clearProposalPending();
    throw error;
  }
}
