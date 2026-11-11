from decimal import Decimal

from api.wms_api_server.app.modules.transport.domain.quantity_registry import current_origins


def test_snapshot_compares_each_metric_and_derived_boxes():
    saved = {'BOXES_ORIGIN': 'ESTIMATED_GLOBAL_MEDIAN', 'WEIGHT_ORIGIN': 'ESTIMATED_GLOBAL_MEDIAN_BOXES',
             'VOLUME_ORIGIN': 'ESTIMATED_GLOBAL_MEDIAN_BOXES', 'SNAP_QUANTITY': Decimal('123'),
             'SNAP_WEIGHT': Decimal('1502.866426'), 'SNAP_TARESIZE': Decimal('7156854.081334'),
             'SNAP_PACK_COUNT': Decimal('1'), 'SNAP_EI': 'КОР'}
    current = {'QUANTITY': 123, 'ORDER_WEIGHT': Decimal('1502.866426'), 'TARESIZE': Decimal('7156854.081334'),
               'PACK_COUNT': 1, 'EI': 'КОР'}
    assert current_origins(saved, current)['BOXES_ORIGIN'] == 'ESTIMATED_GLOBAL_MEDIAN'
    assert set(current_origins(saved, {**current, 'QUANTITY': 124}).values()) == {'STALE_UNVERIFIED'}
    changed = current_origins(saved, {**current, 'ORDER_WEIGHT': Decimal('1502.866427')})
    assert changed['WEIGHT_ORIGIN'] == 'STALE_UNVERIFIED'
    assert changed['VOLUME_ORIGIN'] == 'ESTIMATED_GLOBAL_MEDIAN_BOXES'
