import { useState } from "react";
import { API_BASE, ApiRequestError, apiFetch, currentSessionCredentials } from "../../api";
export type Result = { candidates_checked: number; feasible_candidates: number; road_provider: string; source_hash: string; road_signature: string;
  best: { st_numbers: string[]; return_at: string; default_sleep_used: boolean; rotation_known: boolean; outside_current_plan: boolean } };

type Request = { operation_id: string; warehouse_id: number; driver_id: number; vehicle_id: number; day: string; departure: string; time_zone: string; st_numbers: string[]; expected_order: string[]; source_hash: string; road_signature: string };
type Receipt = { trip_id: number; return_at: string };
type Pending = { body: Request; attempted: boolean };

export function useMultidayApply({result,warehouse,vehicle,driver,day,departure,zone,selected,setResult,setError,setBusy}: {
  result: Result | null; warehouse: number | null; vehicle: number; driver: number; day: string; departure: string; zone: string; selected: string[];
  setResult: (value: Result | null) => void; setError: (value: string) => void; setBusy: (value: boolean) => void;
}) {
  const [receipt,setReceipt]=useState<Receipt|null>(null);
  const key="retailcase.multiday.pending:"+JSON.stringify([API_BASE,currentSessionCredentials().username]);
  const [pending,setPending]=useState<Pending|null>(()=>{try { const raw=localStorage.getItem(key);return raw ? JSON.parse(raw) as Pending : null; } catch { return null; }});
  const settle=(item: Pending, value: Receipt)=>{
    const raw=localStorage.getItem(key);
    const stored=raw ? JSON.parse(raw) as Pending : null;
    if(stored?.body.operation_id===item.body.operation_id) {localStorage.removeItem(key);setPending(null);}
    else setPending(stored);
    setReceipt(value);setResult(null);setError("");
  };
  const send=async(item: Pending)=>{
    setBusy(true);setError("");
    try {
      if(!navigator.locks) throw new Error("Браузер не поддерживает безопасную отправку.");
      await navigator.locks.request(key,{ifAvailable:true},async lock=>{
      if(!lock) throw new Error("Запрос уже отправляется в другой вкладке.");
      const stored=localStorage.getItem(key);
      if(!stored) throw new Error("Сохранённый запрос уже завершён в другой вкладке.");
      const current=JSON.parse(stored) as Pending;
      if(current.body.operation_id!==item.body.operation_id) throw new Error("Сохранённый запрос изменился.");
      const updated={...current,attempted:true},raw=JSON.stringify(updated);
      localStorage.setItem(key,raw);
      if(localStorage.getItem(key)!==raw) throw new Error("Не удалось сохранить запрос на этом устройстве.");
      setPending(updated);
      try {
        const value=await apiFetch<Receipt>("/api/transport/preflight/unassigned-multiday-plans",{method:"POST",body:JSON.stringify(current.body)});
        settle(updated,value);
      } catch(e) {
        if(!current.attempted && e instanceof ApiRequestError && (e.status===409||e.status===422)) {
          localStorage.removeItem(key);setPending(null);setResult(null);
          setError(e.detail && typeof e.detail==="object" && "message" in e.detail ? String(e.detail.message) : "Создание отклонено. Рассчитайте маршрут снова.");
        } else setError("Результат создания не подтверждён. Проверьте результат или повторите сохранённый запрос.");
      }
      });
    } catch(e) {
      setError(e instanceof Error ? e.message : "Не удалось отправить запрос. Проверьте сохранённый запрос.");
    } finally {setBusy(false);}
  };
  const resolve=async()=>{
    if(!pending)return;setBusy(true);setError("");
    try {const value=await apiFetch<{state:string;result?:Receipt}>("/api/transport/preflight/unassigned-multiday-plans/resolve",{method:"POST",body:JSON.stringify(pending.body)});
      if(value.state==="RECORDED"&&value.result)settle(pending,value.result);
      else setError("Квитанция пока не найдена: запрос может ещё выполняться. Повторите только сохранённый запрос.");
    } catch {setError("Не удалось проверить результат. Сохранённый запрос остаётся на устройстве.");} finally {setBusy(false);}
  };
  const create=async()=>{
    if(!result||!warehouse||!vehicle||pending)return;
    const item: Pending={attempted:false,body:{operation_id:crypto.randomUUID(),warehouse_id:warehouse,driver_id:driver,vehicle_id:vehicle,day,departure,time_zone:zone,st_numbers:selected,expected_order:result.best.st_numbers,source_hash:result.source_hash,road_signature:result.road_signature}};
    try {
      if(!navigator.locks) throw new Error();
      const saved=await navigator.locks.request(key,{ifAvailable:true},async lock=>{
        if(!lock) throw new Error();
        const existing=localStorage.getItem(key);
        if(existing){setPending(JSON.parse(existing) as Pending);return false;}
        const raw=JSON.stringify(item);localStorage.setItem(key,raw);if(localStorage.getItem(key)!==raw)throw new Error();
        setPending(item);return true;
      });
      if(saved)void send(item);else setError("Сначала завершите ранее сохранённый запрос.");
    }
    catch {setError("Не удалось сохранить запрос на устройстве; рейс не отправлен.");}
  };
  return {pending,receipt,send,resolve,create};
}
