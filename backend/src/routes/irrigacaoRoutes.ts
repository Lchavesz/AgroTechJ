import { Router, Request, Response } from "express";
import { IniciarIrrigacaoService } from "../modules/irrigacao/services/IniciarIrrigacaoService";
import { FinalizarIrrigacaoService } from "../modules/irrigacao/services/FinalizarIrrigacaoService";
import { ConsultarHistoricoService } from "../modules/irrigacao/services/ConsultarHistoricoService";
import { ConsultarConsumoService } from "../modules/irrigacao/services/ConsultarConsumoService";
import { ModoAcionamento, StatusIrrigacao } from "@prisma/client";
import { MqttClient } from "mqtt";
import { IRRIGACAO_CONFIG } from "../config/irrigacao";
import {
  normalizarFazenda,
  normalizarSetor,
} from "../shared/utils/normalizacao";

export function criarIrrigacaoRoutes(
  iniciarService: IniciarIrrigacaoService,
  finalizarService: FinalizarIrrigacaoService,
  consultarHistoricoService: ConsultarHistoricoService,
  consultarConsumoService: ConsultarConsumoService,
  mqttClient?: MqttClient
): Router {
  const router = Router();

  /**
   * Helper para publicar comando no broker MQTT de forma assíncrona
   */
  const publicarComandoMqtt = async (comando: "LIGAR" | "DESLIGAR"): Promise<void> => {
    if (!mqttClient) return;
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
   * GET /api/irrigacoes/consumo
   * Retorna o total acumulado de água (Litros e m³) e tempo total do dia e mês atual.
   * IMPORTANTE: esta rota deve vir antes de /:id para não conflitar com parâmetro dinâmico.
   */
  router.get("/consumo", async (req: Request, res: Response) => {
    try {
      const { fazenda, setor, dataReferencia } = req.query;

      const resultado = await consultarConsumoService.executar({
        fazenda: typeof fazenda === "string" ? fazenda : undefined,
        setor: typeof setor === "string" ? setor : undefined,
        dataReferencia:
          typeof dataReferencia === "string" ? new Date(dataReferencia) : undefined,
      });

      return res.status(200).json(resultado);
    } catch (error) {
      console.error("[IrrigacaoRoutes] Erro ao consultar consumo de água:", error);
      return res.status(500).json({
        erro: "Falha interna ao calcular consumo de água e métricas de irrigação.",
        detalhes: error instanceof Error ? error.message : error,
      });
    }
  });

  /**
   * GET /api/irrigacoes
   * Listagem paginada do histórico de irrigações, ordenado do mais recente ao mais antigo.
   */
  router.get("/", async (req: Request, res: Response) => {
    try {
      const {
        fazenda,
        setor,
        status,
        dataInicio,
        dataFim,
        pagina,
        limite,
      } = req.query;

      const resultado = await consultarHistoricoService.listar({
        fazenda: typeof fazenda === "string" ? fazenda : undefined,
        setor: typeof setor === "string" ? setor : undefined,
        status: typeof status === "string" ? (status as StatusIrrigacao) : undefined,
        dataInicio: typeof dataInicio === "string" ? dataInicio : undefined,
        dataFim: typeof dataFim === "string" ? dataFim : undefined,
        pagina: pagina ? Number(pagina) : undefined,
        limite: limite ? Number(limite) : undefined,
      });

      return res.status(200).json(resultado);
    } catch (error) {
      console.error("[IrrigacaoRoutes] Erro ao listar histórico de irrigação:", error);
      return res.status(400).json({
        erro: "Falha ao consultar histórico de irrigação.",
        detalhes: error instanceof Error ? error.message : error,
      });
    }
  });

  /**
   * GET /api/irrigacoes/:id
   * Retorna os detalhes de um registro específico de irrigação.
   */
  router.get("/:id", async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const registro = await consultarHistoricoService.obterPorId(id);
      return res.status(200).json(registro);
    } catch (error) {
      const mensagem = error instanceof Error ? error.message : String(error);
      const status = mensagem.includes("não encontrado") ? 404 : 400;
      return res.status(status).json({
        erro: "Falha ao obter detalhes da irrigação.",
        detalhes: mensagem,
      });
    }
  });

  /**
   * POST /api/irrigacao/automatica/evento (ou /api/irrigacoes/automatica/evento)
   * Recebe eventos de acionamento/encerramento automático da bomba vindos do ESP32/Wokwi.
   * Não publica comandos MQTT (a bomba já foi acionada/desligada localmente pelo ESP32).
   * Registra início ou encerramento no histórico com cálculo seguro de duração e consumo.
   */
  router.post(
    ["/automatica/evento", "/evento"],
    async (req: Request, res: Response) => {
      try {
        const {
          fazenda,
          setor,
          evento,
          modoAcionamento,
          observacao,
        } = req.body || {};

        // 1. Validação dos campos obrigatórios
        if (!fazenda || typeof fazenda !== "string" || fazenda.trim() === "") {
          return res.status(400).json({
            erro: "O campo 'fazenda' é obrigatório e deve ser uma string não vazia.",
          });
        }

        if (!setor || typeof setor !== "string" || setor.trim() === "") {
          return res.status(400).json({
            erro: "O campo 'setor' é obrigatório e deve ser uma string não vazia.",
          });
        }

        if (!evento || typeof evento !== "string" || evento.trim() === "") {
          return res.status(400).json({
            erro: "O campo 'evento' é obrigatório. Valores aceitos: 'INICIADA' ou 'FINALIZADA'.",
          });
        }

        const fazendaNormalizada = normalizarFazenda(fazenda);
        const setorNormalizado = normalizarSetor(setor);
        const eventoUpper = evento.trim().toUpperCase();

        // 2. Processamento do evento de início (INICIADA)
        if (
          eventoUpper === "INICIADA" ||
          eventoUpper === "INICIAR" ||
          eventoUpper === "INICIO" ||
          eventoUpper === "START"
        ) {
          const modo =
            modoAcionamento &&
            String(modoAcionamento).trim().toUpperCase() === "MANUAL"
              ? ModoAcionamento.MANUAL
              : ModoAcionamento.AUTOMATICO;

          const obsFinal =
            observacao && typeof observacao === "string" && observacao.trim() !== ""
              ? observacao.trim()
              : "Irrigação iniciada automaticamente pelo ESP32 devido à baixa umidade do solo.";

          // Verifica se já existia irrigação ativa antes para definir status HTTP (201 novo, 200 idempotente)
          const consultaAtiva = await consultarHistoricoService.listar({
            fazenda: fazendaNormalizada,
            setor: setorNormalizado,
            status: StatusIrrigacao.EM_ANDAMENTO,
            limite: 1,
          });
          const jaEstavaAtiva = consultaAtiva.dados.length > 0;

          const registro = await iniciarService.executar({
            fazenda: fazendaNormalizada,
            setor: setorNormalizado,
            modoAcionamento: modo,
            observacao: obsFinal,
          });

          return res.status(jaEstavaAtiva ? 200 : 201).json({
            mensagem: jaEstavaAtiva
              ? "Irrigação automática já se encontra em andamento (evento idempotente)."
              : "Irrigação automática registrada com sucesso!",
            registro,
          });
        }

        // 3. Processamento do evento de encerramento (FINALIZADA)
        if (
          eventoUpper === "FINALIZADA" ||
          eventoUpper === "FINALIZAR" ||
          eventoUpper === "FIM" ||
          eventoUpper === "ENCERRADA" ||
          eventoUpper === "STOP"
        ) {
          const obsFinal =
            observacao && typeof observacao === "string" && observacao.trim() !== ""
              ? observacao.trim()
              : "Irrigação encerrada automaticamente pelo ESP32 após atingir a umidade desejada.";

          try {
            const registroFinalizado = await finalizarService.executar({
              fazenda: fazendaNormalizada,
              setor: setorNormalizado,
              observacao: obsFinal,
            });

            return res.status(200).json({
              mensagem: "Irrigação automática finalizada com sucesso!",
              registro: registroFinalizado,
            });
          } catch (err) {
            const msgErro = err instanceof Error ? err.message : String(err);

            // Idempotência: caso receba retry de evento FINALIZADA quando a irrigação já foi concluída
            if (msgErro.includes("Nenhuma irrigação em andamento")) {
              const ultimas = await consultarHistoricoService.listar({
                fazenda: fazendaNormalizada,
                setor: setorNormalizado,
                limite: 1,
              });

              const ultima = ultimas.dados?.[0];
              if (ultima && ultima.status === StatusIrrigacao.CONCLUIDA) {
                return res.status(200).json({
                  mensagem:
                    "Irrigação automática já se encontrava finalizada (evento idempotente).",
                  registro: ultima,
                });
              }
            }

            return res.status(400).json({
              erro: "Falha ao finalizar irrigação automática.",
              detalhes: msgErro,
            });
          }
        }

        // 4. Evento inválido / não reconhecido
        return res.status(400).json({
          erro: `Evento '${evento}' não reconhecido. Os eventos válidos são 'INICIADA' e 'FINALIZADA'.`,
        });
      } catch (error) {
        console.error(
          "[IrrigacaoRoutes] Erro ao processar evento automático:",
          error
        );
        return res.status(500).json({
          erro: "Falha interna ao processar evento de irrigação automática.",
          detalhes: error instanceof Error ? error.message : error,
        });
      }
    }
  );

  /**
   * POST /api/irrigacoes/iniciar
   * Registra o início da irrigação, garante prevenção de duplicidade e comanda a bomba via MQTT.
   */
  router.post("/iniciar", async (req: Request, res: Response) => {
    try {
      const { fazenda = "limoeiro", setor = "setor1", modoAcionamento, observacao } =
        req.body || {};

      // 1. Registra início real da irrigação no banco de dados com transação
      const registro = await iniciarService.executar({
        fazenda,
        setor,
        modoAcionamento:
          modoAcionamento === "AUTOMATICO"
            ? ModoAcionamento.AUTOMATICO
            : ModoAcionamento.MANUAL,
        observacao,
      });

      // 2. Comanda a bomba via MQTT
      try {
        await publicarComandoMqtt("LIGAR");
      } catch (mqttErr) {
        console.error("[IrrigacaoRoutes] Falha ao despachar comando MQTT LIGAR:", mqttErr);
      }

      return res.status(201).json({
        mensagem: "Irrigação iniciada com sucesso!",
        registro,
      });
    } catch (error) {
      console.error("[IrrigacaoRoutes] Erro ao iniciar irrigação:", error);
      return res.status(400).json({
        erro: "Falha ao iniciar ciclo de irrigação.",
        detalhes: error instanceof Error ? error.message : error,
      });
    }
  });

  /**
   * POST /api/irrigacoes/finalizar
   * Finaliza o ciclo de irrigação em andamento, calcula a duração e o consumo estimado de água.
   */
  router.post("/finalizar", async (req: Request, res: Response) => {
    try {
      const {
        id,
        fazenda = "limoeiro",
        setor = "setor1",
        statusFinal,
        pulsosSensor,
        leituraMedidorLitros,
        observacao,
      } = req.body || {};

      // 1. Finaliza no banco de dados, calculando duração e consumo de forma segura
      const registro = await finalizarService.executar({
        id,
        fazenda,
        setor,
        statusFinal: statusFinal as StatusIrrigacao | undefined,
        pulsosSensor:
          typeof pulsosSensor === "number" ? pulsosSensor : undefined,
        leituraMedidorLitros:
          typeof leituraMedidorLitros === "number" ? leituraMedidorLitros : undefined,
        observacao,
      });

      // 2. Comanda a bomba via MQTT
      try {
        await publicarComandoMqtt("DESLIGAR");
      } catch (mqttErr) {
        console.error("[IrrigacaoRoutes] Falha ao despachar comando MQTT DESLIGAR:", mqttErr);
      }

      return res.status(200).json({
        mensagem: "Ciclo de irrigação finalizado com sucesso!",
        registro,
      });
    } catch (error) {
      console.error("[IrrigacaoRoutes] Erro ao finalizar irrigação:", error);
      return res.status(400).json({
        erro: "Falha ao finalizar ciclo de irrigação.",
        detalhes: error instanceof Error ? error.message : error,
      });
    }
  });

  return router;
}

export default criarIrrigacaoRoutes;
