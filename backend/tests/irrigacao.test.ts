import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  EstimativaVazaoCalculadora,
  SensorFluxoCalculadora,
} from "../src/modules/irrigacao/services/CalcularConsumoService";
import { IniciarIrrigacaoService } from "../src/modules/irrigacao/services/IniciarIrrigacaoService";
import { FinalizarIrrigacaoService } from "../src/modules/irrigacao/services/FinalizarIrrigacaoService";
import { ConsultarConsumoService } from "../src/modules/irrigacao/services/ConsultarConsumoService";
import { ReconciliarIrrigacoesService } from "../src/modules/irrigacao/services/ReconciliarIrrigacoesService";
import {
  IHistoricoIrrigacaoRepository,
  HistoricoIrrigacaoEntity,
  IniciarIrrigacaoDTO,
  FinalizarIrrigacaoDTO,
  FiltrosHistoricoDTO,
  ConsumoAgregadoPeriodoDTO,
} from "../src/modules/irrigacao/repositories/IHistoricoIrrigacaoRepository";
import {
  ModoAcionamento,
  StatusIrrigacao,
  TipoMedicaoConsumo,
} from "@prisma/client";

// Repositório Mock em memória para testes unitários isolados
class InMemoryHistoricoIrrigacaoRepository
  implements IHistoricoIrrigacaoRepository
{
  public itens: HistoricoIrrigacaoEntity[] = [];

  async buscarAtiva(
    fazenda: string,
    setor: string
  ): Promise<HistoricoIrrigacaoEntity | null> {
    const item = this.itens.find(
      (r) =>
        r.fazenda === fazenda &&
        r.setor === setor &&
        r.status === StatusIrrigacao.EM_ANDAMENTO
    );
    return item || null;
  }

  async buscarPorId(id: string): Promise<HistoricoIrrigacaoEntity | null> {
    const item = this.itens.find((r) => r.id === id);
    return item || null;
  }

  async iniciar(dados: IniciarIrrigacaoDTO): Promise<HistoricoIrrigacaoEntity> {
    const ativa = await this.buscarAtiva(dados.fazenda, dados.setor);
    if (ativa) {
      throw new Error(`Já existe uma irrigação em andamento.`);
    }

    const agora = new Date();
    const novo: HistoricoIrrigacaoEntity = {
      id: `irrigacao_${Date.now()}_${Math.random().toString(16).substring(2, 6)}`,
      fazenda: dados.fazenda,
      setor: dados.setor,
      iniciadoEm: dados.iniciadoEm || agora,
      finalizadoEm: null,
      duracaoSegundos: null,
      consumoLitros: null,
      tipoConsumo: TipoMedicaoConsumo.ESTIMADO,
      modoAcionamento: dados.modoAcionamento,
      status: StatusIrrigacao.EM_ANDAMENTO,
      vazaoConfigurada: null,
      observacao: dados.observacao || null,
      criadoEm: agora,
      atualizadoEm: agora,
    };

    this.itens.push(novo);
    return novo;
  }

  async finalizar(
    id: string,
    dados: FinalizarIrrigacaoDTO
  ): Promise<HistoricoIrrigacaoEntity> {
    const index = this.itens.findIndex((r) => r.id === id);
    if (index === -1) {
      throw new Error("Registro não encontrado.");
    }

    const existente = this.itens[index];
    if (existente.status !== StatusIrrigacao.EM_ANDAMENTO) {
      throw new Error("A irrigação não está em andamento.");
    }

    const atualizado: HistoricoIrrigacaoEntity = {
      ...existente,
      finalizadoEm: dados.finalizadoEm,
      duracaoSegundos: dados.duracaoSegundos,
      consumoLitros: dados.consumoLitros,
      tipoConsumo: dados.tipoConsumo,
      status: dados.status,
      vazaoConfigurada: dados.vazaoConfigurada,
      observacao: dados.observacao ?? existente.observacao,
      atualizadoEm: new Date(),
    };

    this.itens[index] = atualizado;
    return atualizado;
  }

  async listarPaginado(filtros: FiltrosHistoricoDTO) {
    let filtrados = [...this.itens];
    if (filtros.fazenda) filtrados = filtrados.filter((r) => r.fazenda === filtros.fazenda);
    if (filtros.setor) filtrados = filtrados.filter((r) => r.setor === filtros.setor);
    if (filtros.status) filtrados = filtrados.filter((r) => r.status === filtros.status);

    const pagina = filtros.pagina || 1;
    const limite = filtros.limite || 20;

    return {
      total: filtrados.length,
      pagina,
      limite,
      totalPaginas: Math.ceil(filtrados.length / limite) || 1,
      registros: filtrados.slice((pagina - 1) * limite, pagina * limite),
    };
  }

  async obterConsumoPeriodo(
    inicio: Date,
    fim: Date,
    fazenda?: string,
    setor?: string
  ): Promise<ConsumoAgregadoPeriodoDTO> {
    const concluidas = this.itens.filter((r) => {
      if (r.status !== StatusIrrigacao.CONCLUIDA) return false;
      if (fazenda && r.fazenda !== fazenda) return false;
      if (setor && r.setor !== setor) return false;
      return r.iniciadoEm >= inicio && r.iniciadoEm <= fim;
    });

    const totalLitros = concluidas.reduce((acc, cur) => acc + (cur.consumoLitros || 0), 0);
    const totalSegundos = concluidas.reduce((acc, cur) => acc + (cur.duracaoSegundos || 0), 0);

    return {
      totalLitros: Number(totalLitros.toFixed(2)),
      totalSegundos,
      totalCiclosConcluidos: concluidas.length,
    };
  }

  async reconciliarInterrompidas(tempoLimiteMinutos: number = 60): Promise<number> {
    const dataLimite = new Date(Date.now() - tempoLimiteMinutos * 60 * 1000);
    let alterados = 0;

    for (const item of this.itens) {
      if (item.status === StatusIrrigacao.EM_ANDAMENTO && item.iniciadoEm < dataLimite) {
        item.status = StatusIrrigacao.FALHA;
        item.observacao = "Reconciliado por inatividade/reinício";
        alterados++;
      }
    }

    return alterados;
  }
}

describe("Módulo de Irrigação e Consumo de Água", () => {
  describe("3. Cálculo do Consumo de Água (Estimativa e Sensor)", () => {
    it("deve calcular o consumo em litros com base na fórmula (duração / 60) * vazão", () => {
      // 120 segundos (2 minutos) a 30 LPM = 60 Litros
      const calculadora = new EstimativaVazaoCalculadora(30.0);
      const resultado = calculadora.calcular({ duracaoSegundos: 120 });

      assert.equal(resultado.consumoLitros, 60.0);
      assert.equal(resultado.tipoConsumo, TipoMedicaoConsumo.ESTIMADO);
      assert.equal(resultado.vazaoUtilizada, 30.0);
    });

    it("deve calcular frações de minutos corretamente", () => {
      // 45 segundos a 20 LPM = (45 / 60) * 20 = 15 Litros
      const calculadora = new EstimativaVazaoCalculadora(20.0);
      const resultado = calculadora.calcular({ duracaoSegundos: 45 });

      assert.equal(resultado.consumoLitros, 15.0);
    });

    it("não deve inventar vazão se ela não estiver configurada no backend", () => {
      const calculadoraSemVazao = new EstimativaVazaoCalculadora(null);
      const resultado = calculadoraSemVazao.calcular({ duracaoSegundos: 180 });

      assert.equal(resultado.consumoLitros, null);
      assert.equal(resultado.tipoConsumo, TipoMedicaoConsumo.ESTIMADO);
      assert.match(
        resultado.avisoConfiguracao || "",
        /Vazão da bomba não configurada/
      );
    });

    it("deve suportar medição por sensor físico de fluxo marcando TipoMedicaoConsumo.MEDIDO", () => {
      const calculadoraSensor = new SensorFluxoCalculadora(450); // 450 pulsos = 1L
      const resultadoPulsos = calculadoraSensor.calcular({
        duracaoSegundos: 60,
        pulsosSensor: 900,
      });

      assert.equal(resultadoPulsos.consumoLitros, 2.0);
      assert.equal(resultadoPulsos.tipoConsumo, TipoMedicaoConsumo.MEDIDO);

      const resultadoMedidorDireto = calculadoraSensor.calcular({
        duracaoSegundos: 60,
        leituraMedidorLitros: 125.75,
      });
      assert.equal(resultadoMedidorDireto.consumoLitros, 125.75);
      assert.equal(resultadoMedidorDireto.tipoConsumo, TipoMedicaoConsumo.MEDIDO);
    });
  });

  describe("2. Histórico de Irrigação e Prevenção de Duplicidade", () => {
    it("deve registrar o início da irrigação com status EM_ANDAMENTO", async () => {
      const repo = new InMemoryHistoricoIrrigacaoRepository();
      const service = new IniciarIrrigacaoService(repo);

      const registro = await service.executar({
        fazenda: "fazenda-esperanca",
        setor: "setor-norte",
        modoAcionamento: ModoAcionamento.MANUAL,
      });

      assert.ok(registro.id);
      assert.equal(registro.fazenda, "fazenda-esperanca");
      assert.equal(registro.setor, "setor-norte");
      assert.equal(registro.status, StatusIrrigacao.EM_ANDAMENTO);
      assert.equal(registro.duracaoSegundos, null);
      assert.equal(registro.consumoLitros, null);
    });

    it("não deve criar vários registros para a mesma irrigação em andamento no mesmo setor", async () => {
      const repo = new InMemoryHistoricoIrrigacaoRepository();
      const service = new IniciarIrrigacaoService(repo);

      const r1 = await service.executar({
        fazenda: "limoeiro",
        setor: "setor1",
      });

      // Segunda chamada com irrigação ainda ativa deve reutilizar/retornar o registro existente
      const r2 = await service.executar({
        fazenda: "limoeiro",
        setor: "setor1",
      });

      assert.equal(r1.id, r2.id);
      assert.equal(repo.itens.length, 1);
    });

    it("deve finalizar o registro existente calculando a duração e o consumo", async () => {
      const repo = new InMemoryHistoricoIrrigacaoRepository();
      const iniciarService = new IniciarIrrigacaoService(repo);
      const finalizarService = new FinalizarIrrigacaoService(
        repo,
        new EstimativaVazaoCalculadora(25.0)
      );

      const inicio = new Date(Date.now() - 120 * 1000); // 120s atrás
      const registroIniciado = await iniciarService.executar({
        fazenda: "limoeiro",
        setor: "setor1",
        iniciadoEm: inicio,
      });

      const fim = new Date(inicio.getTime() + 120 * 1000);
      const registroFinalizado = await finalizarService.executar({
        id: registroIniciado.id,
        finalizadoEm: fim,
      });

      assert.equal(registroFinalizado.status, StatusIrrigacao.CONCLUIDA);
      assert.equal(registroFinalizado.duracaoSegundos, 120);
      assert.equal(registroFinalizado.consumoLitros, 50.0); // (120/60) * 25 = 50L
      assert.equal(registroFinalizado.vazaoConfigurada, 25.0);
    });

    it("não deve permitir finalizar duas vezes o mesmo registro de irrigação", async () => {
      const repo = new InMemoryHistoricoIrrigacaoRepository();
      const iniciarService = new IniciarIrrigacaoService(repo);
      const finalizarService = new FinalizarIrrigacaoService(
        repo,
        new EstimativaVazaoCalculadora(25.0)
      );

      const reg = await iniciarService.executar({
        fazenda: "limoeiro",
        setor: "setor1",
      });

      await finalizarService.executar({ id: reg.id });

      await assert.rejects(
        async () => {
          await finalizarService.executar({ id: reg.id });
        },
        {
          message: /já foi encerrada|não está em andamento/,
        }
      );
    });

    it("não deve permitir que o cliente envie data de término anterior à de início", async () => {
      const repo = new InMemoryHistoricoIrrigacaoRepository();
      const iniciarService = new IniciarIrrigacaoService(repo);
      const finalizarService = new FinalizarIrrigacaoService(
        repo,
        new EstimativaVazaoCalculadora(25.0)
      );

      const inicio = new Date();
      const reg = await iniciarService.executar({
        fazenda: "limoeiro",
        setor: "setor1",
        iniciadoEm: inicio,
      });

      const dataInvalida = new Date(inicio.getTime() - 10000);

      await assert.rejects(
        async () => {
          await finalizarService.executar({
            id: reg.id,
            finalizadoEm: dataInvalida,
          });
        },
        {
          message: /data de término não pode ser anterior/,
        }
      );
    });
  });

  describe("7. Datas, Falhas e Agregações por Período", () => {
    it("não deve somar irrigações incompletas ou com falha no consumo total", async () => {
      const repo = new InMemoryHistoricoIrrigacaoRepository();
      const agora = new Date();

      // Irrigação concluída
      repo.itens.push({
        id: "1",
        fazenda: "limoeiro",
        setor: "setor1",
        iniciadoEm: agora,
        finalizadoEm: new Date(agora.getTime() + 60000),
        duracaoSegundos: 60,
        consumoLitros: 25.0,
        tipoConsumo: TipoMedicaoConsumo.ESTIMADO,
        modoAcionamento: ModoAcionamento.MANUAL,
        status: StatusIrrigacao.CONCLUIDA,
        vazaoConfigurada: 25.0,
        observacao: null,
        criadoEm: agora,
        atualizadoEm: agora,
      });

      // Irrigação em andamento
      repo.itens.push({
        id: "2",
        fazenda: "limoeiro",
        setor: "setor1",
        iniciadoEm: agora,
        finalizadoEm: null,
        duracaoSegundos: null,
        consumoLitros: null,
        tipoConsumo: TipoMedicaoConsumo.ESTIMADO,
        modoAcionamento: ModoAcionamento.MANUAL,
        status: StatusIrrigacao.EM_ANDAMENTO,
        vazaoConfigurada: null,
        observacao: null,
        criadoEm: agora,
        atualizadoEm: agora,
      });

      // Irrigação marcada como falha (não deve somar consumo)
      repo.itens.push({
        id: "3",
        fazenda: "limoeiro",
        setor: "setor1",
        iniciadoEm: agora,
        finalizadoEm: new Date(agora.getTime() + 30000),
        duracaoSegundos: 30,
        consumoLitros: null,
        tipoConsumo: TipoMedicaoConsumo.ESTIMADO,
        modoAcionamento: ModoAcionamento.MANUAL,
        status: StatusIrrigacao.FALHA,
        vazaoConfigurada: null,
        observacao: "Falha de comunicação",
        criadoEm: agora,
        atualizadoEm: agora,
      });

      const consultaService = new ConsultarConsumoService(repo, "America/Sao_Paulo");
      const relatorio = await consultaService.executar({ dataReferencia: agora });

      // Apenas a concluída deve entrar no cálculo (25.0 L e 60s)
      assert.equal(relatorio.hoje.totalLitros, 25.0);
      assert.equal(relatorio.hoje.totalTempoSegundos, 60);
      assert.equal(relatorio.hoje.totalCiclosConcluidos, 1);
    });

    it("deve reconciliar irrigações abandonadas após reinicialização do servidor sem inventar consumos", async () => {
      const repo = new InMemoryHistoricoIrrigacaoRepository();
      const duasHorasAtras = new Date(Date.now() - 2 * 60 * 60 * 1000);

      repo.itens.push({
        id: "orfan",
        fazenda: "limoeiro",
        setor: "setor1",
        iniciadoEm: duasHorasAtras,
        finalizadoEm: null,
        duracaoSegundos: null,
        consumoLitros: null,
        tipoConsumo: TipoMedicaoConsumo.ESTIMADO,
        modoAcionamento: ModoAcionamento.MANUAL,
        status: StatusIrrigacao.EM_ANDAMENTO,
        vazaoConfigurada: null,
        observacao: null,
        criadoEm: duasHorasAtras,
        atualizadoEm: duasHorasAtras,
      });

      const reconciliador = new ReconciliarIrrigacoesService(repo);
      const totalReconciliadas = await reconciliador.executar(60);

      assert.equal(totalReconciliadas, 1);
      assert.equal(repo.itens[0].status, StatusIrrigacao.FALHA);
      assert.equal(repo.itens[0].consumoLitros, null); // Não inventa consumo!
    });
  });
});
