type TimeInfo = { ORDER_EXPECTED_TIME?: string | null; ORDER_EXPECTED_TIME_DATE?: string | null; ORDER_EXPECTED_TIME_SOURCE?: string | null; TIME_WINDOW_ORIGIN?: string | null; TIME_WINDOW_SOURCE_FROM?: string | null; TIME_WINDOW_SOURCE_TO?: string | null };

function clock(value?: string | null) {
  if (!value) return "—";
  return value.includes("T") || value.includes(" ") ? value.slice(11, 16) : value.slice(0, 5);
}

export function SnsOrderTime({ info }: { info: TimeInfo }) {
  const expected = info.ORDER_EXPECTED_TIME_SOURCE === "EXPORT1" && info.ORDER_EXPECTED_TIME;
  return <div style={{fontSize:11, lineHeight:1.4}}>
    <div>{expected ? `Ожидаемое время поставки (EXPORT1): ${info.ORDER_EXPECTED_TIME} (${info.ORDER_EXPECTED_TIME_DATE || "дата не указана"})` : "Ожидаемое время поставки: нет однозначных данных"}</div>
    <div>{info.TIME_WINDOW_ORIGIN === "ORACLE" ? `Окно Oracle: ${clock(info.TIME_WINDOW_SOURCE_FROM)}–${clock(info.TIME_WINDOW_SOURCE_TO)}` : info.TIME_WINDOW_ORIGIN?.startsWith("PARTIAL") ? `Окно указано частично: ${clock(info.TIME_WINDOW_SOURCE_FROM)}–${clock(info.TIME_WINDOW_SOURCE_TO)}; требуется уточнение` : "Тайм-слот не указан"}</div>
  </div>;
}
