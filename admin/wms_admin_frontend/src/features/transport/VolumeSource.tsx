export function VolumeSource({ source, value }: { source?: string | null; value?: number | string | null }) {
  if (value == null || value === "") return null;
  if (source === "SNS_DEMO") return <span title="Учебное допущение, не характеристика реальной машины"> · учебное значение</span>;
  if (source === "USER_ENTERED") return <span title="Норматив введён пользователем"> · введено пользователем</span>;
  return <span title="Источник норматива отсутствует"> · источник не указан</span>;
}
