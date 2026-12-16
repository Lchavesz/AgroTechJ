import { Router, Request, Response } from "express";
import { MqttClient } from "mqtt";
import { IniciarIrrigacaoService } from "../modules/irrigacao/services/IniciarIrrigacaoService";
import { FinalizarIrrigacaoService } from "../modules/irrigacao/services/FinalizarIrrigacaoService";
import { ModoAcionamento } from "@prisma/client";
import { IRRIGACAO_CONFIG } from "../config/irrigacao";

interface BombaBody {
  acao?: string;
  fazenda?: string;
  setor?: string;
}

/**
 * Função síncrona geradora de rotas Express para controle de atuação da bomba IoT
 */
export function bombaRoutes(
  iniciarService?: IniciarIrrigacaoService,
  finalizarService?: FinalizarIrrigacaoService,
  mqttClient?: MqttClient
): Router {
  const router = Router();

  /**
   * Helper para publicar comando no broker MQTT de forma assíncrona
   */
  const publicarComandoMqtt = async (comando: "LIGAR" | "DESLIGAR"): Promise<void> => {
    if (!mqttClient) {
      console.warn("[bombaRoutes] ⚠️ Cliente MQTT não disponível para despacho do comando.");
      return;
    }
    return new Promise<void>((resolve, reject) => {
      mqttClient.publish(
        IRRIGACAO_CONFIG.topicBomba,
        comando,
        { qos: 1 },
        (err) => {
          if (err) return reject(err);
          resolve();
        }
      );
    });
  };

  /**
   * POST /api/bomba
   * Atua sobre a bomba enviando "LIGAR" ou "DESLIGAR" via MQTT
   * e integrando atomicamente com o ciclo de histórico de irrigação.
   */
  router.post(["/", "/api/bomba"], async (req: Request, res: Response) => {
    const { acao, fazenda = "limoeiro", setor = "setor1" }: BombaBody = req.body || {};

    // 1. Validação: aceita apenas "LIGAR" ou "DESLIGAR"
    if (acao !== "LIGAR" && acao !== "DESLIGAR") {
      return res.status(400).json({
        erro: "Ação inválida. O campo 'acao' deve ser 'LIGAR' ou 'DESLIGAR'.",
      });
    }

    try {
      let registro = null;

      // 2. Integração com o histórico de irrigação no banco de dados
      if (acao === "LIGAR") {
        if (iniciarService) {
          try {
            registro = await iniciarService.executar({
              fazenda,
              setor,
              modoAcionamento: ModoAcionamento.MANUAL,
              observacao: "Acionamento manual via endpoint /api/bomba",
            });
          } catch (err) {
            console.warn("[bombaRoutes] Aviso ao registrar início de irrigação:", err);
          }
        }
      } else {
        if (finalizarService) {
          try {
            registro = await finalizarService.executar({
              fazenda,
              setor,
              observacao: "Desligamento manual via endpoint /api/bomba",
            });
          } catch (err) {
            console.warn("[bombaRoutes] Aviso ao registrar finalização de irrigação:", err);
          }
        }
      }

      // 3. Publicação do texto do comando com QoS 1 no broker MQTT
      await publicarComandoMqtt(acao);

      // 4. Resposta HTTP 200 de sucesso
      return res.status(200).json({
        mensagem: `Comando '${acao}' enviado com sucesso para a bomba!`,
        acao,
        registro,
      });
    } catch (error) {
      console.error("[bombaRoutes] Erro ao processar comando da bomba:", error);
      return res.status(500).json({
        erro: "Falha ao processar comando ou despachar via MQTT.",
        detalhes: error instanceof Error ? error.message : error,
      });
    }
  });

  return router;
}

export default bombaRoutes;
