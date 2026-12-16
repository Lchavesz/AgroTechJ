import { IRRIGACAO_CONFIG } from "../../../config/irrigacao";
import { obterIntervaloDia, obterIntervaloMes } from "../../../shared/utils/dateUtils";
import { IHistoricoIrrigacaoRepository } from "../repositories/IHistoricoIrrigacaoRepository";
import {
  normalizarFazenda,
  normalizarSetor,
} from "../../../shared/utils/normalizacao";

export interface ConsultarConsumoFiltros {
  fazenda?: string;
  setor?: string;
  dataReferencia?: Date;
}

export interface MetricasPeriodo {
  totalLitros: number;
  totalMetrosCubicos: number;
  totalTempoSegundos: number;
  totalTempoFormatado: string;
  totalCiclosConcluidos: number;
  periodo: {
    inicio: string;
    fim: string;
  };
}

export interface RelatorioConsumoResponse {
  fazenda: string | null;
  setor: string | null;
  fusoHorario: string;
  regraCorte: string;
  hoje: MetricasPeriodo;
  mesAtual: MetricasPeriodo;
}

export class ConsultarConsumoService {
  constructor(
    private readonly historicoRepository: IHistoricoIrrigacaoRepository,
    private readonly fusoHorario: string = IRRIGACAO_CONFIG.timezone
  ) {}

  async executar(filtros: ConsultarConsumoFiltros = {}): Promise<RelatorioConsumoResponse> {
    const dataRef = filtros.dataReferencia || new Date();
    const fazenda = filtros.fazenda ? normalizarFazenda(filtros.fazenda) : undefined;
    const setor = filtros.setor ? normalizarSetor(filtros.setor) : undefined;

    // 1. Intervalos de data para o Dia e para o Mês no fuso especificado
    const intervaloDia = obterIntervaloDia(dataRef, this.fusoHorario);
    const intervaloMes = obterIntervaloMes(dataRef, this.fusoHorario);

    // 2. Consulta paralela das agregações apenas de irrigações concluídas
    const [consumoDia, consumoMes] = await Promise.all([
      this.historicoRepository.obterConsumoPeriodo(
        intervaloDia.inicio,
        intervaloDia.fim,
        fazenda,
        setor
      ),
      this.historicoRepository.obterConsumoPeriodo(
        intervaloMes.inicio,
        intervaloMes.fim,
        fazenda,
        setor
      ),
    ]);

    return {
      fazenda: fazenda || null,
      setor: setor || null,
      fusoHorario: this.fusoHorario,
      regraCorte:
        "O volume e tempo de ciclos que cruzam a meia-noite são contabilizados no período onde a irrigação foi iniciada (iniciadoEm). Apenas irrigações com status CONCLUIDA são somadas.",
      hoje: {
        totalLitros: consumoDia.totalLitros,
        totalMetrosCubicos: Number((consumoDia.totalLitros / 1000).toFixed(3)),
        totalTempoSegundos: consumoDia.totalSegundos,
        totalTempoFormatado: this.formatarSegundos(consumoDia.totalSegundos),
        totalCiclosConcluidos: consumoDia.totalCiclosConcluidos,
        periodo: {
          inicio: intervaloDia.inicio.toISOString(),
          fim: intervaloDia.fim.toISOString(),
        },
      },
      mesAtual: {
        totalLitros: consumoMes.totalLitros,
        totalMetrosCubicos: Number((consumoMes.totalLitros / 1000).toFixed(3)),
        totalTempoSegundos: consumoMes.totalSegundos,
        totalTempoFormatado: this.formatarSegundos(consumoMes.totalSegundos),
        totalCiclosConcluidos: consumoMes.totalCiclosConcluidos,
        periodo: {
          inicio: intervaloMes.inicio.toISOString(),
          fim: intervaloMes.fim.toISOString(),
        },
      },
    };
  }

  private formatarSegundos(segundos: number): string {
    const horas = Math.floor(segundos / 3600);
    const minutos = Math.floor((segundos % 3600) / 60);
    const segs = segundos % 60;
    return `${horas}h ${minutos}m ${segs}s`;
  }
}
