import "dotenv/config";
import express, { Request, Response } from "express";
import cors from "cors";
import mqtt from "mqtt";
import { createServer, Server as NetServer } from "net";
import { Aedes } from "aedes";
import { prisma } from "./config/database";
import { MQTT_CONFIG } from "./config/mqtt";
import { IRRIGACAO_CONFIG } from "./config/irrigacao";
import { buildCorsOptions } from "./config/cors";



// Módulo de Monitoramento
import { PrismaLeiturasRepository } from "./modules/monitoramento/repositories/PrismaLeiturasRepository";
import { WhatsappService } from "./shared/services/WhatsappService";
import { ProcessarLeituraService } from "./modules/monitoramento/services/ProcessarLeituraService";
import { LeituraSensorWorker } from "./modules/monitoramento/workers/LeituraSensorWorker";

// Módulo de Irrigação e Consumo
import { PrismaHistoricoIrrigacaoRepository } from "./modules/irrigacao/repositories/PrismaHistoricoIrrigacaoRepository";
import { EstimativaVazaoCalculadora } from "./modules/irrigacao/services/CalcularConsumoService";
import { IniciarIrrigacaoService } from "./modules/irrigacao/services/IniciarIrrigacaoService";
import { FinalizarIrrigacaoService } from "./modules/irrigacao/services/FinalizarIrrigacaoService";
import { ConsultarHistoricoService } from "./modules/irrigacao/services/ConsultarHistoricoService";
import { ConsultarConsumoService } from "./modules/irrigacao/services/ConsultarConsumoService";
import { ReconciliarIrrigacoesService } from "./modules/irrigacao/services/ReconciliarIrrigacoesService";
import { IrrigacaoBombaWorker } from "./modules/irrigacao/workers/IrrigacaoBombaWorker";

// Rotas
import { criarIrrigacaoRoutes } from "./routes/irrigacaoRoutes";
import { bombaRoutes } from "./routes/bombaRoutes";

async function bootstrap() {
  console.log("==================================================");
  console.log("🌱 AGROTECH - SISTEMA DE TELEMETRIA E IRRIGAÇÃO 🌱");
  console.log("==================================================");

  // 0. Inicialização do Broker MQTT Interno (Aedes) quando configurado para broker local
  const usaBrokerInterno =
    process.env.ENABLE_INTERNAL_MQTT === "true" ||
    MQTT_CONFIG.brokerUrl.includes("127.0.0.1") ||
    MQTT_CONFIG.brokerUrl.includes("localhost");

  let aedes: Aedes | null = null;
  let aedesServer: NetServer | null = null;

  if (usaBrokerInterno) {
    aedes = await Aedes.createBroker({ connectTimeout: 0 });
    const aedesPort = Number(process.env.MQTT_PORT) || 1885;
    aedesServer = createServer(aedes.handle);

    aedes.on("clientError", (client, err) => {
      console.warn(`[Broker Interno] Erro no cliente ${client?.id || "desconhecido"}:`, err.message);
    });

    aedes.on("connectionError", (_client, err) => {
      console.warn(`[Broker Interno] Erro de conexão:`, err.message);
    });

    await new Promise<void>((resolve, reject) => {
      aedesServer!.listen(aedesPort, () => {
        console.log(`[Broker Interno] Servidor MQTT rodando com sucesso na porta ${aedesPort}!`);
        resolve();
      });
      aedesServer!.on("error", (err) => {
        console.error(`[Broker Interno] Falha ao iniciar na porta ${aedesPort}:`, err);
        reject(err);
      });
    });
  } else {
    console.log(`[MQTT] Usando broker externo configurado em ${MQTT_CONFIG.brokerUrl}`);
  }

  // 1. Injeção de Dependências - Monitoramento
  const leiturasRepository = new PrismaLeiturasRepository(prisma);
  const whatsappService = new WhatsappService();
  const processarLeituraService = new ProcessarLeituraService(
    leiturasRepository,
    whatsappService
  );
  const leituraSensorWorker = new LeituraSensorWorker(processarLeituraService);

  // 2. Injeção de Dependências - Irrigação e Consumo
  const historicoIrrigacaoRepository = new PrismaHistoricoIrrigacaoRepository(prisma);
  const calculadoraConsumo = new EstimativaVazaoCalculadora(
    IRRIGACAO_CONFIG.bombaVazaoLitrosMinuto
  );
  const iniciarIrrigacaoService = new IniciarIrrigacaoService(
    historicoIrrigacaoRepository
  );
  const finalizarIrrigacaoService = new FinalizarIrrigacaoService(
    historicoIrrigacaoRepository,
    calculadoraConsumo
  );
  const consultarHistoricoService = new ConsultarHistoricoService(
    historicoIrrigacaoRepository
  );
  const consultarConsumoService = new ConsultarConsumoService(
    historicoIrrigacaoRepository,
    IRRIGACAO_CONFIG.timezone
  );
  const reconciliarIrrigacoesService = new ReconciliarIrrigacoesService(
    historicoIrrigacaoRepository
  );
  const irrigacaoBombaWorker = new IrrigacaoBombaWorker(
    iniciarIrrigacaoService,
    finalizarIrrigacaoService
  );

  // 3. Cliente MQTT compartilhado para atuação na Bomba
  const mqttClientBomba = mqtt.connect(MQTT_CONFIG.brokerUrl, {
    ...MQTT_CONFIG.options,
    clientId: `agro_bomba_publisher_${Math.random().toString(16).substring(2, 10)}`,
  });

  mqttClientBomba.on("connect", () => {
    console.log(`[MQTT Bomba] Conectado ao broker MQTT (${MQTT_CONFIG.brokerUrl})`);
  });

  mqttClientBomba.on("error", (err) => {
    console.error("[MQTT Bomba] Erro na conexão com o broker:", err);
  });

  // 4. Auditoria e Reconciliação de resiliência na inicialização do servidor
  try {
    await reconciliarIrrigacoesService.executar(60);
  } catch (reconcileErr) {
    console.error("⚠️ Aviso: Falha ao reconciliar irrigações anteriores:", reconcileErr);
  }

  // 5. Inicialização dos Workers MQTT
  try {
    await leituraSensorWorker.iniciar();
    await irrigacaoBombaWorker.iniciar();
  } catch (error) {
    console.error("❌ Falha crítica ao inicializar Workers MQTT:", error);
  }

  // 6. Servidor HTTP Express
  const app = express();
  app.use(cors(buildCorsOptions()));
  app.use(express.json());

  // Rota de Healthcheck
  app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json({
      status: "online",
      sistema: "AgroTech Telemetria e Irrigação",
      timestamp: new Date().toISOString(),
      configuracoes: {
        fusoHorario: IRRIGACAO_CONFIG.timezone,
        vazaoConfiguradaLPM: IRRIGACAO_CONFIG.bombaVazaoLitrosMinuto,
      },
    });
  });

  // Rotas de Telemetria de Sensores
  app.get("/api/leituras", async (req: Request, res: Response) => {
    try {
      const limite = Number(req.query.limite) || 20;
      const leituras = await leiturasRepository.listarRecentes(limite);
      res.status(200).json({
        total: leituras.length,
        dados: leituras,
      });
    } catch (error) {
      console.error("Erro ao consultar leituras no dashboard:", error);
      res.status(500).json({
        erro: "Falha interna ao recuperar histórico de leituras de telemetria.",
      });
    }
  });

  app.post("/api/leituras/simular", async (req: Request, res: Response) => {
    try {
      const resultado = await processarLeituraService.executar(req.body);
      res.status(201).json({
        mensagem: "Leitura simulada e processada com sucesso!",
        registro: resultado,
      });
    } catch (error) {
      res.status(400).json({
        erro: "Falha ao processar payload da leitura.",
        detalhes: error instanceof Error ? error.message : error,
      });
    }
  });

  // Rotas do Módulo de Histórico de Irrigação e Consumo
  const irrigacaoRouter = criarIrrigacaoRoutes(
    iniciarIrrigacaoService,
    finalizarIrrigacaoService,
    consultarHistoricoService,
    consultarConsumoService,
    mqttClientBomba
  );

  app.use("/api/irrigacoes", irrigacaoRouter);
  app.use("/api/irrigacao", irrigacaoRouter);

  // Rota de Atuação da Bomba integrada ao histórico
  app.use(
    "/api/bomba",
    bombaRoutes(
      iniciarIrrigacaoService,
      finalizarIrrigacaoService,
      mqttClientBomba
    )
  );

  const PORT = Number(process.env.PORT) || 3333;

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 Servidor HTTP rodando na porta: ${PORT}`);
    console.log(`🌐 Escutando em todas as interfaces (0.0.0.0)`);
    console.log(`📊 Endpoint de leituras: http://localhost:${PORT}/api/leituras`);
    console.log(`💧 Endpoint de histórico: http://localhost:${PORT}/api/irrigacoes`);
    console.log(`🚰 Endpoint de consumo: http://localhost:${PORT}/api/irrigacoes/consumo`);
    console.log(`🤖 Endpoint de irrigação automática: http://localhost:${PORT}/api/irrigacao/automatica/evento`);
    console.log(`🔌 Endpoint de controle da bomba: http://localhost:${PORT}/api/bomba`);
    console.log(`💓 Endpoint de health: http://localhost:${PORT}/health`);
  });

  // Tratamento de Encerramento Gracioso (Graceful Shutdown)
  const shutdown = async () => {
    console.log("\n⏳ Encerrando conexões com serviços externos...");
    server.close();
    await leituraSensorWorker.parar();
    await irrigacaoBombaWorker.parar();
    mqttClientBomba.end(true);
    if (aedesServer) {
      aedesServer.close();
    }
    if (aedes) {
      aedes.close();
    }
    await prisma.$disconnect();
    console.log("👋 Aplicação finalizada com segurança.");
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrap().catch((err) => {
  console.error("❌ Falha fatal na inicialização da aplicação:", err);
  process.exit(1);
});
