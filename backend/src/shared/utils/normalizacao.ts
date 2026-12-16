/**
 * Utilitários para normalização e padronização de identificadores (Fazenda e Setor)
 * Evita divergências de case e espaçamento entre telemetria de hardware (ESP32)
 * e o banco de dados (ex: "Limoeiro" vs "limoeiro", "Setor 1" vs "setor1").
 */

/**
 * Normaliza o nome da fazenda para letras minúsculas e remove espaços das bordas.
 * Exemplo: " Limoeiro " -> "limoeiro"
 */
export function normalizarFazenda(fazenda?: string): string {
  if (!fazenda || typeof fazenda !== "string") {
    return "";
  }
  return fazenda.trim().toLowerCase();
}

/**
 * Normaliza o identificador do setor para minúsculas e remove espaços internos/bordas.
 * Exemplo: "Setor 1" -> "setor1", "  setor-norte  " -> "setor-norte"
 */
export function normalizarSetor(setor?: string): string {
  if (!setor || typeof setor !== "string") {
    return "";
  }
  return setor.trim().toLowerCase().replace(/\s+/g, "");
}
