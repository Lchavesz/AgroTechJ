-- CreateEnum
CREATE TYPE "ModoAcionamento" AS ENUM ('MANUAL', 'AUTOMATICO');

-- CreateEnum
CREATE TYPE "StatusIrrigacao" AS ENUM ('EM_ANDAMENTO', 'CONCLUIDA', 'FALHA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "TipoMedicaoConsumo" AS ENUM ('ESTIMADO', 'MEDIDO');

-- CreateTable
CREATE TABLE "historico_irrigacao" (
    "id" TEXT NOT NULL,
    "fazenda" TEXT NOT NULL,
    "setor" TEXT NOT NULL,
    "iniciado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finalizado_em" TIMESTAMP(3),
    "duracao_segundos" INTEGER,
    "consumo_litros" DOUBLE PRECISION,
    "tipo_consumo" "TipoMedicaoConsumo" NOT NULL DEFAULT 'ESTIMADO',
    "modo_acionamento" "ModoAcionamento" NOT NULL DEFAULT 'MANUAL',
    "status" "StatusIrrigacao" NOT NULL DEFAULT 'EM_ANDAMENTO',
    "vazao_configurada" DOUBLE PRECISION,
    "observacao" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "historico_irrigacao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "historico_irrigacao_iniciado_em_idx" ON "historico_irrigacao"("iniciado_em");

-- CreateIndex
CREATE INDEX "historico_irrigacao_status_idx" ON "historico_irrigacao"("status");

-- CreateIndex
CREATE INDEX "historico_irrigacao_fazenda_setor_idx" ON "historico_irrigacao"("fazenda", "setor");
