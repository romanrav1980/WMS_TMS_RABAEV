"""Build an explicit road matrix for a single, configured warehouse without cache writes."""
from typing import Any
from ..domain.road_matrix import matrix, number, validate_points


def _block(values: Any, rows: int, columns: int, maximum: int) -> list[list[float]]:
    if not isinstance(values, list) or len(values) != rows or any(not isinstance(row, list) or len(row) != columns for row in values):
        raise ValueError("ROAD_MATRIX_DIMENSION_MISMATCH")
    return [[number(value, maximum) for value in row] for row in values]


def live_road_costs(orders: list[Any], origin: dict | None, provider: Any) -> tuple[dict, dict, str]:
    if not origin or not origin.get("configured") or not origin.get("depot_address"):
        raise ValueError("VRP_ROAD_DEPOT_REQUIRED")
    entries = [(origin["depot_address"], (float(origin["latitude"]), float(origin["longitude"])))]
    entries.extend((o.addr, (float(o.lat), float(o.lon))) for o in orders)
    by_address: dict[str, tuple[float, float]] = {}
    for address, point in entries:
        if not address or (address in by_address and by_address[address] != point):
            raise ValueError("VRP_ROAD_ADDRESS_COORDINATE_CONFLICT")
        by_address[address] = point
    addresses = list(by_address)
    points = list(by_address.values())
    if len(points) > 501:
        raise ValueError("Выберите до 500 заявок и рассчитайте остальные отдельной группой")
    distances, durations = {}, {}
    size = len(points)
    if size <= 50:
        validate_points(points)
        raw_distances, raw_durations = provider.build_cost_matrix(points)
        blocks = [(0, 0, matrix(raw_distances, size, 100000), matrix(raw_durations, size, 10080))]
    else:
        for start in range(0, size, 200):
            validate_points(points[start:start + 200])
        blocks = ((i, j, *_road_block(provider, points[i:i + 50], points[j:j + 50]))
                  for i in range(0, size, 50) for j in range(0, size, 50))
    for i, j, distance_rows, duration_rows in blocks:
        for offset_i, row in enumerate(distance_rows):
            for offset_j, km in enumerate(row):
                a, b = i + offset_i, j + offset_j
                minutes = duration_rows[offset_i][offset_j]
                if a == b:
                    continue
                distances[(addresses[a], addresses[b])] = km
                durations[(addresses[a], addresses[b])] = minutes
    return distances, durations, provider.name


def _road_block(provider: Any, sources: list[tuple[float, float]], targets: list[tuple[float, float]]) -> tuple[list[list[float]], list[list[float]]]:
    distances, durations = provider.build_rect_cost_matrix(sources, targets)
    return _block(distances, len(sources), len(targets), 100000), _block(durations, len(sources), len(targets), 10080)
