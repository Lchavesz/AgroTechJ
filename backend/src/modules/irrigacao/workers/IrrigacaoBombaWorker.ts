import mqtt, { MqttClient } from "mqtt";
import { MQTT_CONFIG } from "../../../config/mqtt";
import { IRRIGACAO_CONFIG } from "../../../config/irrigacao";
import { IniciarIrrigacaoService } from "../services/IniciarIrrigacaoService";
import { FinalizarIrrigacaoService } from "../services/FinalizarIrrigacaoService";
import { ModoAcionamento } from "@prisma/client";

export class IrrigacaoBombaWorker {
  private client: MqttClient | null = null;

  constructor(
    private readonly iniciarIrrigacaoService: IniciarIrrigacaoService,
    private readonly finalizarIrrigacaoService: FinalizarIrrigacaoService
  ) {}

  async iniciar(): Promise<void> {
    const topicStatus = IRRIGACAO_CONFIG.topicBombaStatus;

    console.log(
      `[IrrigacaoBombaWorker] 🔌 Conectando ao broker para escuta de status da bomba em ${MQTT_CONFIG.brokerUrl}...`
    );

    this.client = mqtt.connect(MQTT_CONFIG.brokerUrl, {
      ...MQTT_CONFIG.options,
      clientId: `agro_bomba_worker_${Math.random().toString(16).substring(2, 10)}`,
    });

    this.client.on("connect", () => {
      console.log(
        `[IrrigacaoBombaWorker] ✅ Conectado ao broker MQTT. Subscrito em '${topicStatus}'`
      );

      this.client?.subscribe(topicStatus, (err) => {
        if (err) {
          console.error(
            `[IrrigacaoBombaWorker] ❌ Erro ao subscrever no tópico de status '${topicStatus}':`,
            err
          );
        }
      });
    });

    this.client.on("message", async (topic, message) => {
      if (topic === topicStatus) {
        const payloadStr = message.toString().trim().toUpperCase();
        console.log(
          `[IrrigacaoBombaWorker] 📩 Evento de status de bomba recebido: '${payloadStr}' no tópico '${topic}'`
        );

        try {
          // Extrai fazenda e setor a partir do tópico (ex: "limoeiro/agro/irrigacao/setor1/bomba/status")
          const partesTopico = topic.split("/");
          const fazenda = partesTopico[0] || "limoeiro";
          const setor = partesTopico[3] || "setor1";

          if (payloadStr === "LIGADA" || payloadStr === "ON" || payloadStr === "LIGAR") {
            await this.iniciarIrrigacaoService.executar({
              fazenda,
              setor,
              modoAcionamento: ModoAcionamento.AUTOMATICO,
              observacao: "Início confirmado via telemetria de hardware (MQTT status).",
            });
          } else if (payloadStr === "DESLIGADA" || payloadStr === "OFF" || payloadStr === "DESLIGAR") {
            await this.finalizarIrrigacaoService.executar({
              fazenda,
              setor,
              observacao: "Término confirmado via telemetria de hardware (MQTT status).",
            });
          }
        } catch (error) {
          console.error(
            `[IrrigacaoBombaWorker] ❌ Erro ao processar evento de status da bomba:`,
            error instanceof Error ? error.message : error
          );
        }
      }
    });

    this.client.on("error", (err) => {
      console.error("[IrrigacaoBombaWorker] ⚠️ Erro no cliente MQTT da bomba:", err.message);
    });
  }

  async parar(): Promise<void> {
    if (this.client) {
      this.client.end(true, () => {
        console.log("[IrrigacaoBombaWorker] 🛑 Worker de status da bomba finalizado.");
      });
    }
  }
}
