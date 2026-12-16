import React, { useState, useEffect } from 'react'
import type { HistoricoIrrigacao, FiltroPeriodo } from '../types/irrigacao'

interface HistoricoIrrigacaoTableProps {
  irrigacoes: HistoricoIrrigacao[]
  loading: boolean
  erro: string | null
  filtroAtivo: FiltroPeriodo
  onMudarFiltro: (filtro: FiltroPeriodo) => void
  onRecarregar?: () => void
  vazaoLPM?: number
}

export const HistoricoIrrigacaoTable: React.FC<HistoricoIrrigacaoTableProps> = ({
  irrigacoes,
  loading,
  erro,
  filtroAtivo,
  onMudarFiltro,
  onRecarregar,
  vazaoLPM = 25.0,
}) => {
  // Ordena os registros do mais recente ao mais antigo (iniciadoEm desc) com tolerância a datas nulas/inválidas
  const ordenados = [...irrigacoes].sort((a, b) => {
    const timeA = a.iniciadoEm ? new Date(a.iniciadoEm).getTime() : 0
    const timeB = b.iniciadoEm ? new Date(b.iniciadoEm).getTime() : 0
    const valA = isNaN(timeA) ? 0 : timeA
    const valB = isNaN(timeB) ? 0 : timeB
    return valB - valA
  })

  // Ticker de 1 segundo para atualizar duração e consumo em tempo real de registros EM_ANDAMENTO
  const [agoraTimestamp, setAgoraTimestamp] = useState<number>(() => Date.now())
  const temEmAndamento = ordenados.some((i) => i.status === 'EM_ANDAMENTO')

  useEffect(() => {
    if (!temEmAndamento) return

    const timer = setInterval(() => {
      setAgoraTimestamp(Date.now())
    }, 1000)

    return () => clearInterval(timer)
  }, [temEmAndamento])

  const formatarDuracao = (item: HistoricoIrrigacao) => {
    if (item.status === 'EM_ANDAMENTO') {
      const dataInicio = item.iniciadoEm ? new Date(item.iniciadoEm).getTime() : 0
      if (!dataInicio || isNaN(dataInicio)) {
        return (
          <span className="text-xs text-blue-400 font-medium italic">
            Em operação...
          </span>
        )
      }
      const diffSeg = Math.max(0, Math.floor((agoraTimestamp - dataInicio) / 1000))
      const min = Math.floor(diffSeg / 60)
      const seg = diffSeg % 60
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-blue-400 font-mono font-semibold">
          <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse"></span>
          {min}m {seg}s
        </span>
      )
    }

    const segundos = item.duracaoSegundos
    if (segundos === null || segundos === undefined) return '--'
    const min = Math.floor(segundos / 60)
    const seg = segundos % 60
    if (min === 0) return `${seg}s`
    return `${min}m ${seg}s`
  }

  const renderBadgeStatus = (status: HistoricoIrrigacao['status']) => {
    switch (status) {
      case 'CONCLUIDA':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            Concluída
          </span>
        )
      case 'EM_ANDAMENTO':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-500/10 text-blue-400 border border-blue-500/30 animate-pulse">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
            Em Andamento
          </span>
        )
      case 'FALHA':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-500/10 text-red-400 border border-red-500/30">
            <span className="w-1.5 h-1.5 rounded-full bg-red-400"></span>
            Falha
          </span>
        )
      case 'CANCELADA':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-600/30 text-slate-400 border border-slate-600/50">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
            Cancelada
          </span>
        )
      default:
        return (
          <span className="px-2 py-0.5 rounded text-xs bg-slate-800 text-slate-400">
            {status}
          </span>
        )
    }
  }

  const renderBadgeModo = (
    modo?: HistoricoIrrigacao['modoAcionamento'] | string | null
  ) => {
    const modoNormalizado = String(modo || 'MANUAL').toUpperCase()
    if (modoNormalizado === 'AUTOMATICO') {
      return (
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-purple-500/20 text-purple-200 border border-purple-500/40 shadow-xs"
          title="Ciclo acionado automaticamente pelo firmware do ESP32"
        >
          <span>⚡</span> Automático
        </span>
      )
    }
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-700/60 text-slate-300 border border-slate-600/60"
        title="Ciclo acionado manualmente"
      >
        <span>👤</span> Manual
      </span>
    )
  }

  const renderConsumo = (item: HistoricoIrrigacao) => {
    // Registros em andamento exibem consumo estimado em tempo real sem confundir com consolidado definitivo
    if (item.status === 'EM_ANDAMENTO') {
      const dataInicio = item.iniciadoEm ? new Date(item.iniciadoEm).getTime() : 0
      const diffSeg =
        dataInicio && !isNaN(dataInicio)
          ? Math.max(0, Math.floor((agoraTimestamp - dataInicio) / 1000))
          : 0
      const vazao = item.vazaoConfigurada || vazaoLPM || 25.0
      const litrosEstimados = ((diffSeg / 60) * vazao).toFixed(1)

      return (
        <div className="flex flex-col">
          <span className="font-bold text-blue-400 text-sm flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse"></span>
            ~{litrosEstimados} L
          </span>
          <span
            className="text-[10px] uppercase font-semibold tracking-wider text-blue-300"
            title="Consumo estimado em tempo real com base no tempo decorrido e vazão calibrada da bomba. O valor definitivo será consolidado pelo backend ao finalizar o ciclo."
          >
            ○ Estimado (Em andamento)
          </span>
        </div>
      )
    }

    if (item.consumoLitros === null || item.consumoLitros === undefined) {
      return <span className="text-slate-500">--</span>
    }

    const isMedido = item.tipoConsumo === 'MEDIDO'

    return (
      <div className="flex flex-col">
        <span className="font-bold text-white text-sm">
          {item.consumoLitros.toFixed(1)} L
        </span>
        <span
          className={`text-[10px] uppercase font-semibold tracking-wider ${
            isMedido ? 'text-cyan-400' : 'text-slate-400'
          }`}
          title={
            isMedido
              ? 'Consumo medido fisicamente por sensor de fluxo'
              : 'Consumo definitivo consolidado pelo backend com base na vazão calibrada'
          }
        >
          {isMedido ? '● Medido (Sensor)' : '○ Definitivo'}
        </span>
      </div>
    )
  }

  const filtros: { id: FiltroPeriodo; rotulo: string }[] = [
    { id: 'hoje', rotulo: 'Hoje' },
    { id: '7dias', rotulo: 'Últimos 7 dias' },
    { id: '30dias', rotulo: 'Últimos 30 dias' },
    { id: 'mes', rotulo: 'Este mês' },
  ]

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-lg shadow-black/20">
      {/* Cabeçalho da Seção com Título e Filtros */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              📋
            </span>
            <h3 className="text-lg font-semibold text-white">
              Histórico de Irrigação
            </h3>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Registro detalhado dos ciclos de acionamento, duração e volume de
            água
          </p>
        </div>

        {/* Barra de Filtros */}
        <div className="flex flex-wrap items-center gap-2 bg-slate-900/80 p-1.5 rounded-xl border border-slate-700/80 text-xs">
          <span className="text-slate-500 font-medium px-2 hidden sm:inline">
            Filtrar:
          </span>
          {filtros.map((filtro) => {
            const isAtivo = filtroAtivo === filtro.id
            return (
              <button
                key={filtro.id}
                type="button"
                onClick={() => onMudarFiltro(filtro.id)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
                  isAtivo
                    ? 'bg-blue-600 text-white shadow shadow-blue-600/30'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                }`}
              >
                {filtro.rotulo}
              </button>
            )
          })}
          {onRecarregar && (
            <button
              type="button"
              onClick={onRecarregar}
              title="Atualizar registros agora"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            >
              🔄
            </button>
          )}
        </div>
      </div>

      {/* Alerta de erro na requisição */}
      {erro && (
        <div className="mb-4 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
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
            <span>
              Falha ao carregar histórico da API: <strong>{erro}</strong>
            </span>
          </div>
          {onRecarregar && (
            <button
              onClick={onRecarregar}
              className="text-xs underline hover:text-white cursor-pointer ml-3"
            >
              Tentar novamente
            </button>
          )}
        </div>
      )}

      {/* Conteúdo da Tabela */}
      {loading && ordenados.length === 0 ? (
        <div className="h-64 flex flex-col items-center justify-center text-slate-400 space-y-3">
          <div className="w-8 h-8 border-4 border-emerald-500/30 border-t-emerald-500 rounded-full animate-spin"></div>
          <p className="text-sm">Buscando histórico de acionamentos...</p>
        </div>
      ) : ordenados.length === 0 ? (
        <div className="h-48 flex flex-col items-center justify-center text-slate-400 space-y-2 border border-dashed border-slate-700 rounded-xl p-6 text-center">
          <svg
            className="w-8 h-8 text-slate-500"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
            />
          </svg>
          <p className="text-sm font-medium text-slate-300">
            Nenhuma irrigação registrada para o filtro selecionado.
          </p>
          <p className="text-xs text-slate-500">
            Experimente selecionar outro período (ex: Últimos 30 dias ou Este
            mês) ou ligue a bomba para criar um novo registro.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto -mx-6 px-6">
          <table className="w-full text-left text-xs whitespace-nowrap">
            <thead>
              <tr className="border-b border-slate-700 text-slate-400 uppercase text-[11px] font-semibold tracking-wider">
                <th className="py-3 px-3">Data</th>
                <th className="py-3 px-3">Bomba Ligada</th>
                <th className="py-3 px-3">Bomba Desligada</th>
                <th className="py-3 px-3">Duração</th>
                <th className="py-3 px-3">Consumo</th>
                <th className="py-3 px-3">Acionamento</th>
                <th className="py-3 px-3">Estado</th>
                <th className="py-3 px-3">Setor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {ordenados.map((item) => {
                const dataInicio = item.iniciadoEm ? new Date(item.iniciadoEm) : null
                const isDataInicioValida = dataInicio && !isNaN(dataInicio.getTime())
                const dataFormatada = isDataInicioValida
                  ? dataInicio.toLocaleDateString('pt-BR', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                    })
                  : '--/--/----'
                const horaInicio = isDataInicioValida
                  ? dataInicio.toLocaleTimeString('pt-BR', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })
                  : '--:--:--'
                const horaFim =
                  item.finalizadoEm && !isNaN(new Date(item.finalizadoEm).getTime())
                    ? new Date(item.finalizadoEm).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })
                    : null

                return (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-700/30 transition-colors"
                  >
                    {/* Data */}
                    <td className="py-3.5 px-3 font-medium text-slate-200">
                      {dataFormatada}
                    </td>

                    {/* Horário Ligada */}
                    <td className="py-3.5 px-3 text-slate-300">
                      <span className="font-mono text-emerald-400/90 font-medium">
                        {horaInicio}
                      </span>
                    </td>

                    {/* Horário Desligada */}
                    <td className="py-3.5 px-3 text-slate-300">
                      {item.status === 'EM_ANDAMENTO' ? (
                        <span className="inline-flex items-center gap-1.5 text-blue-400 font-medium italic">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse"></span>
                          Em andamento...
                        </span>
                      ) : horaFim ? (
                        <span className="font-mono text-slate-300 font-medium">
                          {horaFim}
                        </span>
                      ) : (
                        <span className="text-slate-500">--</span>
                      )}
                    </td>

                    {/* Duração */}
                    <td className="py-3.5 px-3 text-slate-300 font-medium">
                      {formatarDuracao(item)}
                    </td>

                    {/* Consumo */}
                    <td className="py-3.5 px-3">{renderConsumo(item)}</td>

                    {/* Acionamento */}
                    <td className="py-3.5 px-3">
                      {renderBadgeModo(item.modoAcionamento)}
                    </td>

                    {/* Estado */}
                    <td className="py-3.5 px-3">
                      {renderBadgeStatus(item.status)}
                    </td>

                    {/* Setor */}
                    <td className="py-3.5 px-3 text-slate-400 text-[11px]">
                      {item.fazenda || 'Principal'} / {item.setor || 'Geral'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          {/* Rodapé da tabela com contagem de registros */}
          <div className="mt-4 pt-3 border-t border-slate-700/60 flex items-center justify-between text-xs text-slate-400">
            <span>
              Mostrando <strong>{ordenados.length}</strong> registro(s)
            </span>
            <span>Ordenado do mais recente ao mais antigo</span>
          </div>
        </div>
      )}
    </div>
  )
}
