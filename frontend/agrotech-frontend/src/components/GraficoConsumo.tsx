import React, { useState, useMemo } from 'react'
import Chart from 'react-apexcharts'
import { type ApexOptions } from 'apexcharts'
import type { HistoricoIrrigacao } from '../types/irrigacao'

interface GraficoConsumoProps {
  irrigacoes: HistoricoIrrigacao[]
  loading: boolean
}

type TipoVisualizacao = 'diario' | 'acumulado' | 'combinado'

export const GraficoConsumo: React.FC<GraficoConsumoProps> = ({
  irrigacoes,
  loading,
}) => {
  const [tipoVisualizacao, setTipoVisualizacao] =
    useState<TipoVisualizacao>('combinado')

  // Agrupa os registros reais de irrigação concluída por dia
  const dadosAgrupados = useMemo(() => {
    const mapaDias: Record<
      string,
      {
        dataISO: string
        dataExibicao: string
        totalLitros: number
        ciclos: number
      }
    > = {}

    // Apenas irrigações concluídas somam consumo
    const concluidas = irrigacoes.filter(
      (item) => item.status === 'CONCLUIDA' && item.consumoLitros !== null
    )

    concluidas.forEach((item) => {
      const dataObj = new Date(item.iniciadoEm)
      // Chave única por dia: AAAA-MM-DD
      const chaveDia = dataObj.toISOString().slice(0, 10)
      const dataExibicao = dataObj.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
      })

      if (!mapaDias[chaveDia]) {
        mapaDias[chaveDia] = {
          dataISO: chaveDia,
          dataExibicao,
          totalLitros: 0,
          ciclos: 0,
        }
      }

      mapaDias[chaveDia].totalLitros += item.consumoLitros || 0
      mapaDias[chaveDia].ciclos += 1
    })

    // Ordena os dias cronologicamente (do mais antigo para o mais recente)
    const diasOrdenados = Object.values(mapaDias).sort((a, b) =>
      a.dataISO.localeCompare(b.dataISO)
    )

    // Calcula acumulado progressivo de forma imutável
    const { diasComAcumulado, totalPeriodo } = diasOrdenados.reduce<{
      diasComAcumulado: Array<
        (typeof diasOrdenados)[number] & { consumoAcumulado: number }
      >
      totalPeriodo: number
    }>(
      (acc, dia) => {
        const acumulado = Number((acc.totalPeriodo + dia.totalLitros).toFixed(1))
        acc.diasComAcumulado.push({
          ...dia,
          totalLitros: Number(dia.totalLitros.toFixed(1)),
          consumoAcumulado: acumulado,
        })
        acc.totalPeriodo = acumulado
        return acc
      },
      { diasComAcumulado: [], totalPeriodo: 0 }
    )
    const mediaDiaria =
      diasOrdenados.length > 0 ? totalPeriodo / diasOrdenados.length : 0
    const picoDiario = diasOrdenados.reduce(
      (max, dia) => (dia.totalLitros > max.totalLitros ? dia : max),
      { totalLitros: 0, dataExibicao: '--' }
    )

    return {
      dias: diasComAcumulado,
      totalPeriodo: Number(totalPeriodo.toFixed(1)),
      mediaDiaria: Number(mediaDiaria.toFixed(1)),
      picoDiario,
    }
  }, [irrigacoes])

  const categorias = dadosAgrupados.dias.map((d) => d.dataExibicao)
  const seriesDiario = dadosAgrupados.dias.map((d) => d.totalLitros)
  const seriesAcumulado = dadosAgrupados.dias.map((d) => d.consumoAcumulado)

  // Configuração das séries do ApexCharts dependendo da aba
  const series = useMemo(() => {
    if (tipoVisualizacao === 'diario') {
      return [
        {
          name: 'Consumo Diário (L)',
          type: 'column',
          data: seriesDiario,
        },
      ]
    }
    if (tipoVisualizacao === 'acumulado') {
      return [
        {
          name: 'Consumo Acumulado (L)',
          type: 'area',
          data: seriesAcumulado,
        },
      ]
    }
    // Combinado: Coluna para diário + Linha para acumulado
    return [
      {
        name: 'Consumo Diário (L)',
        type: 'column',
        data: seriesDiario,
      },
      {
        name: 'Consumo Acumulado (L)',
        type: 'line',
        data: seriesAcumulado,
      },
    ]
  }, [tipoVisualizacao, seriesDiario, seriesAcumulado])

  const chartOptions: ApexOptions = useMemo(() => {
    const isCombinado = tipoVisualizacao === 'combinado'

    return {
      chart: {
        type: 'line',
        height: 320,
        toolbar: {
          show: false,
        },
        animations: {
          enabled: true,
          easing: 'easeinout',
          speed: 600,
        },
        background: 'transparent',
      },
      theme: {
        mode: 'dark',
      },
      stroke: {
        curve: 'smooth',
        width: isCombinado ? [0, 3] : tipoVisualizacao === 'acumulado' ? 3 : 0,
      },
      colors:
        tipoVisualizacao === 'acumulado'
          ? ['#06b6d4']
          : tipoVisualizacao === 'diario'
          ? ['#3b82f6']
          : ['#3b82f6', '#06b6d4'],
      fill: {
        type: isCombinado ? ['solid', 'gradient'] : 'gradient',
        opacity: isCombinado ? [0.85, 0.25] : [0.85],
        gradient: {
          shadeIntensity: 1,
          opacityFrom: 0.5,
          opacityTo: 0.05,
          stops: [0, 95, 100],
        },
      },
      plotOptions: {
        bar: {
          borderRadius: 6,
          columnWidth: '45%',
          dataLabels: {
            position: 'top',
          },
        },
      },
      dataLabels: {
        enabled: false,
      },
      xaxis: {
        categories: categorias,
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
      yaxis: isCombinado
        ? [
            {
              title: {
                text: 'Consumo Diário (L)',
                style: {
                  color: '#3b82f6',
                  fontSize: '12px',
                  fontWeight: 500,
                },
              },
              labels: {
                style: {
                  colors: '#94a3b8',
                },
                formatter: (val) => `${val.toFixed(0)} L`,
              },
            },
            {
              opposite: true,
              title: {
                text: 'Consumo Acumulado (L)',
                style: {
                  color: '#06b6d4',
                  fontSize: '12px',
                  fontWeight: 500,
                },
              },
              labels: {
                style: {
                  colors: '#94a3b8',
                },
                formatter: (val) => `${val.toFixed(0)} L`,
              },
            },
          ]
        : {
            title: {
              text:
                tipoVisualizacao === 'diario'
                  ? 'Consumo Diário (L)'
                  : 'Consumo Acumulado (L)',
              style: {
                color: '#94a3b8',
                fontSize: '12px',
                fontWeight: 500,
              },
            },
            labels: {
              style: {
                colors: '#94a3b8',
              },
              formatter: (val) => `${val.toFixed(0)} L`,
            },
          },
      grid: {
        borderColor: '#334155',
        strokeDashArray: 4,
      },
      tooltip: {
        theme: 'dark',
        shared: true,
        intersect: false,
        y: {
          formatter: (val) =>
            val !== undefined && val !== null ? `${val.toFixed(1)} Litros` : '',
        },
      },
      legend: {
        labels: {
          colors: '#cbd5e1',
        },
      },
    }
  }, [tipoVisualizacao, categorias])

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-2xl p-6 shadow-lg shadow-black/20">
      {/* Header do Card com Filtros de Visualização */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-md bg-blue-500/10 text-blue-400 border border-blue-500/20">
              📊
            </span>
            <h3 className="text-lg font-semibold text-white">
              Histórico de Consumo de Água por Dia
            </h3>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Consumo diário real, comparativo entre datas e volume acumulado no
            período
          </p>
        </div>

        {/* Seletor de Tipo de Gráfico */}
        <div className="flex items-center bg-slate-900/80 p-1 rounded-xl border border-slate-700/80 text-xs">
          <button
            type="button"
            onClick={() => setTipoVisualizacao('combinado')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
              tipoVisualizacao === 'combinado'
                ? 'bg-blue-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Comparativo Completo
          </button>
          <button
            type="button"
            onClick={() => setTipoVisualizacao('diario')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
              tipoVisualizacao === 'diario'
                ? 'bg-blue-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Apenas Diário
          </button>
          <button
            type="button"
            onClick={() => setTipoVisualizacao('acumulado')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-all cursor-pointer ${
              tipoVisualizacao === 'acumulado'
                ? 'bg-blue-600 text-white shadow'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Apenas Acumulado
          </button>
        </div>
      </div>

      {/* Mini Métricas de Resumo do Período */}
      {dadosAgrupados.dias.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5 p-3 rounded-xl bg-slate-900/60 border border-slate-700/60">
          <div className="flex items-center justify-between sm:justify-start sm:gap-3 text-xs">
            <span className="text-slate-400">Total Acumulado:</span>
            <span className="font-bold text-blue-400 text-sm">
              {dadosAgrupados.totalPeriodo.toLocaleString('pt-BR')} L
            </span>
          </div>
          <div className="flex items-center justify-between sm:justify-start sm:gap-3 text-xs">
            <span className="text-slate-400">Média Diária:</span>
            <span className="font-bold text-cyan-400 text-sm">
              {dadosAgrupados.mediaDiaria.toLocaleString('pt-BR')} L/dia
            </span>
          </div>
          <div className="flex items-center justify-between sm:justify-start sm:gap-3 text-xs">
            <span className="text-slate-400">Pico de Consumo:</span>
            <span className="font-bold text-amber-400 text-sm">
              {dadosAgrupados.picoDiario.totalLitros} L (
              {dadosAgrupados.picoDiario.dataExibicao})
            </span>
          </div>
        </div>
      )}

      {/* Renderização do Gráfico */}
      {loading && dadosAgrupados.dias.length === 0 ? (
        <div className="h-64 flex flex-col items-center justify-center text-slate-400 space-y-3">
          <div className="w-8 h-8 border-4 border-blue-500/30 border-t-blue-500 rounded-full animate-spin"></div>
          <p className="text-sm">Carregando dados de consumo...</p>
        </div>
      ) : dadosAgrupados.dias.length === 0 ? (
        <div className="h-64 flex flex-col items-center justify-center text-slate-400 space-y-2 border border-dashed border-slate-700 rounded-xl p-6 text-center">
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
          <p className="text-sm font-medium text-slate-300">
            Nenhum consumo de água registrado no período selecionado.
          </p>
          <p className="text-xs text-slate-500 max-w-md">
            Assim que a bomba for acionada e finalizar os ciclos de irrigação, o
            consumo diário e acumulado aparecerão aqui.
          </p>
        </div>
      ) : (
        <div className="w-full">
          <Chart
            options={chartOptions}
            series={series}
            type="line"
            height={320}
          />
        </div>
      )}
    </div>
  )
}
