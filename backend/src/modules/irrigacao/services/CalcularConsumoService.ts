import { TipoMedicaoConsumo } from "@prisma/client";
import { IRRIGACAO_CONFIG } from "../../../config/irrigacao";

export interface ResultadoCalculoConsumo {
  consumoLitros: number | null;
  tipoConsumo: TipoMedicaoConsumo;
  vazaoUtilizada: number | null;
  avisoConfiguracao?: string;
}

export interface ParametrosCalculoConsumo {
  duracaoSegundos: number;
  pulsosSensor?: number;
  leituraMedidorLitros?: number;
}

export interface ICalculadoraConsumo {
  calcular(parametros: ParametrosCalculoConsumo): ResultadoCalculoConsumo;
}

/**
 * Calculadora padrão: Estimativa de consumo baseada na duração e vazão nominal da bomba (LPM).
 * Fórmula: consumo (L) = (duração em segundos / 60) * vazão (L/min)
 */
export class EstimativaVazaoCalculadora implements ICalculadoraConsumo {
  constructor(private readonly vazaoNominalLPM: number | null = IRRIGACAO_CONFIG.bombaVazaoLitrosMinuto) {}

  calcular(parametros: ParametrosCalculoConsumo): ResultadoCalculoConsumo {
    const { duracaoSegundos } = parametros;

    if (duracaoSegundos < 0) {
      throw new Error("A duração em segundos não pode ser negativa.");
    }

    // Se a vazão não estiver configurada no backend, não inventamos um valor
    if (this.vazaoNominalLPM === null || this.vazaoNominalLPM <= 0) {
      return {
        consumoLitros: null,
        tipoConsumo: TipoMedicaoConsumo.ESTIMADO,
        vazaoUtilizada: null,
        avisoConfiguracao:
          "Vazão da bomba não configurada no backend. Configure a variável de ambiente BOMBA_VAZAO_LITROS_MINUTO para estimar o consumo em litros.",
      };
    }

    // Cálculo exato: (duracaoSegundos / 60) * vazao
    const consumo = (duracaoSegundos / 60) * this.vazaoNominalLPM;
    const consumoArredondado = Number(consumo.toFixed(2));

    return {
      consumoLitros: consumoArredondado,
      tipoConsumo: TipoMedicaoConsumo.ESTIMADO,
      vazaoUtilizada: this.vazaoNominalLPM,
    };
  }
}

/**
 * Calculadora preparada para integração futura com sensor físico de fluxo de água (ex: YF-S201 / efeito Hall).
 * Classifica a medição estritamente como TipoMedicaoConsumo.MEDIDO.
 */
export class SensorFluxoCalculadora implements ICalculadoraConsumo {
  // Constante típica para sensor YF-S201: ~450 pulsos por litro (ou calibrável por sensor)
  private readonly fatorConversaoPulsosPorLitro: number;

  constructor(fatorConversaoPulsosPorLitro: number = 450) {
    this.fatorConversaoPulsosPorLitro = fatorConversaoPulsosPorLitro;
  }

  calcular(parametros: ParametrosCalculoConsumo): ResultadoCalculoConsumo {
    if (parametros.leituraMedidorLitros !== undefined && parametros.leituraMedidorLitros !== null) {
      return {
        consumoLitros: Number(parametros.leituraMedidorLitros.toFixed(2)),
        tipoConsumo: TipoMedicaoConsumo.MEDIDO,
        vazaoUtilizada: null,
      };
    }

    if (parametros.pulsosSensor !== undefined && parametros.pulsosSensor !== null) {
      const litros = parametros.pulsosSensor / this.fatorConversaoPulsosPorLitro;
      return {
        consumoLitros: Number(litros.toFixed(2)),
        tipoConsumo: TipoMedicaoConsumo.MEDIDO,
        vazaoUtilizada: null,
      };
    }

    return {
      consumoLitros: null,
      tipoConsumo: TipoMedicaoConsumo.MEDIDO,
      vazaoUtilizada: null,
      avisoConfiguracao:
        "Dados de pulsos ou volume acumulado do sensor de fluxo não foram fornecidos.",
    };
  }
}
