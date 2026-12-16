export interface IrrigacaoConfig {
  bombaVazaoLitrosMinuto: number | null;
  timezone: string;
  topicBomba: string;
  topicBombaStatus: string;
}

const parseVazao = (value?: string): number | null => {
  if (!value || value.trim() === "") return null;
  const num = Number(value);
  return isNaN(num) || num <= 0 ? null : num;
};

export const IRRIGACAO_CONFIG: IrrigacaoConfig = {
  // Vazão em litros por minuto (LPM). Caso não esteja configurada, permanece null
  bombaVazaoLitrosMinuto: parseVazao(
    process.env.BOMBA_VAZAO_LITROS_MINUTO || process.env.VAZAO_BOMBA_LPM
  ),
  timezone: process.env.APP_TIMEZONE || "America/Sao_Paulo",
  topicBomba: process.env.MQTT_TOPIC_BOMBA || "limoeiro/agro/irrigacao/setor1/bomba",
  topicBombaStatus:
    process.env.MQTT_TOPIC_BOMBA_STATUS || "limoeiro/agro/irrigacao/setor1/bomba/status",
};
