import { IHistoricoIrrigacaoRepository } from "../repositories/IHistoricoIrrigacaoRepository";

export class ReconciliarIrrigacoesService {
  constructor(
    private readonly historicoRepository: IHistoricoIrrigacaoRepository
  ) {}

  /**
   * Executa a auditoria e reconciliação de registros na inicialização do servidor.
   * Se o servidor reiniciar e encontrar registros que ficaram como 'EM_ANDAMENTO' por tempo excessivo,
   * marca-os como 'FALHA' para que o sistema volte a um estado consistente, preservando o histórico
   * e sem computar consumos falsos.
   */
  async executar(tempoLimiteMinutos: number = 60): Promise<number> {
    console.log(
      `[ReconciliarIrrigacoesService] 🔍 Verificando irrigações pendentes ou interrompidas por quedas anteriores...`
    );

    const totalReconciliadas =
      await this.historicoRepository.reconciliarInterrompidas(tempoLimiteMinutos);

    if (totalReconciliadas > 0) {
      console.warn(
        `[ReconciliarIrrigacoesService] ⚠️ ${totalReconciliadas} registro(s) de irrigação em aberto foram reconciliados e marcados como 'FALHA' por ausência de confirmação de término.`
      );
    } else {
      console.log(
        `[ReconciliarIrrigacoesService] ✅ Nenhum registro inconsistente encontrado. Histórico íntegro.`
      );
    }

    return totalReconciliadas;
  }
}
