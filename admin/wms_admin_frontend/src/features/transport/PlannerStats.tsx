import { QuantityOrigin } from "./QuantityOrigin";

type Order = { ST_NUMBER: string; PALLETS_COUNT: number; WEIGHT_KG: number | null; WEIGHT_ORIGIN?: string | null };

export function PlannerStats({ ordersCount, orders, hasSns, missingCoordinates, selected }: {
  ordersCount: number; orders: Order[]; hasSns: boolean; missingCoordinates: number; selected: number;
}) {
  const pallets=orders.filter(order=>!order.ST_NUMBER.startsWith("SNSD-")).reduce((sum,order)=>sum+order.PALLETS_COUNT,0);
  const weight=orders.some(order=>order.WEIGHT_KG==null)?null:orders.reduce((sum,order)=>sum+(order.WEIGHT_KG??0),0);
  return <div className="planner-stat-block">
    <div className="planner-stat-row"><span>Всего СТ</span><b>{ordersCount}</b></div>
    <div className="planner-stat-row"><span>На карте</span><b>{orders.length}</b></div>
    <div className="planner-stat-row"><span>{hasSns?"Паллет вне СНС":"Паллет"}</span><b>{pallets}</b></div>
    <div className="planner-stat-row"><span>Вес, кг</span><b><QuantityOrigin value={weight==null?"нет данных":weight.toFixed(0)} origin={orders.find(order=>order.WEIGHT_ORIGIN?.startsWith("ESTIMATED"))?.WEIGHT_ORIGIN} /></b></div>
    {missingCoordinates>0&&<div className="planner-stat-row planner-stat-warn"><span>Нет или не подтверждены</span><b>{missingCoordinates}</b></div>}
    {selected>0&&<div className="planner-stat-row" title="Автоплан использует только выделенные заявки"><span>На карте выделено</span><b>{selected}</b></div>}
  </div>;
}
