import { useRef } from "react";
import { DriverSelect, type DriverChoice } from "./DriverSelect";
import { useVehicleAvailability } from "./useVehicleAvailability";

export function EditDriverSelect({ drivers, value, onChange, date, time, tripId, warehouseId, snsAddresses, vehicle, originalPair, vehicles, onVehicleChange }: {
  drivers: DriverChoice[]; value: number | null; onChange: (value: number | null) => void; date: string; time: string; tripId: number; warehouseId: number | null; snsAddresses: Record<string, { city?: string; district?: string; address?: string }>;
  vehicle: string; originalPair: string | null; vehicles: string[]; onVehicleChange: (number: string) => void;
}) {
  const { avail, availError } = useVehicleAvailability(date, time, 0);
  const automaticVehicle = useRef(originalPair === vehicle ? vehicle : null);
  return <><span className="dispatch-avail-warn" role="status">При назначении сервер проверяет пересечения и полноту планов водителя и машины.</span><DriverSelect drivers={drivers} value={value} onChange={onChange} date={date} time={time} availability={avail} excludeTripId={tripId} warehouseId={warehouseId} snsAddresses={snsAddresses} onPairedVehicle={number => {
    if (number && automaticVehicle.current === vehicle && vehicles.includes(number)) { automaticVehicle.current = number; onVehicleChange(number); }
  }} />
    {availError && <span className="dispatch-avail-warn">{availError}</span>}</>;
}
