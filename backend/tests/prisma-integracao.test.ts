import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../src/config/database";
import { PrismaHistoricoIrrigacaoRepository } from "../src/modules/irrigacao/repositories/PrismaHistoricoIrrigacaoRepository";
import { IniciarIrrigacaoService } from "../src/modules/irrigacao/services/IniciarIrrigacaoService";
import { FinalizarIrrigacaoService } from "../src/modules/irrigacao/services/FinalizarIrrigacaoService";
import { ConsultarConsumoService } from "../src/modules/irrigacao/services/ConsultarConsumoService";
import { EstimativaVazaoCalculadora } from "../src/modules/irrigacao/services/CalcularConsumoService";
import { ModoAcionamento, StatusIrrigacao, TipoMedicaoConsumo } from "@prisma/client";

describe("Teste de Integração com PostgreSQL (Prisma)", () => {
  const repository = new PrismaHistoricoIrrigacaoRepository(prisma);
  const FAZENDA_TESTE = "fazenda_teste_integracao";
  const SETOR_TESTE = "setor_teste_integracao";

  before(async () => {
    // Limpa dados de testes anteriores dessa fazenda específica
    await prisma.historicoIrrigacao.deleteMany({
      where: { fazenda: FAZENDA_TESTE },
    });
  });

  after(async () => {
    // Limpeza ao final
    await prisma.historicoIrrigacao.deleteMany({
      where: { fazenda: FAZENDA_TESTE },
    });
    await prisma.$disconnect();
  });

  it("deve persistir no banco real o ciclo completo: início, finalização, duração e consumo", async () => {
    const iniciarService = new IniciarIrrigacaoService(repository);
    const finalizarService = new FinalizarIrrigacaoService(
      repository,
      new EstimativaVazaoCalculadora(30.0) // 30 LPM
    );

    // 1. Iniciar irrigação real
    const dataInicio = new Date(Date.now() - 60 * 1000); // 60 segundos atrás
    const regIniciado = await iniciarService.executar({
      fazenda: FAZENDA_TESTE,
      setor: SETOR_TESTE,
      modoAcionamento: ModoAcionamento.MANUAL,
      iniciadoEm: dataInicio,
      observacao: "Teste de integração backend",
    });

    assert.ok(regIniciado.id);
    assert.equal(regIniciado.status, StatusIrrigacao.EM_ANDAMENTO);
    assert.equal(regIniciado.duracaoSegundos, null);
    assert.equal(regIniciado.consumoLitros, null);

    // 2. Finalizar irrigação real
    const dataFim = new Date(dataInicio.getTime() + 60 * 1000);
    const regFinalizado = await finalizarService.executar({
      id: regIniciado.id,
      finalizadoEm: dataFim,
    });

    assert.equal(regFinalizado.status, StatusIrrigacao.CONCLUIDA);
    assert.equal(regFinalizado.duracaoSegundos, 60);
    assert.equal(regFinalizado.consumoLitros, 30.0); // (60 / 60) * 30 LPM = 30 Litros
    assert.equal(regFinalizado.tipoConsumo, TipoMedicaoConsumo.ESTIMADO);

    // 3. Consultar no banco via aggregate
    const consumoService = new ConsultarConsumoService(repository);
    const relatorio = await consumoService.executar({
      fazenda: FAZENDA_TESTE,
      setor: SETOR_TESTE,
    });

    assert.equal(relatorio.hoje.totalLitros, 30.0);
    assert.equal(relatorio.hoje.totalTempoSegundos, 60);
    assert.equal(relatorio.hoje.totalCiclosConcluidos, 1);
  });
});
