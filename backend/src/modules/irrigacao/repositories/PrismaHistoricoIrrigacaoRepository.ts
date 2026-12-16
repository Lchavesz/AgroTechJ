import { PrismaClient, Prisma, StatusIrrigacao } from "@prisma/client";
import {
  IHistoricoIrrigacaoRepository,
  HistoricoIrrigacaoEntity,
  IniciarIrrigacaoDTO,
  FinalizarIrrigacaoDTO,
  FiltrosHistoricoDTO,
  ConsumoAgregadoPeriodoDTO,
} from "./IHistoricoIrrigacaoRepository";
import {
  normalizarFazenda,
  normalizarSetor,
} from "../../../shared/utils/normalizacao";

export class PrismaHistoricoIrrigacaoRepository
  implements IHistoricoIrrigacaoRepository
{
  constructor(private readonly prisma: PrismaClient) {}

  async buscarAtiva(
    fazenda: string,
    setor: string
  ): Promise<HistoricoIrrigacaoEntity | null> {
    const fazendaNorm = normalizarFazenda(fazenda);
    const fazendaBruta = fazenda.trim();
    const valoresFazenda = Array.from(new Set([fazendaNorm, fazendaBruta])).filter(Boolean);

    const setorNorm = normalizarSetor(setor);
    const setorBruto = setor.trim();
    const valoresSetor = Array.from(new Set([setorNorm, setorBruto])).filter(Boolean);

    const registro = await this.prisma.historicoIrrigacao.findFirst({
      where: {
        fazenda:
          valoresFazenda.length > 1
            ? { in: valoresFazenda, mode: "insensitive" }
            : { equals: fazendaNorm, mode: "insensitive" },
        setor:
          valoresSetor.length > 1
            ? { in: valoresSetor, mode: "insensitive" }
            : { equals: setorNorm, mode: "insensitive" },
        status: StatusIrrigacao.EM_ANDAMENTO,
      },
      orderBy: {
        iniciadoEm: "desc",
      },
    });

    return registro;
  }

  async buscarPorId(id: string): Promise<HistoricoIrrigacaoEntity | null> {
    const registro = await this.prisma.historicoIrrigacao.findUnique({
      where: { id },
    });

    return registro;
  }

  async iniciar(dados: IniciarIrrigacaoDTO): Promise<HistoricoIrrigacaoEntity> {
    // Uso de transação para evitar condições de corrida (múltiplas requisições concorrentes criando irrigações simultâneas)
    return await this.prisma.$transaction(async (tx) => {
      const ativa = await tx.historicoIrrigacao.findFirst({
        where: {
          fazenda: dados.fazenda,
          setor: dados.setor,
          status: StatusIrrigacao.EM_ANDAMENTO,
        },
      });

      if (ativa) {
        throw new Error(
          `Já existe uma irrigação em andamento para a fazenda '${dados.fazenda}', setor '${dados.setor}' (ID: ${ativa.id}).`
        );
      }

      const novoRegistro = await tx.historicoIrrigacao.create({
        data: {
          fazenda: dados.fazenda,
          setor: dados.setor,
          modoAcionamento: dados.modoAcionamento,
          iniciadoEm: dados.iniciadoEm || new Date(),
          status: StatusIrrigacao.EM_ANDAMENTO,
          observacao: dados.observacao || null,
        },
      });

      return novoRegistro;
    });
  }

  async finalizar(
    id: string,
    dados: FinalizarIrrigacaoDTO
  ): Promise<HistoricoIrrigacaoEntity> {
    return await this.prisma.$transaction(async (tx) => {
      const registro = await tx.historicoIrrigacao.findUnique({
        where: { id },
      });

      if (!registro) {
        throw new Error(`Registro de irrigação '${id}' não encontrado.`);
      }

      if (registro.status !== StatusIrrigacao.EM_ANDAMENTO) {
        throw new Error(
          `A irrigação '${id}' não está em andamento (status atual: ${registro.status}). Não pode ser finalizada novamente.`
        );
      }

      const registroAtualizado = await tx.historicoIrrigacao.update({
        where: { id },
        data: {
          finalizadoEm: dados.finalizadoEm,
          duracaoSegundos: dados.duracaoSegundos,
          consumoLitros: dados.consumoLitros,
          tipoConsumo: dados.tipoConsumo,
          status: dados.status,
          vazaoConfigurada: dados.vazaoConfigurada,
          observacao: dados.observacao ?? registro.observacao,
        },
      });

      return registroAtualizado;
    });
  }

  async listarPaginado(filtros: FiltrosHistoricoDTO): Promise<{
    total: number;
    pagina: number;
    limite: number;
    totalPaginas: number;
    registros: HistoricoIrrigacaoEntity[];
  }> {
    const pagina = Math.max(1, filtros.pagina || 1);
    const limite = Math.min(100, Math.max(1, filtros.limite || 20));
    const skip = (pagina - 1) * limite;

    const where: Prisma.HistoricoIrrigacaoWhereInput = {};

    if (filtros.fazenda) {
      const fazendaNorm = normalizarFazenda(filtros.fazenda);
      const fazendaBruta = filtros.fazenda.trim();
      const valoresFazenda = Array.from(new Set([fazendaNorm, fazendaBruta])).filter(Boolean);

      where.fazenda =
        valoresFazenda.length > 1
          ? { in: valoresFazenda, mode: "insensitive" }
          : { equals: fazendaNorm, mode: "insensitive" };
    }
    if (filtros.setor) {
      const setorNorm = normalizarSetor(filtros.setor);
      const setorBruto = filtros.setor.trim();
      const valoresSetor = Array.from(new Set([setorNorm, setorBruto])).filter(Boolean);

      where.setor =
        valoresSetor.length > 1
          ? { in: valoresSetor, mode: "insensitive" }
          : { equals: setorNorm, mode: "insensitive" };
    }
    if (filtros.status) {
      where.status = filtros.status;
    }

    if (filtros.dataInicio || filtros.dataFim) {
      where.iniciadoEm = {};
      if (filtros.dataInicio) {
        where.iniciadoEm.gte = filtros.dataInicio;
      }
      if (filtros.dataFim) {
        where.iniciadoEm.lte = filtros.dataFim;
      }
    }

    const [total, registros] = await Promise.all([
      this.prisma.historicoIrrigacao.count({ where }),
      this.prisma.historicoIrrigacao.findMany({
        where,
        orderBy: {
          iniciadoEm: "desc",
        },
        skip,
        take: limite,
      }),
    ]);

    return {
      total,
      pagina,
      limite,
      totalPaginas: Math.ceil(total / limite) || 1,
      registros,
    };
  }

  async obterConsumoPeriodo(
    inicio: Date,
    fim: Date,
    fazenda?: string,
    setor?: string
  ): Promise<ConsumoAgregadoPeriodoDTO> {
    const where: Prisma.HistoricoIrrigacaoWhereInput = {
      // Regra de ouro: apenas irrigações concluídas somam consumo e duração
      status: StatusIrrigacao.CONCLUIDA,
      iniciadoEm: {
        gte: inicio,
        lte: fim,
      },
    };

    if (fazenda) {
      const fazendaNorm = normalizarFazenda(fazenda);
      const fazendaBruta = fazenda.trim();
      const valoresFazenda = Array.from(new Set([fazendaNorm, fazendaBruta])).filter(Boolean);

      where.fazenda =
        valoresFazenda.length > 1
          ? { in: valoresFazenda, mode: "insensitive" }
          : { equals: fazendaNorm, mode: "insensitive" };
    }

    if (setor) {
      const setorNorm = normalizarSetor(setor);
      const setorBruto = setor.trim();
      const valoresSetor = Array.from(new Set([setorNorm, setorBruto])).filter(Boolean);

      where.setor =
        valoresSetor.length > 1
          ? { in: valoresSetor, mode: "insensitive" }
          : { equals: setorNorm, mode: "insensitive" };
    }

    const agregacao = await this.prisma.historicoIrrigacao.aggregate({
      where,
      _sum: {
        consumoLitros: true,
        duracaoSegundos: true,
      },
      _count: {
        id: true,
      },
    });

    return {
      totalLitros: Number((agregacao._sum.consumoLitros || 0).toFixed(2)),
      totalSegundos: agregacao._sum.duracaoSegundos || 0,
      totalCiclosConcluidos: agregacao._count.id || 0,
    };
  }

  async reconciliarInterrompidas(tempoLimiteMinutos: number = 60): Promise<number> {
    const dataLimite = new Date(Date.now() - tempoLimiteMinutos * 60 * 1000);

    const resultado = await this.prisma.historicoIrrigacao.updateMany({
      where: {
        status: StatusIrrigacao.EM_ANDAMENTO,
        iniciadoEm: {
          lt: dataLimite,
        },
      },
      data: {
        status: StatusIrrigacao.FALHA,
        observacao:
          "Irrigação marcada como falha após tempo limite excedido sem confirmação de encerramento (reinicialização ou falha de comunicação).",
      },
    });

    return resultado.count;
  }
}
