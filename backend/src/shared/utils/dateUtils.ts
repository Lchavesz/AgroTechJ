/**
 * Utilitários de cálculo de intervalos de data respeitando fuso horário
 */

export interface IntervaloData {
  inicio: Date;
  fim: Date;
}

/**
 * Retorna o início (00:00:00.000) e o fim (23:59:59.999) do dia atual no fuso especificado.
 */
export function obterIntervaloDia(
  dataReferencia: Date = new Date(),
  fusoHorario: string = "America/Sao_Paulo"
): IntervaloData {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: fusoHorario,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const parts = formatter.formatToParts(dataReferencia);
  const year = parts.find((p) => p.type === "year")?.value || "1970";
  const month = parts.find((p) => p.type === "month")?.value || "01";
  const day = parts.find((p) => p.type === "day")?.value || "01";

  // Cria a data local no início do dia e fim do dia no formato ISO com offset
  // Usamos Date.parse com a representação localizada para evitar dependências externas pesadas
  const tzOffsetMs = obterOffsetTimezoneMs(dataReferencia, fusoHorario);

  const inicioUtcTimestamp =
    Date.UTC(Number(year), Number(month) - 1, Number(day), 0, 0, 0, 0) -
    tzOffsetMs;
  const fimUtcTimestamp =
    Date.UTC(Number(year), Number(month) - 1, Number(day), 23, 59, 59, 999) -
    tzOffsetMs;

  return {
    inicio: new Date(inicioUtcTimestamp),
    fim: new Date(fimUtcTimestamp),
  };
}

/**
 * Retorna o início (dia 1 00:00:00.000) e o fim (último dia 23:59:59.999) do mês atual no fuso especificado.
 */
export function obterIntervaloMes(
  dataReferencia: Date = new Date(),
  fusoHorario: string = "America/Sao_Paulo"
): IntervaloData {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: fusoHorario,
    year: "numeric",
    month: "2-digit",
  });

  const parts = formatter.formatToParts(dataReferencia);
  const year = Number(parts.find((p) => p.type === "year")?.value || "1970");
  const month = Number(parts.find((p) => p.type === "month")?.value || "1");

  // Próximo mês dia 0 dá o último dia do mês corrente
  const ultimoDia = new Date(year, month, 0).getDate();

  const tzOffsetMs = obterOffsetTimezoneMs(dataReferencia, fusoHorario);

  const inicioUtcTimestamp =
    Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - tzOffsetMs;
  const fimUtcTimestamp =
    Date.UTC(year, month - 1, ultimoDia, 23, 59, 59, 999) - tzOffsetMs;

  return {
    inicio: new Date(inicioUtcTimestamp),
    fim: new Date(fimUtcTimestamp),
  };
}

/**
 * Calcula o offset em milissegundos para o fuso horário em uma data específica.
 */
function obterOffsetTimezoneMs(data: Date, fusoHorario: string): number {
  const utcDate = new Date(data.toLocaleString("en-US", { timeZone: "UTC" }));
  const tzDate = new Date(data.toLocaleString("en-US", { timeZone: fusoHorario }));
  return tzDate.getTime() - utcDate.getTime();
}
