import { divIcon } from "leaflet";
import { Marker, Polyline } from "react-leaflet";
import type { NearbyOrder } from "./manualNearby";

function Arrow({ from, to, confirmed }: { from: NearbyOrder; to: NearbyOrder; confirmed: boolean }) {
  if (from.LAT == null || from.LON == null || to.LAT == null || to.LON == null) return null;
  const a: [number, number] = [from.LAT, from.LON], b: [number, number] = [to.LAT, to.LON];
  const samePoint = a[0] === b[0] && a[1] === b[1];
  if (samePoint && confirmed) return null;
  const middle: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const angle = Math.atan2(-(b[0] - a[0]), (b[1] - a[1]) * Math.cos((a[0] + b[0]) * Math.PI / 360)) * 180 / Math.PI;
  const kind = confirmed ? "confirmed" : "suggested";
  return <>{!samePoint && <Polyline positions={[a, b]} interactive={false} pathOptions={{ color: confirmed ? "#14532d" : "#ff8a00", weight: confirmed ? 3 : 2, dashArray: confirmed ? undefined : "5 7", opacity: 0.85 }} />}
    <Marker position={confirmed ? middle : b} interactive={false} keyboard={false} zIndexOffset={1500} icon={divIcon({ className: `manual-route-arrow ${kind}`, html: `<span style="transform:rotate(${confirmed ? angle : 90}deg)">➤</span>`, iconSize: [28, 28], iconAnchor: confirmed ? [14, 14] : [14, 45] })} />
  </>;
}

export function ManualRouteArrows({ selected, candidates }: { selected: NearbyOrder[]; candidates: NearbyOrder[] }) {
  const last = selected[selected.length - 1];
  const unique = [...new Map(candidates.map(order => [`${order.LAT}:${order.LON}`, order])).values()];
  return <>{selected.slice(1).map((order, index) => <Arrow key={`chosen:${index}:${order.ST_NUMBER}`} from={selected[index]} to={order} confirmed />)}
    {last && unique.map(order => <Arrow key={`suggested:${order.ST_NUMBER}`} from={last} to={order} confirmed={false} />)}
  </>;
}
