export interface CriarLeituraDTO {
  fazenda: string;
  setor: string;
  temperaturaAr: number | null;
  umidadeAr: number | null;
  umidadeSolo: number;
}

export interface LeituraSensorEntity {
  id: string;
  fazenda: string;
  setor: string;
  temperaturaAr: number | null;
  umidadeAr: number | null;
  umidadeSolo: number;
  recebidoEm: Date;
}

export interface ILeiturasRepository {
  salvar(dados: CriarLeituraDTO): Promise<LeituraSensorEntity>;
  listarRecentes(limite?: number): Promise<LeituraSensorEntity[]>;
}
