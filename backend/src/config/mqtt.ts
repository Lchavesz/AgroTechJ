import { IClientOptions } from "mqtt";

export const MQTT_CONFIG = {
  // Mantém o localhost já que o broker roda junto com o backend
  brokerUrl: process.env.MQTT_BROKER_URL || "mqtt://127.0.0.1:1885",
  topic: process.env.MQTT_TOPIC || "limoeiro/agro/irrigacao/setor1",
  options: {
    // 💡 Mudamos aqui: adicionamos um timestamp e um número aleatório maior
    // Isso garante que o SensorWorker e o BombaWorker ganhem IDs totalmente diferentes!
    clientId: `agro_node_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
    clean: true,
    connectTimeout: 5000,
    reconnectPeriod: 3000,
    protocolVersion: 4,
  } as IClientOptions,
};
