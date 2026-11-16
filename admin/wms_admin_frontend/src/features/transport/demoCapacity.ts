type Cargo = { weight: number };
type Vehicle = { MAX_WEIGHT_KG: number | null };

/** These are preliminary UI checks; the server validates actual availability and capacity. */
export function demoCapacityWarnings(selected: Array<{ route: Cargo[]; vehicle?: Vehicle }>, limitTons: number): string[] {
  return selected.flatMap(({route, vehicle}, i) => {
    const weight = route.reduce((sum, order) => sum + order.weight, 0), messages: string[] = [];
    if (weight > limitTons * 1000) messages.push(`Рейс ${i + 1}: ${weight.toLocaleString("ru-RU")} кг превышает условный предел ${limitTons} т.`);
    if (vehicle && !(Number(vehicle.MAX_WEIGHT_KG) > 0)) messages.push(`Рейс ${i + 1}: грузоподъёмность машины не указана.`);
    else if (vehicle && weight > Number(vehicle.MAX_WEIGHT_KG)) messages.push(`Рейс ${i + 1}: ${weight.toLocaleString("ru-RU")} кг превышает грузоподъёмность машины ${Number(vehicle.MAX_WEIGHT_KG).toLocaleString("ru-RU")} кг.`);
    return messages;
  });
}
