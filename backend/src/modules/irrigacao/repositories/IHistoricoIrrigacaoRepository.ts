import {
  ModoAcionamento,
  StatusIrrigacao,
  TipoMedicaoConsumo,
} from "@prisma/client";

export interface HistoricoIrrigacaoEntity {
  id: string;
  fazenda: string;
  setor: string;
  iniciadoEm: Date;
  finalizadoEm: Date | null;
  duracaoSegundos: number | null;
  consumoLitros: number | null;
  tipoConsumo: TipoMedicaoConsumo;
  modoAcionamento: ModoAcionamento;
  status: StatusIrrigacao;
  vazaoConfigurada: number | null;
  observacao: string | null;
  criadoEm: Date;
  atualizadoEm: Date;
}

export interface IniciarIrrigacaoDTO {
  fazenda: string;
  setor: string;
  modoAcionamento: ModoAcionamento;
  iniciadoEm?: Date;
  observacao?: string;
}

export interface FinalizarIrrigacaoDTO {
  finalizadoEm: Date;
  duracaoSegundos: number;
  consumoLitros: number | null;
  tipoConsumo: TipoMedicaoConsumo;
  status: StatusIrrigacao;
  vazaoConfigurada: number | null;
  observacao?: string | null;
}

export interface FiltrosHistoricoDTO {
  fazenda?: string;
  setor?: string;
  status?: StatusIrrigacao;
  dataInicio?: Date;
  dataFim?: Date;
  pagina?: number;
  limite?: number;
}

export interface ConsumoAgregadoPeriodoDTO {
  totalLitros: number;
  totalSegundos: number;
  totalCiclosConcluidos: number;
}

export interface IHistoricoIrrigacaoRepository {
  buscarAtiva(fazenda: string, setor: string): Promise<HistoricoIrrigacaoEntity | null>;
  buscarPorId(id: string): Promise<HistoricoIrrigacaoEntity | null>;
  iniciar(dados: IniciarIrrigacaoDTO): Promise<HistoricoIrrigacaoEntity>;
  finalizar(id: string, dados: FinalizarIrrigacaoDTO): Promise<HistoricoIrrigacaoEntity>;
  listarPaginado(filtros: FiltrosHistoricoDTO): Promise<{
    total: number;
    pagina: number;
    limite: number;
    totalPaginas: number;
    registros: HistoricoIrrigacaoEntity[];
  }>;
  obterConsumoPeriodo(
    inicio: Date,
    fim: Date,
    fazenda?: string,
    setor?: string
  ): Promise<ConsumoAgregadoPeriodoDTO>;
  reconciliarInterrompidas(tempoLimiteMinutos?: number): Promise<number>;
}
