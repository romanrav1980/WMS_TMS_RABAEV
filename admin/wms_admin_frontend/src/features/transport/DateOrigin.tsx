export function DateOrigin({ origin }: { origin?: string | null }) {
  const confirmed = origin === "VBAK_VDATU";
  const actual = origin === "ACTUAL_DELIVERY_FALLBACK";
  return <span title={confirmed ? "Дата совпадает с VBAK-VDATU по связи с заказом" : actual ? "Вместо даты заказа использована однозначная фактическая дата сдачи BLC" : "Дата не подтверждена VBAK: связь неполная, неоднозначная или данные изменились"}
    style={{display:"inline-block", marginLeft:4, padding:"1px 4px", borderRadius:3, fontSize:11, fontWeight:600, background:confirmed ? "#dcfce7" : "#fff0d5", color:confirmed ? "#14532d" : "#713b00", whiteSpace:"nowrap"}}>
    {confirmed ? "VBAK" : actual ? "по факту BLC" : "дата не подтверждена"}
  </span>;
}
