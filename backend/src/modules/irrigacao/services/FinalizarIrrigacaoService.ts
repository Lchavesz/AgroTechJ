import { StatusIrrigacao, TipoMedicaoConsumo } from "@prisma/client";
import {
  IHistoricoIrrigacaoRepository,
  HistoricoIrrigacaoEntity,
} from "../repositories/IHistoricoIrrigacaoRepository";
import {
  ICalculadoraConsumo,
  EstimativaVazaoCalculadora,
} from "./CalcularConsumoService";
import {
  normalizarFazenda,
  normalizarSetor,
} from "../../../shared/utils/normalizacao";

export interface FinalizarIrrigacaoRequest {
  id?: string;
  fazenda?: string;
  setor?: string;
  finalizadoEm?: Date;
  statusFinal?: StatusIrrigacao;
  pulsosSensor?: number;
  leituraMedidorLitros?: number;
  observacao?: string;
}

export class FinalizarIrrigacaoService {
  constructor(
    private readonly historicoRepository: IHistoricoIrrigacaoRepository,
    private readonly calculadoraConsumo: ICalculadoraConsumo = new EstimativaVazaoCalculadora()
  ) {}

  async executar(dados: FinalizarIrrigacaoRequest): Promise<HistoricoIrrigacaoEntity> {
    let registro: HistoricoIrrigacaoEntity | null = null;

    // 1. Localiza a irrigação por ID direto ou pela irrigação ativa do setor
    if (dados.id) {
      registro = await this.historicoRepository.buscarPorId(dados.id);
      if (!registro) {
        throw new Error(`Registro de irrigação com ID '${dados.id}' não encontrado.`);
      }
    } else if (dados.fazenda && dados.setor) {
      const fazendaNorm = normalizarFazenda(dados.fazenda);
      const setorNorm = normalizarSetor(dados.setor);

      registro = await this.historicoRepository.buscarAtiva(
        fazendaNorm,
        setorNorm
      );

      // Fallback para caso haja registro legado gravado sem normalização
      if (
        !registro &&
        (fazendaNorm !== dados.fazenda.trim() || setorNorm !== dados.setor.trim())
      ) {
        registro = await this.historicoRepository.buscarAtiva(
          dados.fazenda.trim(),
          dados.setor.trim()
        );
      }

      if (!registro) {
        throw new Error(
          `Nenhuma irrigação em andamento foi encontrada para a fazenda '${dados.fazenda}', setor '${dados.setor}'.`
        );
      }
    } else {
      throw new Error(
        "É necessário fornecer o 'id' da irrigação ou o par 'fazenda' e 'setor' para finalizar."
      );
    }

    // 2. Valida se ainda está em andamento
    if (registro.status !== StatusIrrigacao.EM_ANDAMENTO) {
      throw new Error(
        `A irrigação '${registro.id}' já foi encerrada com status '${registro.status}'. Recálculo não permitido.`
      );
    }

    const dataTermino = dados.finalizadoEm || new Date();

    if (dataTermino.getTime() < registro.iniciadoEm.getTime()) {
      throw new Error(
        "A data de término não pode ser anterior à data de início da irrigação."
      );
    }

    // 3. Duração real calculada pelo backend (evita adulteração por clientes HTTP)
    const duracaoSegundos = Math.floor(
      (dataTermino.getTime() - registro.iniciadoEm.getTime()) / 1000
    );

    const statusFinal = dados.statusFinal || StatusIrrigacao.CONCLUIDA;

    // Se for marcada como FALHA ou CANCELADA, não calcula consumo como se estivesse concluída
    if (statusFinal !== StatusIrrigacao.CONCLUIDA) {
      console.warn(
        `[FinalizarIrrigacaoService] ⚠️ Encerrando irrigação '${registro.id}' com status '${statusFinal}'. Consumo não será computado.`
      );
      return await this.historicoRepository.finalizar(registro.id, {
        finalizadoEm: dataTermino,
        duracaoSegundos,
        consumoLitros: null,
        tipoConsumo: TipoMedicaoConsumo.ESTIMADO,
        status: statusFinal,
        vazaoConfigurada: null,
        observacao:
          dados.observacao ||
          `Irrigação encerrada anormalmente com status ${statusFinal}.`,
      });
    }

    // 4. Cálculo do consumo de água
    const resultadoCalculo = this.calculadoraConsumo.calcular({
      duracaoSegundos,
      pulsosSensor: dados.pulsosSensor,
      leituraMedidorLitros: dados.leituraMedidorLitros,
    });

    let observacoesFinais = dados.observacao || registro.observacao || "";
    if (resultadoCalculo.avisoConfiguracao) {
      observacoesFinais = observacoesFinais
        ? `${observacoesFinais} | ${resultadoCalculo.avisoConfiguracao}`
        : resultadoCalculo.avisoConfiguracao;
    }

    console.log(
      `[FinalizarIrrigacaoService] ✅ Finalizando irrigação ${registro.id}: Duração=${duracaoSegundos}s, Consumo=${resultadoCalculo.consumoLitros}L (${resultadoCalculo.tipoConsumo}), Vazão=${resultadoCalculo.vazaoUtilizada} LPM`
    );

    // 5. Persistência atômica no banco de dados
    return await this.historicoRepository.finalizar(registro.id, {
      finalizadoEm: dataTermino,
      duracaoSegundos,
      consumoLitros: resultadoCalculo.consumoLitros,
      tipoConsumo: resultadoCalculo.tipoConsumo,
      status: StatusIrrigacao.CONCLUIDA,
      vazaoConfigurada: resultadoCalculo.vazaoUtilizada,
      observacao: observacoesFinais || null,
    });
  }
}
