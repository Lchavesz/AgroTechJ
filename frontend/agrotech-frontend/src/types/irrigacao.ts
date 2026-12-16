export type ModoAcionamento = 'MANUAL' | 'AUTOMATICO'
export type StatusIrrigacao = 'EM_ANDAMENTO' | 'CONCLUIDA' | 'FALHA' | 'CANCELADA'
export type TipoMedicaoConsumo = 'ESTIMADO' | 'MEDIDO'

export interface HistoricoIrrigacao {
  id: string
  fazenda: string
  setor: string
  iniciadoEm: string
  finalizadoEm: string | null
  duracaoSegundos: number | null
  consumoLitros: number | null
  tipoConsumo: TipoMedicaoConsumo
  modoAcionamento?: ModoAcionamento | null
  status: StatusIrrigacao
  vazaoConfigurada: number | null
  observacao: string | null
  criadoEm: string
  atualizadoEm: string
}

export interface HistoricoPaginadoResponse {
  total: number
  pagina: number
  limite: number
  totalPaginas: number
  dados: HistoricoIrrigacao[]
}

export interface MetricasPeriodo {
  totalLitros: number
  totalMetrosCubicos: number
  totalTempoSegundos: number
  totalTempoFormatado: string
  totalCiclosConcluidos: number
  periodo: {
    inicio: string
    fim: string
  }
}

export interface RelatorioConsumoResponse {
  fazenda: string | null
  setor: string | null
  fusoHorario: string
  regraCorte: string
  hoje: MetricasPeriodo
  mesAtual: MetricasPeriodo
}

export type FiltroPeriodo = 'hoje' | '7dias' | '30dias' | 'mes'
