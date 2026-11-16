import { useEffect, useMemo, useRef, useState } from "react";
import { ApiRequestError, apiFetch } from "../../api";
import { useMultidayApply, type Result } from "./useMultidayApply";

type Order = { ST_NUMBER: string; ADDR: string | null };
type Driver = { ID: number; FULL_NAME: string | null };
type Vehicle = { ID: number; NUM_PLAT: string; BLOCKED: number | null };


export function UnassignedMultidayPreview({ warehouse, day, orders }: {warehouse: number | null; day: string; orders: Order[]}) {
  const [open,setOpen]=useState(false),[drivers,setDrivers]=useState<Driver[]>([]),[query,setQuery]=useState(""),[driver,setDriver]=useState(0);
  const [orderQuery,setOrderQuery]=useState(""),[selected,setSelected]=useState<string[]>([]),[departure,setDeparture]=useState("08:00");
  const [zone,setZone]=useState("Europe/Moscow"),[result,setResult]=useState<Result|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const [vehicles,setVehicles]=useState<Vehicle[]>([]),[vehicle,setVehicle]=useState(0);
  const active=useRef<AbortController|null>(null),revision=useRef(0);
  const orderKey=JSON.stringify(orders);
  const invalidate=() => { revision.current++;active.current?.abort();active.current=null;setBusy(false);setResult(null);setError(""); };
  useEffect(()=>{ invalidate();setSelected([]); },[warehouse,day,orderKey]);
  useEffect(()=>()=>{revision.current++;active.current?.abort();},[]);
  useEffect(()=>{
    if(!open)return;let alive=true;setDrivers([]);setDriver(0);invalidate();
    apiFetch<Driver[]>("/api/admin/transport/drivers",{cache:"no-store"}).then(rows=>{if(alive)setDrivers(rows);})
      .catch(()=>{if(alive){setDrivers([]);setDriver(0);invalidate();setError("Не удалось загрузить доступных водителей.");}});
    apiFetch<Vehicle[]>("/api/admin/transport/vehicles/full",{cache:"no-store"}).then(rows=>{if(alive)setVehicles(rows.filter(v=>!v.BLOCKED&&!!v.ID&&!!v.NUM_PLAT));})
      .catch(()=>{if(alive){setVehicles([]);setError("Не удалось загрузить машины.");}});
    return ()=>{alive=false;};
  },[open]);
  const driverOptions=useMemo(()=>drivers.filter(item=>(item.FULL_NAME||String(item.ID)).toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru"))).slice(0,100),[drivers,query]);
  const orderOptions=useMemo(()=>orders.filter(item=>`${item.ST_NUMBER} ${item.ADDR||""}`.toLocaleLowerCase("ru").includes(orderQuery.trim().toLocaleLowerCase("ru"))).slice(0,100),[orderKey,orderQuery]);
  const calculate=async()=>{
    if(!warehouse||!driver||selected.length<2||selected.length>4||!departure)return;
    invalidate();const token=revision.current,controller=new AbortController();active.current=controller;setBusy(true);
    try {
      const value=await apiFetch<Result>("/api/transport/preflight/unassigned-multiday-order",{method:"POST",signal:controller.signal,body:JSON.stringify({warehouse_id:warehouse,driver_id:driver,day,departure,time_zone:zone,st_numbers:selected})});
      if(revision.current===token)setResult(value);
    } catch(e) { if(revision.current===token){
      const detail=e instanceof ApiRequestError && e.detail && typeof e.detail==="object" && "message" in e.detail ? String(e.detail.message) : "Не удалось рассчитать порядок. Обновите данные и повторите.";
      setError(detail);
    } }
    finally { if(revision.current===token){setBusy(false);active.current=null;} }
  };
  const {pending,receipt,send,resolve,create}=useMultidayApply({result,warehouse,vehicle,driver,day,departure,zone,selected,setResult,setError,setBusy});
  return <details open={open} onToggle={event=>setOpen(event.currentTarget.open)} className="planner-multiday-preview">
    <summary title="Сравнить порядок двух–четырёх свободных заявок на многодневном маршруте" data-help-id="transport.unassigned_multiday">Предварительный многодневный маршрут</summary>
    {pending&&<div role="alert"><p>Есть неподтверждённое создание рейса за {pending.body.day}. Сначала проверьте результат или повторите исходный запрос.</p><button type="button" disabled={busy} onClick={()=>void resolve()} title="Проверить квитанцию" data-help-id="transport.multiday_resolve">Проверить результат</button> <button type="button" disabled={busy} onClick={()=>void send(pending)} title="Повторить исходный запрос" data-help-id="transport.multiday_retry">Повторить запрос</button></div>}
    {receipt&&<p role="status">Создан рейс № {receipt.trip_id}. Проверьте его расписание и допуск диспетчером.</p>}
    <fieldset disabled={!!pending||busy}>
    <p>Выберите до четырёх заявок и водителя. Расчёт не создаёт рейс и не резервирует машину или водителя.</p>
    <label>Поиск заявки <input value={orderQuery} onChange={event=>setOrderQuery(event.target.value)} title="Номер заявки или адрес" data-help-id="transport.multiday_order_search" /></label>
    <div className="planner-multiday-list">{orderOptions.map(item=><label key={item.ST_NUMBER}><input type="checkbox" checked={selected.includes(item.ST_NUMBER)} disabled={!selected.includes(item.ST_NUMBER)&&selected.length>=4} onChange={event=>{invalidate();setSelected(current=>event.target.checked?[...current,item.ST_NUMBER]:current.filter(n=>n!==item.ST_NUMBER));}} /> {item.ST_NUMBER} · {item.ADDR||"адрес не указан"}</label>)}</div>
    <p>Выбрано: {selected.length} из 4.</p>
    <label>Поиск водителя <input value={query} onChange={event=>{invalidate();setDriver(0);setQuery(event.target.value);}} title="Имя или идентификатор водителя" data-help-id="transport.multiday_driver_search" /></label>
    <label>Водитель <select aria-label="Водитель" title="Выберите доступного водителя" data-help-id="transport.multiday_driver" value={driver} onChange={event=>{invalidate();setDriver(Number(event.target.value));}}><option value={0}>Выберите водителя</option>{driverOptions.map(item=><option key={item.ID} value={item.ID}>{item.FULL_NAME||`Водитель #${item.ID}`}</option>)}</select></label>
    <label>Отправление <input type="time" title="Плановое время отправления" data-help-id="transport.multiday_departure" value={departure} onChange={event=>{invalidate();setDeparture(event.target.value);}} /></label>
    <label>Часовой пояс <select title="Часовой пояс плановых дат" data-help-id="transport.multiday_timezone" value={zone} onChange={event=>{invalidate();setZone(event.target.value);}}><option value="Europe/Moscow">Москва</option><option value="UTC">UTC</option><option value="Asia/Tbilisi">Тбилиси</option></select></label>
    <button type="button" disabled={busy||!warehouse||!driver||selected.length<2||!departure} onClick={()=>void calculate()} title="Сравнить все порядки без записи рейса" data-help-id="transport.multiday_compare">{busy?"Сравниваем…":"Сравнить порядок точек"}</button>
    {error&&<p role="alert">{error}</p>}
    {result&&<div role="status"><strong>Предварительный порядок: {result.best.st_numbers.join(" → ")}</strong><p>Возвращение: {new Date(result.best.return_at).toLocaleString("ru-RU",{timeZone:zone})}. Проверено вариантов: {result.candidates_checked}; подходящих: {result.feasible_candidates}.</p>
      {result.best.default_sleep_used&&<p>Для части дней использовано базовое время сна.</p>}{!result.best.rotation_known&&<p>График работы водителя не задан.</p>}{result.best.outside_current_plan&&<p>Для маршрута потребуется расширить плановый интервал.</p>}
      <p>Плановый интервал включает дорогу, ожидание и отдых. Проверьте точку погрузки и итоговое расписание; создание не утверждает рейс.</p>
      <label>Машина <select aria-label="Машина" title="Выберите машину для рейса" data-help-id="transport.multiday_vehicle" value={vehicle} onChange={event=>setVehicle(Number(event.target.value))}><option value={0}>Выберите машину</option>{vehicles.map(v=><option key={v.ID} value={v.ID}>{v.NUM_PLAT}</option>)}</select></label>
      <button type="button" disabled={!vehicle} onClick={()=>void create()} title="Создать рейс по рассчитанному предложению" data-help-id="transport.multiday_create">Создать рейс</button></div>}
    </fieldset>
  </details>;
}
