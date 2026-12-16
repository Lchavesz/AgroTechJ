import React from 'react'
import type { RelatorioConsumoResponse, HistoricoIrrigacao } from '../types/irrigacao'

interface ControleConsumoAguaProps {
  consumo: RelatorioConsumoResponse | null
  irrigacoes: HistoricoIrrigacao[]
  loading: boolean
  erro: string | null
  consumoEstimadoAtivo?: number | null
}

export const ControleConsumoAgua: React.FC<ControleConsumoAguaProps> = ({
  consumo,
  irrigacoes,
  loading,
  erro,
  consumoEstimadoAtivo,
}) => {
  // Última irrigação concluída com consumo registrado
  const ultimaConcluida = irrigacoes.find(
    (item) => item.status === 'CONCLUIDA' && item.consumoLitros !== null
  )

  // Média de consumo por ciclo concluído no mês
  const mediaPorCicloMes =
    consumo && consumo.mesAtual.totalCiclosConcluidos > 0
      ? (
          consumo.mesAtual.totalLitros / consumo.mesAtual.totalCiclosConcluidos
        ).toFixed(1)
      : null

  return (
    <div className="space-y-4">
      {/* Cabeçalho da Seção */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
              <svg
                className="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z"
                />
              </svg>
            </span>
            <h2 className="text-xl font-bold text-white tracking-tight">
              Controle de Consumo de Água
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Métricas acumuladas de volume hídrico e tempo operacional da bomba
          </p>
        </div>

        {consumo?.fusoHorario && (
          <span className="text-xs text-slate-400 bg-slate-800/80 px-2.5 py-1 rounded-lg border border-slate-700">
            Fuso: {consumo.fusoHorario}
          </span>
        )}
      </div>

      {/* Alerta de erro caso endpoint falhe */}
      {erro && (
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-center gap-2">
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
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
            />
          </svg>
          <span>
            Não foi possível carregar os dados agregados de consumo:{' '}
            <strong>{erro}</strong>
          </span>
        </div>
      )}

      {/* Grid de Cards de Consumo */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* Card 1: Consumo do Dia */}
        <div className="bg-slate-800 border border-slate-700/80 hover:border-blue-500/50 transition-all rounded-2xl p-5 shadow-lg shadow-black/20 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Consumo do Dia
            </span>
            <span className="p-2 rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
              💧
            </span>
          </div>

          <div className="mt-4">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-blue-400">
                {loading && !consumo
                  ? '--'
                  : (consumo?.hoje.totalLitros ?? 0).toLocaleString('pt-BR', {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    })}
              </span>
              <span className="text-lg font-semibold text-slate-300">L</span>
            </div>
            {consumoEstimadoAtivo != null && consumoEstimadoAtivo > 0 && (
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-blue-300 font-medium bg-blue-950/40 px-2 py-0.5 rounded-md border border-blue-500/25">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse"></span>
                <span>+ ~{consumoEstimadoAtivo.toFixed(1)} L em andamento (estimado)</span>
              </div>
            )}
            <p className="text-xs text-slate-400 mt-1">
              Equivalente a{' '}
              <strong className="text-slate-200">
                {consumo?.hoje.totalMetrosCubicos ?? 0} m³
              </strong>
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-700/60 flex items-center justify-between text-xs text-slate-400">
            <span>Ciclos hoje:</span>
            <span className="text-white font-medium">
              {consumo?.hoje.totalCiclosConcluidos ?? 0} acionamento(s)
            </span>
          </div>
        </div>

        {/* Card 2: Consumo do Mês */}
        <div className="bg-slate-800 border border-slate-700/80 hover:border-indigo-500/50 transition-all rounded-2xl p-5 shadow-lg shadow-black/20 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Consumo do Mês
            </span>
            <span className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
              📅
            </span>
          </div>

          <div className="mt-4">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-indigo-400">
                {loading && !consumo
                  ? '--'
                  : (consumo?.mesAtual.totalLitros ?? 0).toLocaleString('pt-BR', {
                      minimumFractionDigits: 1,
                      maximumFractionDigits: 1,
                    })}
              </span>
              <span className="text-lg font-semibold text-slate-300">L</span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Equivalente a{' '}
              <strong className="text-slate-200">
                {consumo?.mesAtual.totalMetrosCubicos ?? 0} m³
              </strong>
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-700/60 flex items-center justify-between text-xs text-slate-400">
            <span>Média por ciclo:</span>
            <span className="text-white font-medium">
              {mediaPorCicloMes ? `${mediaPorCicloMes} L` : '--'}
            </span>
          </div>
        </div>

        {/* Card 3: Tempo Total de Funcionamento da Bomba */}
        <div className="bg-slate-800 border border-slate-700/80 hover:border-amber-500/50 transition-all rounded-2xl p-5 shadow-lg shadow-black/20 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Tempo de Bomba
            </span>
            <span className="p-2 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
              ⏱️
            </span>
          </div>

          <div className="mt-4">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-extrabold tracking-tight text-amber-400">
                {loading && !consumo
                  ? '--'
                  : consumo?.hoje.totalTempoFormatado || '0h 0m 0s'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Tempo acumulado hoje ({consumo?.hoje.totalTempoSegundos ?? 0}s)
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-700/60 flex items-center justify-between text-xs text-slate-400">
            <span>No mês:</span>
            <span className="text-white font-medium">
              {consumo?.mesAtual.totalTempoFormatado || '0h 0m 0s'}
            </span>
          </div>
        </div>

        {/* Card 4: Quantidade de Vezes Acionada / Consumo Individual */}
        <div className="bg-slate-800 border border-slate-700/80 hover:border-emerald-500/50 transition-all rounded-2xl p-5 shadow-lg shadow-black/20 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Total Acionamentos
            </span>
            <span className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              ⚡
            </span>
          </div>

          <div className="mt-4">
            <div className="flex items-baseline gap-2">
              <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-emerald-400">
                {loading && !consumo
                  ? '--'
                  : consumo?.mesAtual.totalCiclosConcluidos ?? 0}
              </span>
              <span className="text-sm font-semibold text-slate-300">
                ciclos no mês
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Hoje:{' '}
              <strong className="text-emerald-400 font-semibold">
                {consumo?.hoje.totalCiclosConcluidos ?? 0}
              </strong>{' '}
              acionamento(s)
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-700/60 flex items-center justify-between text-xs text-slate-400">
            <span>Última irrigação:</span>
            <span className="text-white font-medium">
              {ultimaConcluida?.consumoLitros != null
                ? `${ultimaConcluida.consumoLitros.toFixed(1)} L (${
                    ultimaConcluida.tipoConsumo === 'MEDIDO' ? 'Sensor' : 'Est.'
                  })`
                : '--'}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
