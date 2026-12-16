import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  EstimativaVazaoCalculadora,
} from "../src/modules/irrigacao/services/CalcularConsumoService";
import { IniciarIrrigacaoService } from "../src/modules/irrigacao/services/IniciarIrrigacaoService";
import { FinalizarIrrigacaoService } from "../src/modules/irrigacao/services/FinalizarIrrigacaoService";
import { ConsultarHistoricoService } from "../src/modules/irrigacao/services/ConsultarHistoricoService";
import { ConsultarConsumoService } from "../src/modules/irrigacao/services/ConsultarConsumoService";
import { criarIrrigacaoRoutes } from "../src/routes/irrigacaoRoutes";
import { bombaRoutes } from "../src/routes/bombaRoutes";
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
import { MqttClient } from "mqtt";

// Mock InMemory Repository
class MockHistoricoRepository implements IHistoricoIrrigacaoRepository {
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
      throw new Error("Já existe uma irrigação em andamento.");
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
      throw new Error(
        `A irrigação '${id}' não está em andamento (status atual: ${existente.status}).`
      );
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

    // Ordenação desc por iniciadoEm
    filtrados.sort((a, b) => b.iniciadoEm.getTime() - a.iniciadoEm.getTime());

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
    return 0;
  }
}

// Helper para despachar requisições diretamente para o roteador Express sem socket de rede
function simularRequisicao(
  router: any,
  metodo: string,
  url: string,
  body?: any
): Promise<{ status: number; body: any }> {
  return new Promise((resolve) => {
    let statusCode = 200;
    const res: any = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      json(data: any) {
        resolve({ status: statusCode, body: data });
      },
    };

    const parsedUrl = new URL(url, "http://localhost");
    const query: Record<string, string> = {};
    parsedUrl.searchParams.forEach((val, key) => {
      query[key] = val;
    });

    const req: any = {
      method: metodo,
      url: parsedUrl.pathname + parsedUrl.search,
      originalUrl: url,
      body: body || {},
      query,
      params: {},
      headers: { "content-type": "application/json" },
    };

    router.handle(req, res, (err: any) => {
      if (err) {
        resolve({ status: 500, body: { erro: err.message || String(err) } });
      } else {
        resolve({ status: 404, body: { erro: "Rota não encontrada" } });
      }
    });
  });
}

describe("Integração ESP32/Wokwi - Histórico de Irrigação Automática", () => {
  const repo = new MockHistoricoRepository();
  const calculadoraConsumo = new EstimativaVazaoCalculadora(25.0); // 25 LPM
  const iniciarService = new IniciarIrrigacaoService(repo);
  const finalizarService = new FinalizarIrrigacaoService(repo, calculadoraConsumo);
  const consultarHistoricoService = new ConsultarHistoricoService(repo);
  const consultarConsumoService = new ConsultarConsumoService(repo);
  let mqttPublishedMessages: Array<{ topic: string; message: string }> = [];

  const mockMqttClient = {
    publish: (topic: string, message: any, options: any, callback: any) => {
      mqttPublishedMessages.push({
        topic,
        message: message.toString(),
      });
      if (typeof options === "function") {
        options();
      } else if (typeof callback === "function") {
        callback();
      }
    },
  } as unknown as MqttClient;

  const irrigacaoRouter = criarIrrigacaoRoutes(
    iniciarService,
    finalizarService,
    consultarHistoricoService,
    consultarConsumoService,
    mockMqttClient
  );

  const bombaRouter = bombaRoutes(
    iniciarService,
    finalizarService,
    mockMqttClient
  );

  it("1. Deve registrar início de irrigação automática com evento INICIADA", async () => {
    mqttPublishedMessages = [];

    const resposta = await simularRequisicao(
      irrigacaoRouter,
      "POST",
      "/automatica/evento",
      {
        fazenda: "Limoeiro",
        setor: "Setor 1",
        evento: "INICIADA",
        modoAcionamento: "AUTOMATICO",
        observacao: "Irrigação iniciada automaticamente devido à baixa umidade do solo.",
      }
    );

    assert.equal(resposta.status, 201);
    assert.equal(resposta.body.registro.modoAcionamento, ModoAcionamento.AUTOMATICO);
    assert.equal(resposta.body.registro.status, StatusIrrigacao.EM_ANDAMENTO);
    assert.equal(resposta.body.registro.fazenda, "limoeiro"); // Normalizado
    assert.equal(resposta.body.registro.setor, "setor1"); // Normalizado
    assert.equal(
      resposta.body.registro.observacao,
      "Irrigação iniciada automaticamente devido à baixa umidade do solo."
    );

    // REGRA CRÍTICA: Rota automática NÃO deve publicar MQTT
    assert.equal(
      mqttPublishedMessages.length,
      0,
      "A rota automática não deve emitir comandos MQTT para a bomba!"
    );
  });

  it("2. Deve ser idempotente: eventos INICIADA duplicados não criam irrigações duplicadas", async () => {
    // Segundo envio do mesmo evento INICIADA (ex: retry do ESP32)
    const resposta = await simularRequisicao(
      irrigacaoRouter,
      "POST",
      "/automatica/evento",
      {
        fazenda: "Limoeiro",
        setor: "Setor 1",
        evento: "INICIADA",
        modoAcionamento: "AUTOMATICO",
      }
    );

    assert.equal(resposta.status, 200); // 200 OK informando que já estava ativa
    assert.equal(resposta.body.registro.status, StatusIrrigacao.EM_ANDAMENTO);

    // Verifica que existe apenas 1 registro no banco
    const ativas = repo.itens.filter(
      (r) => r.fazenda === "limoeiro" && r.setor === "setor1"
    );
    assert.equal(ativas.length, 1);
  });

  it("3. Deve finalizar irrigação automática com evento FINALIZADA calculando duração e consumo", async () => {
    mqttPublishedMessages = [];

    // Ajusta o tempo de início para simular 120 segundos passados
    const ativa = repo.itens.find(
      (r) => r.fazenda === "limoeiro" && r.setor === "setor1"
    );
    assert.ok(ativa);
    ativa.iniciadoEm = new Date(Date.now() - 120 * 1000); // 120s atrás

    const resposta = await simularRequisicao(
      irrigacaoRouter,
      "POST",
      "/automatica/evento",
      {
        fazenda: "Limoeiro",
        setor: "Setor 1",
        evento: "FINALIZADA",
        observacao: "Irrigação encerrada automaticamente após atingir a umidade desejada.",
      }
    );

    assert.equal(resposta.status, 200);
    assert.equal(resposta.body.registro.status, StatusIrrigacao.CONCLUIDA);
    assert.ok(resposta.body.registro.duracaoSegundos >= 120);
    // Consumo com 25 LPM: (120 / 60) * 25 = 50L
    assert.ok(resposta.body.registro.consumoLitros >= 50.0);
    assert.equal(resposta.body.registro.tipoConsumo, TipoMedicaoConsumo.ESTIMADO);

    // REGRA CRÍTICA: Sem publicação MQTT
    assert.equal(mqttPublishedMessages.length, 0);
  });

  it("4. Deve ser idempotente: evento FINALIZADA duplicado retorna sucesso sem erro", async () => {
    // Retry do ESP32 para FINALIZADA quando a irrigação acabou de ser finalizada
    const resposta = await simularRequisicao(
      irrigacaoRouter,
      "POST",
      "/automatica/evento",
      {
        fazenda: "Limoeiro",
        setor: "Setor 1",
        evento: "FINALIZADA",
      }
    );

    assert.equal(resposta.status, 200);
    assert.equal(resposta.body.registro.status, StatusIrrigacao.CONCLUIDA);
  });

  it("5. Deve validar campos obrigatórios e rejeitar eventos inválidos", async () => {
    // Sem fazenda
    const res1 = await simularRequisicao(irrigacaoRouter, "POST", "/automatica/evento", {
      setor: "setor1",
      evento: "INICIADA",
    });
    assert.equal(res1.status, 400);

    // Sem setor
    const res2 = await simularRequisicao(irrigacaoRouter, "POST", "/automatica/evento", {
      fazenda: "limoeiro",
      evento: "INICIADA",
    });
    assert.equal(res2.status, 400);

    // Sem evento
    const res3 = await simularRequisicao(irrigacaoRouter, "POST", "/automatica/evento", {
      fazenda: "limoeiro",
      setor: "setor1",
    });
    assert.equal(res3.status, 400);

    // Evento inválido
    const res4 = await simularRequisicao(irrigacaoRouter, "POST", "/automatica/evento", {
      fazenda: "limoeiro",
      setor: "setor1",
      evento: "EXPLODIR",
    });
    assert.equal(res4.status, 400);
  });

  it("6. Deve manter o funcionamento do acionamento manual da bomba (/api/bomba) com MQTT", async () => {
    mqttPublishedMessages = [];

    // Acionamento manual via /api/bomba
    const resposta = await simularRequisicao(bombaRouter, "POST", "/", {
      acao: "LIGAR",
      fazenda: "limoeiro",
      setor: "setor1",
    });

    assert.equal(resposta.status, 200);
    assert.equal(resposta.body.acao, "LIGAR");
    assert.equal(resposta.body.registro.modoAcionamento, ModoAcionamento.MANUAL);

    // O acionamento manual DEVE publicar no broker MQTT
    assert.equal(mqttPublishedMessages.length, 1);
    assert.equal(mqttPublishedMessages[0].message, "LIGAR");
  });

  it("7. Deve consultar irrigação EM_ANDAMENTO usando filtros do frontend ('Limoeiro' e 'Setor 1') e encontrar registro normalizado ('limoeiro' e 'setor1')", async () => {
    // Consulta GET com parâmetros brutos/do frontend
    const resposta = await simularRequisicao(
      irrigacaoRouter,
      "GET",
      "/?status=EM_ANDAMENTO&fazenda=Limoeiro&setor=Setor%201"
    );

    assert.equal(resposta.status, 200);
    assert.ok(resposta.body.dados.length > 0, "Deveria encontrar a irrigação em andamento");
    const irrigacaoAtiva = resposta.body.dados[0];
    assert.equal(irrigacaoAtiva.status, StatusIrrigacao.EM_ANDAMENTO);
    assert.equal(irrigacaoAtiva.fazenda, "limoeiro");
    assert.equal(irrigacaoAtiva.setor, "setor1");
  });

  it("8. Deve consultar consumo de água usando filtros do frontend ('Limoeiro' e 'Setor 1') e retornar o total acumulado correto", async () => {
    // Consulta GET /consumo com parâmetros brutos/do frontend
    const resposta = await simularRequisicao(
      irrigacaoRouter,
      "GET",
      "/consumo?fazenda=Limoeiro&setor=Setor%201"
    );

    assert.equal(resposta.status, 200);
    assert.equal(resposta.body.fazenda, "limoeiro");
    assert.equal(resposta.body.setor, "setor1");
    assert.ok(
      resposta.body.hoje.totalLitros >= 50,
      `Consumo de hoje esperado >= 50L, obtido: ${resposta.body.hoje.totalLitros}`
    );
    assert.ok(
      resposta.body.hoje.totalCiclosConcluidos >= 1,
      "Deve ter pelo menos 1 ciclo concluído contabilizado"
    );
  });
});
