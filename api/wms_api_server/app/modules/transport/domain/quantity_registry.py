"""Interpret durable origin against current unrounded source quantities."""
from decimal import Decimal
from typing import Any


def same_number(left: Any, right: Any) -> bool:
    return (left is None and right is None) or (
        left is not None and right is not None and Decimal(str(left)) == Decimal(str(right)))


def current_origins(saved: dict[str, Any], current: dict[str, Any]) -> dict[str, str]:
    boxes_changed = not same_number(saved.get('SNAP_QUANTITY'), current.get('QUANTITY')) or saved.get('SNAP_EI') != current.get('EI')
    weight_changed = not same_number(saved.get('SNAP_WEIGHT'), current.get('ORDER_WEIGHT'))
    volume_changed = (not same_number(saved.get('SNAP_TARESIZE'), current.get('TARESIZE')) or
                      not same_number(saved.get('SNAP_PACK_COUNT'), current.get('PACK_COUNT')))
    result = {}
    for metric, changed in (('BOXES', boxes_changed), ('WEIGHT', weight_changed), ('VOLUME', volume_changed)):
        origin = str(saved[metric + '_ORIGIN'])
        if origin == 'ESTIMATED_GLOBAL_MEDIAN_BOXES' and boxes_changed:
            changed = True
        result[metric + '_ORIGIN'] = 'STALE_UNVERIFIED' if changed else origin
    return result
