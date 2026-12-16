import { StatusIrrigacao } from "@prisma/client";
import {
  IHistoricoIrrigacaoRepository,
  HistoricoIrrigacaoEntity,
} from "../repositories/IHistoricoIrrigacaoRepository";
import {
  normalizarFazenda,
  normalizarSetor,
} from "../../../shared/utils/normalizacao";

export interface ConsultarHistoricoRequest {
  fazenda?: string;
  setor?: string;
  status?: StatusIrrigacao;
  dataInicio?: string | Date;
  dataFim?: string | Date;
  pagina?: number;
  limite?: number;
}

export interface HistoricoPaginadoResponse {
  total: number;
  pagina: number;
  limite: number;
  totalPaginas: number;
  dados: HistoricoIrrigacaoEntity[];
}

export class ConsultarHistoricoService {
  constructor(
    private readonly historicoRepository: IHistoricoIrrigacaoRepository
  ) {}

  async listar(filtros: ConsultarHistoricoRequest): Promise<HistoricoPaginadoResponse> {
    const dataInicioParsed = filtros.dataInicio
      ? new Date(filtros.dataInicio)
      : undefined;
    const dataFimParsed = filtros.dataFim ? new Date(filtros.dataFim) : undefined;

    if (dataInicioParsed && isNaN(dataInicioParsed.getTime())) {
      throw new Error("Parâmetro 'dataInicio' inválido. Use formato ISO 8601.");
    }
    if (dataFimParsed && isNaN(dataFimParsed.getTime())) {
      throw new Error("Parâmetro 'dataFim' inválido. Use formato ISO 8601.");
    }

    const fazendaNormalizada = filtros.fazenda
      ? normalizarFazenda(filtros.fazenda)
      : undefined;
    const setorNormalizado = filtros.setor
      ? normalizarSetor(filtros.setor)
      : undefined;

    const resultado = await this.historicoRepository.listarPaginado({
      fazenda: fazendaNormalizada,
      setor: setorNormalizado,
      status: filtros.status,
      dataInicio: dataInicioParsed,
      dataFim: dataFimParsed,
      pagina: filtros.pagina ? Number(filtros.pagina) : 1,
      limite: filtros.limite ? Number(filtros.limite) : 20,
    });

    return {
      total: resultado.total,
      pagina: resultado.pagina,
      limite: resultado.limite,
      totalPaginas: resultado.totalPaginas,
      dados: resultado.registros,
    };
  }

  async obterPorId(id: string): Promise<HistoricoIrrigacaoEntity> {
    if (!id || id.trim() === "") {
      throw new Error("O parâmetro 'id' é obrigatório.");
    }

    const registro = await this.historicoRepository.buscarPorId(id.trim());

    if (!registro) {
      throw new Error(`Registro de irrigação com ID '${id}' não encontrado.`);
    }

    return registro;
  }
}
