import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ProcessarLeituraService } from "../src/modules/monitoramento/services/ProcessarLeituraService";
import {
  CriarLeituraDTO,
  ILeiturasRepository,
  LeituraSensorEntity,
} from "../src/modules/monitoramento/repositories/ILeiturasRepository";
import { WhatsappService } from "../src/shared/services/WhatsappService";

describe("Telemetria sem DHT22", () => {
  it("salva solo real sem criar valores para temperatura ou umidade do ar", async () => {
    let leituraSalva: LeituraSensorEntity | null = null;
    const repository: ILeiturasRepository = {
      async salvar(dados: CriarLeituraDTO) {
        leituraSalva = {
          ...dados,
          id: "leitura-teste",
          recebidoEm: new Date(),
        };
        return leituraSalva;
      },
      async listarRecentes() {
        return [];
      },
    };
    const service = new ProcessarLeituraService(repository, new WhatsappService());

    await service.executar({
      fazenda: "Limoeiro",
      setor: "Setor 1",
      umidade_solo: 55,
    });

    assert.ok(leituraSalva);
    assert.equal(leituraSalva.temperaturaAr, null);
    assert.equal(leituraSalva.umidadeAr, null);
    assert.equal(leituraSalva.umidadeSolo, 55);
  });
});
