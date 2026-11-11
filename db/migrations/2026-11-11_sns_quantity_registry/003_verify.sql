select count(*) as total,
       sum(case when boxes_origin='ESTIMATED_GLOBAL_MEDIAN' then 1 else 0 end) as coarse_boxes,
       sum(case when weight_origin like 'ESTIMATED%' then 1 else 0 end) as estimated_weights,
       sum(case when volume_origin like 'ESTIMATED%' then 1 else 0 end) as estimated_volumes
  from RRL_SNS_QUANTITY_ORIGIN
 where source_migration='2026-11-11-sns-quantity-registry';
