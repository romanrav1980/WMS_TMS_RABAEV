import { divIcon } from "leaflet";
import { memo } from "react";
import { Marker, Popup } from "react-leaflet";
import branches from "./snsBranchContacts.json";

export type SupplyChain = "all" | "tobacco" | "drinks" | "branch";
type SupplyOrder = { ST_NUMBER: string; SNS_SOURCE_KINDS?: string[] };
export type MapSource = { name: string; address?: string; confirmed: boolean; position: [number, number] };

// The source project's overview uses city-level positions, not warehouse gates.
const hubs: { name: string; chain: "tobacco" | "drinks"; position: [number, number]; address?: string }[] = [
  { name: "Грандо · Санкт-Петербург", chain: "tobacco", position: [59.9386, 30.3141] },
  { name: "Москва · район Дмитрова", chain: "tobacco", position: [56.3477, 37.5203] },
  { name: "Краснодар", chain: "tobacco", position: [45.0355, 38.9753] },
  { name: "Самара", chain: "tobacco", position: [53.1959, 50.1002] },
  { name: "Екатеринбург", chain: "tobacco", position: [56.8389, 60.6057] },
  { name: "Новосибирск", chain: "tobacco", position: [55.0084, 82.9357] },
  { name: "Челябинск", chain: "drinks", position: [55.1644, 61.4368] },
  { name: "Новосибирск", chain: "drinks", position: [55.0184, 82.9457] },
  { name: "Воронеж · Масловский", chain: "drinks", position: [51.545875, 39.273949], address: "Воронежская область, Новоусманский район, индустриальный парк Масловский, 1-я Парковая улица, 1" },
];

export function supplySourceOptions(chain: SupplyChain): { source: MapSource; label: string }[] {
  const hubOptions = hubs.filter(hub => chain === "all" || hub.chain === chain).map(hub => ({ source: { name: hub.name, address: hub.address, confirmed: !!hub.address, position: hub.position }, label: `${hub.name} · ${hub.chain === "drinks" ? "напитки" : "сигареты"}${hub.address ? "" : " · ориентир"}` }));
  const branchOptions = chain === "all" || chain === "branch" ? branches.map(branch => ({ source: { name: `Филиал СНС · ${branch.city}`, address: branch.address, confirmed: false, position: [branch.lat, branch.lon] as [number, number] }, label: `Филиал · ${branch.city} · ${branch.address} · контакт` })) : [];
  return [...hubOptions, ...branchOptions];
}

export function matchesSupplyChain(order: SupplyOrder, chain: SupplyChain): boolean {
  if (chain === "all") return true;
  if (chain === "branch") return order.SNS_SOURCE_KINDS?.includes("branch") ?? false;
  return order.ST_NUMBER.startsWith(chain === "drinks" ? "SNSD-DRI-" : "SNSD-TOB-");
}

export function SupplyChainSelect({ value, onChange }: { value: SupplyChain; onChange: (value: SupplyChain) => void }) {
  return <label className="dispatch-supply-select">Цепочка <select aria-label="Цепочка поставок" title="Показать заявки и хабы выбранной цепочки" value={value} onChange={e => onChange(e.target.value as SupplyChain)}>
    <option value="all">Все цепочки</option><option value="tobacco">Сигареты</option><option value="drinks">Напитки</option><option value="branch">Только с филиалов</option>
  </select></label>;
}

export const SupplyHubs = memo(function SupplyHubs({ chain, day, onSelectSource }: { chain: SupplyChain; day: string; onSelectSource?: (source: MapSource) => void }) {
  return <>{hubs.filter(hub => chain === "all" || hub.chain === chain).map(hub => <Marker key={`${hub.chain}:${hub.name}`} position={hub.position} zIndexOffset={1000} eventHandlers={{ click: () => onSelectSource?.({ name: hub.name, address: hub.address, confirmed: !!hub.address, position: hub.position }) }} title={`Хаб ${hub.name} — ${hub.address ? "адрес, указанный владельцем" : "ориентир в городе"}`} icon={divIcon({ className: `dispatch-hub-icon ${hub.chain}`, html: '<span class="dispatch-hub-star" aria-hidden="true">★</span>', iconSize: [32, 32], iconAnchor: [16, 16] })}>
    <Popup><strong>{hub.name}</strong><p>{hub.chain === "drinks" ? "Цепочка напитков" : "Сигаретная цепочка"}</p>{hub.address ? <><p>{hub.address}</p><p>Склад и грузовой въезд подтверждены владельцем. Маркер установлен по координатам адреса.</p></> : <p>Городской ориентир, адрес и въезд склада не подтверждены. Источник: проект «График поставок».</p>}{onSelectSource && <button type="button" onClick={() => onSelectSource({ name: hub.name, address: hub.address, confirmed: !!hub.address, position: hub.position })}>Выбрать источник</button>} <a href={`?page=planner&date=${encodeURIComponent(day)}`} title="Открыть планировщик и выбрать склад отправления">Выбрать склад в планировщике →</a></Popup>
  </Marker>)}{(chain === "all" || chain === "branch") && branches.map((branch, index) => <Marker key={`branch:${index}`} position={[branch.lat, branch.lon]} eventHandlers={{ click: () => onSelectSource?.({ name: `Филиал СНС · ${branch.city}`, address: branch.address, confirmed: false, position: [branch.lat, branch.lon] }) }} title={`Контакт филиала СНС · ${branch.city}`} icon={divIcon({ className: "dispatch-branch-icon", html: "Ф", iconSize: [22, 22], iconAnchor: [11, 11] })}>
    <Popup><strong>Филиал СНС · {branch.city}</strong><p>{branch.address}</p><p>Адрес контакта филиала; склад и въезд не подтверждены.</p>{onSelectSource && <button type="button" onClick={() => onSelectSource({ name: `Филиал СНС · ${branch.city}`, address: branch.address, confirmed: false, position: [branch.lat, branch.lon] })}>Выбрать источник</button>}</Popup>
  </Marker>)}</>;
});
