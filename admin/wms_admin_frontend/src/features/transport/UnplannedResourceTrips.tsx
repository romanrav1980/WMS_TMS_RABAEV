import { ApiRequestError } from "../../api";

export function unplannedLoadError(error: unknown, fallback: string): string {
  return error instanceof ApiRequestError && typeof error.detail === "object" && error.detail !== null &&
    "code" in error.detail && error.detail.code === "GANTT_UNPLANNED_BOUND"
    ? "Слишком много рейсов без полного времени. Выберите более короткий период."
    : fallback;
}

export type UnplannedResourceTrip = {
  trip_id: number;
  driver_id: number | null;
  driver_name: string | null;
  vehicle: string | null;
  shipment_day: string;
};

export function UnplannedResourceTrips({trips, onOpenTrip}: {
  trips: UnplannedResourceTrip[];
  onOpenTrip?: (day: string, trip: number) => void;
}) {
  if (!trips.length) return null;
  return <details className="dispatch-avail-warn" aria-label="Рейсы без полного интервала">
    <summary><strong>Интервал не определён: {trips.length} · показать рейсы</strong></summary>
    <p>У этих рейсов отсутствуют операции или часть времени. Откройте рейс и рассчитайте план; полосу до этого не показываем. Рейсы без времени, отправленные до выбранного периода, здесь не перечислены.</p>
    {trips.map(trip => <div key={trip.trip_id}>
      <button type="button" onClick={() => onOpenTrip?.(trip.shipment_day, trip.trip_id)} disabled={!onOpenTrip}>
        Рейс #{trip.trip_id} · {trip.shipment_day}
      </button>{" "}{trip.driver_name || "Водитель не назначен"} · {trip.vehicle || "Машина не назначена"}
    </div>)}
  </details>;
}
