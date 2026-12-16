import { ModoAcionamento } from "@prisma/client";
import {
  IHistoricoIrrigacaoRepository,
  HistoricoIrrigacaoEntity,
} from "../repositories/IHistoricoIrrigacaoRepository";
import {
  normalizarFazenda,
  normalizarSetor,
} from "../../../shared/utils/normalizacao";

export interface IniciarIrrigacaoRequest {
  fazenda: string;
  setor: string;
  modoAcionamento?: ModoAcionamento;
  iniciadoEm?: Date;
  observacao?: string;
}

export class IniciarIrrigacaoService {
  constructor(
    private readonly historicoRepository: IHistoricoIrrigacaoRepository
  ) {}

  async executar(dados: IniciarIrrigacaoRequest): Promise<HistoricoIrrigacaoEntity> {
    if (!dados.fazenda || dados.fazenda.trim() === "") {
      throw new Error("O campo 'fazenda' é obrigatório.");
    }
    if (!dados.setor || dados.setor.trim() === "") {
      throw new Error("O campo 'setor' é obrigatório.");
    }

    const fazendaNormalizada = normalizarFazenda(dados.fazenda);
    const setorNormalizado = normalizarSetor(dados.setor);

    // 1. Verifica se já existe uma irrigação em andamento (com fallback para registros legados)
    let ativaExistente = await this.historicoRepository.buscarAtiva(
      fazendaNormalizada,
      setorNormalizado
    );

    if (
      !ativaExistente &&
      (fazendaNormalizada !== dados.fazenda.trim() ||
        setorNormalizado !== dados.setor.trim())
    ) {
      ativaExistente = await this.historicoRepository.buscarAtiva(
        dados.fazenda.trim(),
        dados.setor.trim()
      );
    }

    if (ativaExistente) {
      console.warn(
        `[IniciarIrrigacaoService] ⚠️ Já existe irrigação ativa para ${fazendaNormalizada}/${setorNormalizado} (ID: ${ativaExistente.id}). Evitando duplicação.`
      );
      return ativaExistente;
    }

    const modo = dados.modoAcionamento || ModoAcionamento.MANUAL;
    const dataInicio = dados.iniciadoEm || new Date();

    console.log(
      `[IniciarIrrigacaoService] 🚀 Registrando início real de irrigação: Fazenda=${fazendaNormalizada}, Setor=${setorNormalizado}, Modo=${modo}, Início=${dataInicio.toISOString()}`
    );

    // 2. Criação atômica do registro
    return await this.historicoRepository.iniciar({
      fazenda: fazendaNormalizada,
      setor: setorNormalizado,
      modoAcionamento: modo,
      iniciadoEm: dataInicio,
      observacao: dados.observacao,
    });
  }
}
