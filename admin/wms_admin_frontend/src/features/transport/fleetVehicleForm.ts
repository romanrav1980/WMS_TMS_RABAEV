export type FleetVehicleForm = {
  num_plat: string; transtype_id: string; max_weight_kg: string; max_pallets: string;
  max_volume_m3: string; sobstvennyy: boolean; doverennost_ot: string;
};

export function vehicleFormPayload(form: FleetVehicleForm) {
  return {
    num_plat: form.num_plat.trim(), transtype_id: form.transtype_id || null,
    max_weight_kg: form.max_weight_kg ? Number(form.max_weight_kg) : null,
    max_pallets: form.max_pallets ? Number(form.max_pallets) : null,
    max_volume_m3: form.max_volume_m3 ? Number(form.max_volume_m3) : null,
    sobstvennyy: form.sobstvennyy, doverennost_ot: form.doverennost_ot.trim() || null,
  };
}
