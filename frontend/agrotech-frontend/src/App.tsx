import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import axios from 'axios'
import Chart from 'react-apexcharts'
import { type ApexOptions } from 'apexcharts'

// Tipos do módulo de irrigação e consumo
import type {
  HistoricoIrrigacao,
  RelatorioConsumoResponse,
  FiltroPeriodo,
  ModoAcionamento,
  StatusIrrigacao,
  TipoMedicaoConsumo,
} from './types/irrigacao'

// Componentes modulares
import { ControleConsumoAgua } from './components/ControleConsumoAgua'
import { GraficoConsumo } from './components/GraficoConsumo'
import { HistoricoIrrigacaoTable } from './components/HistoricoIrrigacaoTable'
import { InstallPwaBanner, InstallPwaButton } from './components/InstallPwaPrompt'
import { API_BASE, HEALTH_URL } from './config/api'
import { usePwaInstall } from './pwa/pwaInstall'

export interface Leitura {
  id: string
  fazenda: string
  setor: string
  temperaturaAr: number | null
  umidadeAr: number | null
  umidadeSolo: number
  recebidoEm: string
}

// Interface para dados brutos vindos da API (PostgreSQL / Wokwi em snake_case ou legado em camelCase)
export interface LeituraRaw {
  id?: string | number | null
  fazenda?: string | null
  setor?: string | null
  temperatura_ar?: number | string | null
  umidade_ar?: number | string | null
  umidade_solo?: number | string | null
  recebido_em?: string | null
  // Propriedades camelCase suportadas para compatibilidade regressiva
  temperaturaAr?: number | string | null
  umidadeAr?: number | string | null
  umidadeSolo?: number | string | null
  recebidoEm?: string | null
  created_at?: string | null
  createdAt?: string | null
}

export interface RespostaLeiturasApi {
  total?: number
  dados?: LeituraRaw[]
}

// Helper para calcular datas de filtro para consulta ao backend
function calcularIntervaloDatas(filtro: FiltroPeriodo): {
  dataInicio?: string
  dataFim?: string
} {
  const agora = new Date()

  if (filtro === 'hoje') {
    const inicio = new Date(
      agora.getFullYear(),
      agora.getMonth(),
      agora.getDate(),
      0,
      0,
      0,
      0
    )
    const fim = new Date(
      agora.getFullYear(),
      agora.getMonth(),
      agora.getDate(),
      23,
      59,
      59,
      999
    )
    return {
      dataInicio: inicio.toISOString(),
      dataFim: fim.toISOString(),
    }
  }

  if (filtro === '7dias') {
    const inicio = new Date(agora.getTime() - 7 * 24 * 60 * 60 * 1000)
    return {
      dataInicio: inicio.toISOString(),
    }
  }

  if (filtro === '30dias') {
    const inicio = new Date(agora.getTime() - 30 * 24 * 60 * 60 * 1000)
    return {
      dataInicio: inicio.toISOString(),
    }
  }

  if (filtro === 'mes') {
    const inicio = new Date(agora.getFullYear(), agora.getMonth(), 1, 0, 0, 0, 0)
    return {
      dataInicio: inicio.toISOString(),
    }
  }

  return {}
}

// Helper para normalizar com segurança qualquer registro de irrigação vindo da API
// (garante compatibilidade com modo AUTOMATICO do ESP32, MANUAL e dados legados)
function normalizarHistorico(item: Record<string, unknown>, index = 0): HistoricoIrrigacao {
  const modoBruto = String(
    item.modoAcionamento || item.modo_acionamento || ''
  ).toUpperCase()
  const modoNormalizado: ModoAcionamento =
    modoBruto === 'AUTOMATICO' ? 'AUTOMATICO' : 'MANUAL'

  const statusBruto = String(item.status || 'EM_ANDAMENTO').toUpperCase()
  const statusNormalizado: StatusIrrigacao =
    statusBruto === 'CONCLUIDA'
      ? 'CONCLUIDA'
      : statusBruto === 'FALHA'
      ? 'FALHA'
      : statusBruto === 'CANCELADA'
      ? 'CANCELADA'
      : 'EM_ANDAMENTO'

  const tipoConsumoBruto = String(
    item.tipoConsumo || item.tipo_consumo || ''
  ).toUpperCase()
  const tipoConsumoNormalizado: TipoMedicaoConsumo =
    tipoConsumoBruto === 'MEDIDO' ? 'MEDIDO' : 'ESTIMADO'

  const iniciadoEmStr =
    (item.iniciadoEm as string) ||
    (item.iniciado_em as string) ||
    (item.criadoEm as string) ||
    (item.criado_em as string) ||
    new Date().toISOString()

  const finalizadoEmStr =
    (item.finalizadoEm as string) ||
    (item.finalizado_em as string) ||
    null

  const duracao = item.duracaoSegundos ?? item.duracao_segundos
  const duracaoNum =
    typeof duracao === 'number' && Number.isFinite(duracao)
      ? duracao
      : duracao != null && !isNaN(Number(duracao))
      ? Number(duracao)
      : null

  const consumo = item.consumoLitros ?? item.consumo_litros
  const consumoNum =
    typeof consumo === 'number' && Number.isFinite(consumo)
      ? consumo
      : consumo != null && !isNaN(Number(consumo))
      ? Number(consumo)
      : null

  const vazao = item.vazaoConfigurada ?? item.vazao_configurada
  const vazaoNum =
    typeof vazao === 'number' && Number.isFinite(vazao)
      ? vazao
      : vazao != null && !isNaN(Number(vazao))
      ? Number(vazao)
      : null

  return {
    id: String(item.id ?? `irrigacao-${index}-${Date.now()}`),
    fazenda: String(item.fazenda || 'Principal'),
    setor: String(item.setor || 'Geral'),
    iniciadoEm: iniciadoEmStr,
    finalizadoEm: finalizadoEmStr,
    duracaoSegundos: duracaoNum,
    consumoLitros: consumoNum,
    tipoConsumo: tipoConsumoNormalizado,
    modoAcionamento: modoNormalizado,
    status: statusNormalizado,
    vazaoConfigurada: vazaoNum,
    observacao: item.observacao ? String(item.observacao) : null,
    criadoEm:
      (item.criadoEm as string) ||
      (item.criado_em as string) ||
      iniciadoEmStr,
    atualizadoEm:
      (item.atualizadoEm as string) ||
      (item.atualizado_em as string) ||
      iniciadoEmStr,
  }
}

export default function App() {
  const pwa = usePwaInstall()

  // ---------------------------------------------------------
  // 1. Estado da Telemetria de Sensores (Original Preservado)
  // ---------------------------------------------------------
  const [leituras, setLeituras] = useState<Leitura[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [erroConexao, setErroConexao] = useState<string | null>(null)

  // ---------------------------------------------------------
  // 2. Estado do Controle e Status Real da Bomba
  // ---------------------------------------------------------
  const [statusBomba, setStatusBomba] = useState<'LIGADA' | 'DESLIGADA'>('DESLIGADA')
  const [irrigacaoAtiva, setIrrigacaoAtiva] = useState<HistoricoIrrigacao | null>(null)
  const [duracaoAtiva, setDuracaoAtiva] = useState<string | null>(null)
  const [consumoAtivoEstimado, setConsumoAtivoEstimado] = useState<number | null>(null)
  const [vazaoBomba, setVazaoBomba] = useState<number>(25.0)
  const [erroComandoBomba, setErroComandoBomba] = useState<string | null>(null)
  const [enviandoComando, setEnviandoComando] = useState<boolean>(false)

  // ---------------------------------------------------------
  // 3. Estado de Consumo de Água e Histórico de Irrigação
  // ---------------------------------------------------------
  const [relatorioConsumo, setRelatorioConsumo] =
    useState<RelatorioConsumoResponse | null>(null)
  const [loadingConsumo, setLoadingConsumo] = useState<boolean>(true)
  const [erroConsumo, setErroConsumo] = useState<string | null>(null)

  const [irrigacoes, setIrrigacoes] = useState<HistoricoIrrigacao[]>([])
  const [loadingHistorico, setLoadingHistorico] = useState<boolean>(true)
  const [erroHistorico, setErroHistorico] = useState<string | null>(null)
  const [filtroPeriodo, setFiltroPeriodo] = useState<FiltroPeriodo>('7dias')

  // ---------------------------------------------------------
  // Funções de Busca aos Endpoints Reais do Backend
  // ---------------------------------------------------------

  // GET /api/leituras (Telemetria com Mapeamento Seguro de SnakeCase para CamelCase)
  const fetchLeituras = useCallback(async () => {
    try {
      // Aceita resposta em snake_case vinda do PostgreSQL (tanto paginada { dados: [...] } quanto array direto)
      const response = await axios.get<RespostaLeiturasApi | LeituraRaw[]>(
        `${API_BASE}/leituras`
      )

      const dadosResposta = response.data
      let listaBruta: LeituraRaw[] = []

      if (Array.isArray(dadosResposta)) {
        listaBruta = dadosResposta
      } else if (dadosResposta && Array.isArray(dadosResposta.dados)) {
        listaBruta = dadosResposta.dados
      }

      // 🔄 MAPEAMENTO SEGURO: Converte as colunas do banco snake_case para as propriedades camelCase
      // que a interface Leitura exige, preservando null quando o sensor ainda nao esta instalado
      const dadosFormatados: Leitura[] = listaBruta.map((item, index) => {
        // Extrai propriedades com fallbacks de snake_case prioritário e camelCase legado
        const tempBruta = item.temperatura_ar ?? item.temperaturaAr
        const umidArBruta = item.umidade_ar ?? item.umidadeAr
        const umidSoloBruta = item.umidade_solo ?? item.umidadeSolo ?? 0

        const tempNum = tempBruta == null ? null : Number(tempBruta)
        const umidArNum = umidArBruta == null ? null : Number(umidArBruta)
        const umidSoloNum = Number(umidSoloBruta)

        const dataRecebida =
          item.recebido_em ||
          item.recebidoEm ||
          item.created_at ||
          item.createdAt ||
          new Date().toISOString()

        return {
          id: String(item.id ?? `leitura-${index}-${Date.now()}`),
          fazenda: item.fazenda || 'Fazenda Principal',
          setor: item.setor || 'Setor Geral',
          temperaturaAr: tempNum !== null && Number.isFinite(tempNum) ? tempNum : null,
          umidadeAr: umidArNum !== null && Number.isFinite(umidArNum) ? umidArNum : null,
          umidadeSolo: Number.isFinite(umidSoloNum) ? umidSoloNum : 0,
          recebidoEm: dataRecebida,
        }
      })

      const ordenados = dadosFormatados.sort((a, b) => {
        const timeA = new Date(a.recebidoEm).getTime() || 0
        const timeB = new Date(b.recebidoEm).getTime() || 0
        return timeA - timeB
      })

      setLeituras(ordenados.slice(-15))
      setErroConexao(null)
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        setErroConexao(
          err.response?.data?.message || err.message || 'Erro ao carregar telemetria de sensores'
        )
      } else if (err instanceof Error) {
        setErroConexao(err.message)
      } else {
        setErroConexao('Erro desconhecido ao conectar com a API')
      }
    } finally {
      setLoading(false)
    }
  }, [])

  // GET /api/irrigacoes/consumo (Consumo agregado dia e mês)
  const fetchConsumo = useCallback(async () => {
    try {
      const response = await axios.get<RelatorioConsumoResponse>(
        `${API_BASE}/irrigacoes/consumo`
      )
      if (response.data && typeof response.data === 'object') {
        setRelatorioConsumo(response.data)
        setErroConsumo(null)
      } else {
        setRelatorioConsumo(null)
      }
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        setErroConsumo(
          err.response?.data?.message || err.message || 'Falha ao carregar consumo de água'
        )
      } else if (err instanceof Error) {
        setErroConsumo(err.message)
      } else {
        setErroConsumo('Falha ao carregar consumo de água')
      }
    } finally {
      setLoadingConsumo(false)
    }
  }, [])

  // Referência para armazenar o ciclo ativo anterior e disparar sincronização imediata quando o ciclo encerrar
  const cicloAtivoAnteriorRef = useRef<string | null>(null)
  const filtroPeriodoRef = useRef<FiltroPeriodo>(filtroPeriodo)

  useEffect(() => {
    filtroPeriodoRef.current = filtroPeriodo
  }, [filtroPeriodo])

  // GET /api/irrigacoes (Histórico filtrado de irrigações com normalização defensiva)
  const fetchHistorico = useCallback(async (filtro: FiltroPeriodo) => {
    try {
      const intervalo = calcularIntervaloDatas(filtro)
      const params: Record<string, string | number> = {
        limite: 50,
      }
      if (intervalo.dataInicio) params.dataInicio = intervalo.dataInicio
      if (intervalo.dataFim) params.dataFim = intervalo.dataFim

      const response = await axios.get<{
        total?: number
        pagina?: number
        limite?: number
        dados?: Array<Record<string, unknown>>
      } | Array<Record<string, unknown>>>(`${API_BASE}/irrigacoes`, { params })

      const dadosResposta = response.data
      let listaBruta: Array<Record<string, unknown>> = []

      if (Array.isArray(dadosResposta)) {
        listaBruta = dadosResposta
      } else if (dadosResposta && Array.isArray(dadosResposta.dados)) {
        listaBruta = dadosResposta.dados
      }

      const listaNormalizada = listaBruta.map((item, index) =>
        normalizarHistorico(item, index)
      )

      setIrrigacoes(listaNormalizada)
      setErroHistorico(null)
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        setErroHistorico(
          err.response?.data?.message || err.message || 'Falha ao carregar histórico de irrigação'
        )
      } else if (err instanceof Error) {
        setErroHistorico(err.message)
      } else {
        setErroHistorico('Falha ao carregar histórico de irrigação')
      }
    } finally {
      setLoadingHistorico(false)
    }
  }, [])

  // Busca vazão configurada no backend (ou mantém o padrão nominal de 25.0 L/min)
  const fetchConfiguracoes = useCallback(async () => {
    try {
      const res = await axios.get<{
        status?: string
        configuracoes?: { vazaoConfiguradaLPM?: number }
      }>(HEALTH_URL)
      if (res.data?.configuracoes?.vazaoConfiguradaLPM) {
        setVazaoBomba(Number(res.data.configuracoes.vazaoConfiguradaLPM))
      }
    } catch {
      // Mantém fallback nominal de 25.0 LPM configurado no projeto
    }
  }, [])

  // GET /api/irrigacoes?status=EM_ANDAMENTO (Estado real da bomba sincronizado com o backend)
  const fetchStatusBombaReal = useCallback(async () => {
    try {
      const response = await axios.get<{
        total?: number
        dados?: Array<Record<string, unknown>>
      } | Array<Record<string, unknown>>>(`${API_BASE}/irrigacoes`, {
        params: { status: 'EM_ANDAMENTO', limite: 1 },
      })

      const dadosResposta = response.data
      let ativasBrutas: Array<Record<string, unknown>> = []

      if (Array.isArray(dadosResposta)) {
        ativasBrutas = dadosResposta
      } else if (dadosResposta && Array.isArray(dadosResposta.dados)) {
        ativasBrutas = dadosResposta.dados
      }

      if (ativasBrutas.length > 0) {
        const itemNormalizado = normalizarHistorico(ativasBrutas[0])
        setStatusBomba('LIGADA')
        setIrrigacaoAtiva((prev) => {
          // Preserva a referência se o ID, status e horário de início forem os mesmos,
          // evitando re-renderizações desnecessárias e sem reiniciar temporizadores locais
          if (
            prev &&
            prev.id === itemNormalizado.id &&
            prev.status === itemNormalizado.status &&
            prev.iniciadoEm === itemNormalizado.iniciadoEm
          ) {
            return prev
          }
          return itemNormalizado
        })
        cicloAtivoAnteriorRef.current = itemNormalizado.id
      } else {
        const estavaAtivo = cicloAtivoAnteriorRef.current !== null
        setStatusBomba('DESLIGADA')
        setIrrigacaoAtiva(null)
        setDuracaoAtiva(null)
        setConsumoAtivoEstimado(null)
        cicloAtivoAnteriorRef.current = null

        // Se uma irrigação automática (ESP32) ou manual acabou de finalizar, sincroniza histórico e consumo imediatamente
        if (estavaAtivo) {
          fetchConsumo()
          fetchHistorico(filtroPeriodoRef.current)
        }
      }
    } catch (err: unknown) {
      // Caso a rota falhe ou backend offline, mantém o status atual sem quebrar a UI
      console.warn('Falha ao consultar status em tempo real da bomba:', err)
    }
  }, [fetchConsumo, fetchHistorico])

  // Dispara carregamento inicial e polling periódico a cada 5 segundos
  useEffect(() => {
    const carregarTudo = () => {
      fetchConfiguracoes()
      fetchLeituras()
      fetchConsumo()
      fetchHistorico(filtroPeriodo)
      fetchStatusBombaReal()
    }

    carregarTudo()
    const intervalId = setInterval(carregarTudo, 5000)

    return () => clearInterval(intervalId)
  }, [
    fetchConfiguracoes,
    fetchLeituras,
    fetchConsumo,
    fetchHistorico,
    fetchStatusBombaReal,
    filtroPeriodo,
  ])

  // POST /api/bomba (Comando da Bomba - Lógica original 100% preservada)
  const enviarComandoBomba = async (acao: 'LIGAR' | 'DESLIGAR') => {
    try {
      setEnviandoComando(true)
      setErroComandoBomba(null)
      await axios.post(`${API_BASE}/bomba`, { acao })
      setStatusBomba(acao === 'LIGAR' ? 'LIGADA' : 'DESLIGADA')

      // Sincroniza imediatamente com os endpoints reais após o envio
      setTimeout(() => {
        fetchStatusBombaReal()
        fetchConsumo()
        fetchHistorico(filtroPeriodo)
      }, 600)
    } catch (err: unknown) {
      if (err instanceof Error) {
        setErroComandoBomba(`Falha ao acionar bomba: ${err.message}`)
      } else {
        setErroComandoBomba('Falha ao acionar bomba: erro desconhecido')
      }
    } finally {
      setEnviandoComando(false)
    }
  }

  // ---------------------------------------------------------
  // Visual da Umidade do Solo (Preservado com fallbacks defensivos)
  // ---------------------------------------------------------
  const ultimaLeitura = leituras.length > 0 ? leituras[leituras.length - 1] : null

  const getSoloColorClass = (valor: number | undefined | null) => {
    if (valor === undefined || valor === null || isNaN(valor)) {
      return {
        textColor: 'text-slate-400',
        bgBadge: 'bg-slate-700 text-slate-300',
        borderColor: 'border-slate-700',
        statusText: 'Sem dados',
      }
    }
    if (valor < 30) {
      return {
        textColor: 'text-red-400',
        bgBadge: 'bg-red-500/20 text-red-400 border border-red-500/30',
        borderColor: 'border-red-500/40',
        statusText: 'Crítica (< 30%)',
      }
    }
    if (valor <= 70) {
      return {
        textColor: 'text-emerald-400',
        bgBadge: 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30',
        borderColor: 'border-emerald-500/40',
        statusText: 'Ideal (30% - 70%)',
      }
    }
    return {
      textColor: 'text-blue-400',
      bgBadge: 'bg-blue-500/20 text-blue-400 border border-blue-500/30',
      borderColor: 'border-blue-500/40',
      statusText: 'Saturada (> 70%)',
    }
  }

  const soloVisual = getSoloColorClass(ultimaLeitura?.umidadeSolo)

  // ---------------------------------------------------------
  // Configuração do Gráfico Original de Umidade do Solo
  // ---------------------------------------------------------
  const categoriasHorario = leituras.map((item) => {
    if (!item?.recebidoEm) return '--:--:--'
    const dataObj = new Date(item.recebidoEm)
    return !isNaN(dataObj.getTime())
      ? dataObj.toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      : '--:--:--'
  })

  const series = [
    {
      name: 'Umidade do Solo (%)',
      data: leituras.map((item) => {
        const val =
          typeof item?.umidadeSolo === 'number' && Number.isFinite(item.umidadeSolo)
            ? item.umidadeSolo
            : 0
        return Number(val.toFixed(1))
      }),
    },
  ]

  const chartOptions: ApexOptions = {
    chart: {
      type: 'area',
      height: 350,
      toolbar: {
        show: false,
      },
      animations: {
        enabled: true,
        easing: 'linear',
        dynamicAnimation: {
          speed: 1000,
        },
      },
      background: 'transparent',
    },
    theme: {
      mode: 'dark',
    },
    stroke: {
      curve: 'smooth',
      width: 3,
    },
    colors: ['#10b981'],
    fill: {
      type: 'gradient',
      gradient: {
        shadeIntensity: 1,
        opacityFrom: 0.55,
        opacityTo: 0.05,
        stops: [0, 95, 100],
      },
    },
    xaxis: {
      categories: categoriasHorario,
      labels: {
        style: {
          colors: '#94a3b8',
          fontSize: '12px',
        },
      },
      axisBorder: {
        color: '#334155',
      },
      axisTicks: {
        color: '#334155',
      },
    },
    yaxis: {
      min: 0,
      max: 100,
      tickAmount: 5,
      labels: {
        style: {
          colors: '#94a3b8',
          fontSize: '12px',
        },
        formatter: (val) => `${val.toFixed(0)}%`,
      },
      title: {
        text: 'Umidade (%)',
        style: {
          color: '#64748b',
          fontSize: '13px',
          fontWeight: 500,
        },
      },
    },
    grid: {
      borderColor: '#334155',
      strokeDashArray: 4,
    },
    tooltip: {
      theme: 'dark',
      y: {
        formatter: (val) => `${val}%`,
      },
    },
    dataLabels: {
      enabled: false,
    },
  }

  const idAtivo = irrigacaoAtiva?.id
  const iniciadoEmAtivo = irrigacaoAtiva?.iniciadoEm
  const vazaoEfetiva = irrigacaoAtiva?.vazaoConfigurada || vazaoBomba || 25.0

  // Atualiza tempo decorrido e consumo estimado do acionamento ativo a cada 1 segundo
  // Depende estritamente de valores primitivos estáveis (idAtivo, iniciadoEmAtivo, vazaoEfetiva)
  // para evitar reinicializações e saltos no contador durante o polling de 5s
  useEffect(() => {
    if (!iniciadoEmAtivo) {
      return
    }

    const dataInicio = new Date(iniciadoEmAtivo).getTime()
    if (isNaN(dataInicio)) {
      return
    }

    const atualizar = () => {
      const diffSeg = Math.max(
        0,
        Math.floor((Date.now() - dataInicio) / 1000)
      )
      const min = Math.floor(diffSeg / 60)
      const seg = diffSeg % 60
      setDuracaoAtiva(`${min}m ${seg}s`)
      const litros = Number(((diffSeg / 60) * vazaoEfetiva).toFixed(2))
      setConsumoAtivoEstimado(litros)
    }

    atualizar()
    const interval = setInterval(atualizar, 1000)
    return () => clearInterval(interval)
  }, [idAtivo, iniciadoEmAtivo, vazaoEfetiva])

  // Garante que o registro ativo apareça no histórico de irrigação sem duplicidade
  const listaIrrigacoesExibicao = useMemo(() => {
    if (!irrigacaoAtiva) {
      return irrigacoes
    }
    const semAtivo = irrigacoes.filter((item) => item.id !== irrigacaoAtiva.id)
    return [irrigacaoAtiva, ...semAtivo]
  }, [irrigacoes, irrigacaoAtiva])

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 p-4 sm:p-6 lg:p-8">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Header do Dashboard (Preservado) */}
        <header className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-6 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-3">
              <span className="flex h-3 w-3 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                AgroTech Telemetria & Irrigação
              </h1>
            </div>
            <p className="text-sm text-slate-400 mt-1">
              Monitoramento contínuo de sensores, controle de consumo e histórico em tempo real
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {ultimaLeitura && (
              <div className="text-xs bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300">
                <span className="text-slate-400">Fazenda:</span>{' '}
                <strong className="text-white font-medium">
                  {ultimaLeitura.fazenda || 'Principal'}
                </strong>{' '}
                | <span className="text-slate-400">Setor:</span>{' '}
                <strong className="text-white font-medium">
                  {ultimaLeitura.setor || 'Geral'}
                </strong>
              </div>
            )}
            <div className="text-xs font-medium px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
              Polling a cada 5s
            </div>
            <InstallPwaButton pwa={pwa} />
          </div>
        </header>

        <InstallPwaBanner pwa={pwa} />

        {/* Alerta de erro de conexão com telemetria (Preservado) */}
        {erroConexao && (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-sm flex items-center justify-between">
            <div className="flex items-center gap-2">
              <svg
                className="w-5 h-5 flex-shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
              <span>
                Backend indisponível em <code>{API_BASE}/leituras</code>.
                Tentando reconectar a cada 5 segundos...
              </span>
            </div>
          </div>
        )}

        {/* 3 Cards de Indicadores de Topo (Preservados com Renderização Segura) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Card 1: Umidade do Solo */}
          <div
            className={`bg-slate-800 border ${soloVisual.borderColor} rounded-2xl p-6 shadow-lg shadow-black/20 transition-all hover:border-slate-600`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-400">
                Umidade do Solo
              </span>
              <span
                className={`text-xs px-2.5 py-1 rounded-full font-semibold ${soloVisual.bgBadge}`}
              >
                {soloVisual.statusText}
              </span>
            </div>
            <div className="mt-4 flex items-baseline gap-2">
              <span
                className={`text-4xl sm:text-5xl font-extrabold tracking-tight ${soloVisual.textColor}`}
              >
                {ultimaLeitura != null && Number.isFinite(ultimaLeitura.umidadeSolo)
                  ? `${ultimaLeitura.umidadeSolo}%`
                  : '--'}
              </span>
              <span className="text-xs text-slate-400">sensor resistivo</span>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-700/60 flex items-center justify-between text-xs text-slate-400">
              <span>Faixas: &lt;30% | 30-70% | &gt;70%</span>
              <span className="capitalize">
                {ultimaLeitura ? 'Atualizado' : 'Aguardando'}
              </span>
            </div>
          </div>

          {/* Card 2: Temperatura Ambiente */}
          <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-lg shadow-black/20 transition-all hover:border-slate-600">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-400">
                Temperatura Ambiente
              </span>
              <span className="text-xs px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 font-semibold">
                Sensor de Ar
              </span>
            </div>
            <div className="mt-4 flex items-baseline gap-2">
              <span className="text-4xl sm:text-5xl font-extrabold tracking-tight text-amber-400">
                {ultimaLeitura != null &&
                ultimaLeitura.temperaturaAr !== null &&
                Number.isFinite(ultimaLeitura.temperaturaAr)
                  ? `${ultimaLeitura.temperaturaAr.toFixed(1)}`
                  : '--'}
              </span>
              <span className="text-2xl font-semibold text-slate-400">°C</span>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-700/60 flex items-center justify-between text-xs text-slate-400">
              <span>Sensor DHT/Termopar</span>
              <span>Precisão: 1 decimal</span>
            </div>
          </div>

          {/* Card 3: Umidade do Ar */}
          <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-lg shadow-black/20 transition-all hover:border-slate-600">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-400">
                Umidade do Ar
              </span>
              <span className="text-xs px-2.5 py-1 rounded-full bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 font-semibold">
                Higrômetro
              </span>
            </div>
            <div className="mt-4 flex items-baseline gap-2">
              <span className="text-4xl sm:text-5xl font-extrabold tracking-tight text-cyan-400">
                {ultimaLeitura != null && Number.isFinite(ultimaLeitura.umidadeAr)
                  ? `${ultimaLeitura.umidadeAr}%`
                  : '--'}
              </span>
              <span className="text-xs text-slate-400">umidade relativa</span>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-700/60 flex items-center justify-between text-xs text-slate-400">
              <span>Condições atmosféricas</span>
              <span>Faixa: 0 a 100%</span>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* 3. Controle da Bomba Integrado ao Backend (Preservado e Adaptado para ESP32) */}
        {/* ========================================================= */}
        <div
          className={`bg-slate-800 border rounded-2xl p-6 shadow-lg shadow-black/20 transition-all ${
            statusBomba === 'LIGADA'
              ? irrigacaoAtiva?.modoAcionamento === 'AUTOMATICO'
                ? 'border-purple-500/50 shadow-purple-950/20 ring-1 ring-purple-500/20'
                : 'border-blue-500/50 shadow-blue-950/20 ring-1 ring-blue-500/20'
              : 'border-slate-700'
          }`}
        >
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`p-1.5 rounded-lg border text-sm ${
                    statusBomba === 'LIGADA' && irrigacaoAtiva?.modoAcionamento === 'AUTOMATICO'
                      ? 'bg-purple-500/10 text-purple-300 border-purple-500/25'
                      : 'bg-blue-500/10 text-blue-400 border-blue-500/20'
                  }`}
                >
                  {statusBomba === 'LIGADA' && irrigacaoAtiva?.modoAcionamento === 'AUTOMATICO'
                    ? '⚡'
                    : '⚙️'}
                </span>
                <h2 className="text-lg font-semibold text-white">
                  Atuador Remoto: Bomba d'Água
                </h2>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Controle de acionamento sincronizado com telemetria e eventos de irrigação do ESP32
              </p>
            </div>

            {/* Indicador Visual de Status Real */}
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Badge de Irrigação em Andamento */}
              {statusBomba === 'LIGADA' && (
                <span className="text-xs px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-300 border border-blue-500/30 font-medium flex items-center gap-1.5 animate-pulse">
                  <span className="h-2 w-2 rounded-full bg-blue-400"></span>
                  Irrigação em andamento
                </span>
              )}

              {/* Badge de Modo de Acionamento (Destaque Automático ESP32 / Manual) */}
              {statusBomba === 'LIGADA' && irrigacaoAtiva && (
                <span
                  className={`text-xs px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1.5 transition-colors ${
                    irrigacaoAtiva.modoAcionamento === 'AUTOMATICO'
                      ? 'bg-purple-500/20 text-purple-200 border border-purple-500/40 shadow-sm shadow-purple-500/20'
                      : 'bg-slate-700/80 text-slate-200 border border-slate-600/60'
                  }`}
                >
                  <span>{irrigacaoAtiva.modoAcionamento === 'AUTOMATICO' ? '⚡' : '👤'}</span>
                  {irrigacaoAtiva.modoAcionamento === 'AUTOMATICO'
                    ? '⚡ Irrigação Automática'
                    : '👤 Irrigação Manual'}
                </span>
              )}

              {/* Status Ligada / Desligada */}
              <div className="flex items-center gap-2.5 px-3.5 py-1.5 rounded-lg bg-slate-900/60 border border-slate-700/60 text-sm">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    statusBomba === 'LIGADA'
                      ? 'bg-blue-400 animate-pulse'
                      : 'bg-slate-500'
                  }`}
                ></span>
                <span className="text-slate-300 font-medium">
                  Status:{' '}
                  <strong
                    className={
                      statusBomba === 'LIGADA'
                        ? 'text-blue-400 font-semibold'
                        : 'text-slate-400 font-semibold'
                    }
                  >
                    {statusBomba === 'LIGADA' ? 'Bomba Ligada' : 'Bomba Desligada'}
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* Duração ativa e detalhes completos caso esteja ligada */}
          {statusBomba === 'LIGADA' && irrigacaoAtiva && (
            <div
              className={`mt-4 p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                irrigacaoAtiva.modoAcionamento === 'AUTOMATICO'
                  ? 'bg-purple-950/25 border-purple-500/30 text-purple-200'
                  : 'bg-blue-950/25 border-blue-500/30 text-blue-200'
              }`}
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  <span>{irrigacaoAtiva.modoAcionamento === 'AUTOMATICO' ? '⚡' : '👤'}</span>
                  <span>
                    {irrigacaoAtiva.modoAcionamento === 'AUTOMATICO'
                      ? 'Ciclo Automático (ESP32)'
                      : 'Ciclo Manual'}
                  </span>
                </span>
                <span className="text-slate-500">•</span>
                <span>
                  Iniciado às{' '}
                  <strong className="text-white font-mono">
                    {irrigacaoAtiva.iniciadoEm && !isNaN(new Date(irrigacaoAtiva.iniciadoEm).getTime())
                      ? new Date(irrigacaoAtiva.iniciadoEm).toLocaleTimeString('pt-BR')
                      : '--:--'}
                  </strong>
                </span>
                <span className="text-slate-500">•</span>
                <span>
                  Fazenda:{' '}
                  <strong className="text-white">
                    {irrigacaoAtiva.fazenda || 'Principal'}
                  </strong>
                </span>
                <span className="text-slate-500">•</span>
                <span>
                  Setor:{' '}
                  <strong className="text-white">
                    {irrigacaoAtiva.setor || 'Geral'}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                {duracaoAtiva && (
                  <div className="flex items-center gap-1.5 bg-slate-900/70 px-2.5 py-1 rounded-lg border border-slate-700/60 font-mono font-semibold text-emerald-400 whitespace-nowrap">
                    <span>⏱️ Tempo decorrido:</span>
                    <span>{duracaoAtiva}</span>
                  </div>
                )}
                {consumoAtivoEstimado != null && (
                  <div
                    className="flex items-center gap-1.5 bg-blue-950/70 px-2.5 py-1 rounded-lg border border-blue-500/40 font-mono font-semibold text-blue-300 whitespace-nowrap"
                    title={`Consumo estimado em tempo real com base no tempo decorrido e vazão calibrada da bomba (${vazaoEfetiva} L/min)`}
                  >
                    <span>💧 Consumo estimado:</span>
                    <span>~{consumoAtivoEstimado.toFixed(1)} L</span>
                    <span className="text-[10px] text-blue-400/80 font-normal">
                      ({vazaoEfetiva} L/min)
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Botões de Ação Originais (Preservados sem duplicação) */}
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <button
              type="button"
              disabled={enviandoComando}
              onClick={() => enviarComandoBomba('LIGAR')}
              className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer ${statusBomba === 'LIGADA'
                ? 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/30 ring-2 ring-blue-400/40'
                : 'bg-slate-700 hover:bg-slate-600 text-slate-300 border border-slate-600'
                } ${enviandoComando ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              💧 Ligar Irrigação
            </button>

            <button
              type="button"
              disabled={enviandoComando}
              onClick={() => enviarComandoBomba('DESLIGAR')}
              className={`px-5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer ${statusBomba === 'DESLIGADA'
                ? 'bg-slate-700/70 hover:bg-slate-700 text-red-300 border border-red-500/30'
                : 'bg-slate-700 hover:bg-slate-600 text-slate-300 border border-slate-600'
                } ${enviandoComando ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              🛑 Desligar
            </button>

            {enviandoComando && (
              <span className="text-xs text-slate-400 animate-pulse">
                Processando comando na API...
              </span>
            )}
          </div>

          {/* Mensagem de erro caso a requisição HTTP falhe (Preservada) */}
          {erroComandoBomba && (
            <div className="mt-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
              <svg
                className="w-4 h-4 flex-shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <span>{erroComandoBomba}</span>
            </div>
          )}
        </div>

        {/* ========================================================= */}
        {/* 1. SEÇÃO: Controle de Consumo de Água (Nova Funcionalidade) */}
        {/* ========================================================= */}
        <ControleConsumoAgua
          consumo={relatorioConsumo}
          irrigacoes={listaIrrigacoesExibicao}
          loading={loadingConsumo}
          erro={erroConsumo}
          consumoEstimadoAtivo={consumoAtivoEstimado}
        />

        {/* ========================================================= */}
        {/* 4. SEÇÃO: Gráfico de Consumo de Água (Nova Funcionalidade) */}
        {/* ========================================================= */}
        <GraficoConsumo
          irrigacoes={listaIrrigacoesExibicao}
          loading={loadingHistorico}
        />

        {/* Gráfico Original: Variação da Umidade do Solo (Preservado) */}
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-lg shadow-black/20">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-4">
            <div>
              <h2 className="text-lg font-semibold text-white">
                Histórico de Variação da Umidade do Solo
              </h2>
              <p className="text-xs text-slate-400">
                Últimos {leituras.length} registros (limite de 15 pontos em tempo real)
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="inline-block w-3 h-3 rounded-full bg-emerald-500"></span>
              <span>Curva Suave (Smooth Area)</span>
            </div>
          </div>

          {loading && leituras.length === 0 ? (
            <div className="h-72 flex flex-col items-center justify-center text-slate-400 space-y-3">
              <div className="w-8 h-8 border-4 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin"></div>
              <p className="text-sm">Buscando leituras na API...</p>
            </div>
          ) : leituras.length === 0 ? (
            <div className="h-72 flex flex-col items-center justify-center text-slate-400 space-y-2 border border-dashed border-slate-700 rounded-xl">
              <svg
                className="w-10 h-10 text-slate-500"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
                />
              </svg>
              <p className="text-sm">Nenhuma leitura encontrada ainda.</p>
              <p className="text-xs text-slate-500">
                Certifique-se de que o backend esteja rodando e enviando dados.
              </p>
            </div>
          ) : (
            <div className="w-full">
              <Chart
                options={chartOptions}
                series={series}
                type="area"
                height={350}
              />
            </div>
          )}
        </div>

        {/* ========================================================= */}
        {/* 2. SEÇÃO: Histórico de Irrigação (Nova Funcionalidade)    */}
        {/* ========================================================= */}
        <HistoricoIrrigacaoTable
          irrigacoes={listaIrrigacoesExibicao}
          loading={loadingHistorico}
          erro={erroHistorico}
          filtroAtivo={filtroPeriodo}
          vazaoLPM={vazaoBomba}
          onMudarFiltro={(novoFiltro) => {
            setFiltroPeriodo(novoFiltro)
            setLoadingHistorico(true)
            fetchHistorico(novoFiltro)
          }}
          onRecarregar={() => {
            setLoadingHistorico(true)
            fetchHistorico(filtroPeriodo)
            fetchConsumo()
            fetchStatusBombaReal()
          }}
        />
      </div>
    </div>
  )
}
