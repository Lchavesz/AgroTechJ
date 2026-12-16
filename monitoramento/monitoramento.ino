
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <DHT.h>
#include <math.h>

// =====================================================
// AGROTECH - MONITORAMENTO E IRRIGACAO AUTOMATICA
// VERSAO EXCLUSIVA PARA SIMULACAO WOKWI
// =====================================================

// WIFI
const char* WIFI_SSID = "Wokwi-GUEST";
const char* WIFI_PASSWORD = "";

// BACKEND
const char* BACKEND_URL = "https://agrotechj.onrender.com";

const char* ROTA_LEITURAS = "/api/leituras/simular";
const char* ROTA_EVENTOS = "/api/irrigacao/automatica/evento";

// IDENTIFICACAO
const char* FAZENDA = "Limoeiro";
const char* SETOR = "Setor 1";

// PINOS
const int SOIL_SENSOR_PIN = 34;
const int BOMBA_PIN = 25;
const int DHTPIN = 23;

// DHT22
#define DHTTYPE DHT22
DHT dht(DHTPIN, DHTTYPE);

// CALIBRACAO DO POTENCIOMETRO WOKWI
// Valores iniciais: ADC alto = seco; ADC baixo = molhado.
const int ADC_SECO = 4095;
const int ADC_MOLHADO = 0;

// CONTROLE AUTOMATICO
const float LIMITE_LIGAR = 30.0;
const float LIMITE_DESLIGAR = 40.0;

// INTERVALOS
const int NUM_AMOSTRAS = 15;
const unsigned long INTERVALO_ENVIO = 15000;
const unsigned long INTERVALO_DHT = 2500;

// FILTRO
float umidadeFiltrada = -1.0;
const float FATOR_FILTRO = 0.25;

// ESTADO DOS SENSORES
float temperaturaAr = NAN;
float umidadeAr = NAN;

// ESTADO DA IRRIGACAO
bool bombaLigada = false;

// TEMPORIZADORES
unsigned long ultimoEnvio = 0;
unsigned long ultimaLeituraDHT = 0;

// =====================================================
// CONEXAO WIFI
// =====================================================

void conectarWiFi() {
  if (WiFi.status() == WL_CONNECTED) {
    return;
  }

  Serial.println("\n[Wi-Fi] Conectando ao Wokwi...");

  WiFi.mode(WIFI_STA);
  WiFi.begin("Wokwi-GUEST", "", 6);

  int tentativas = 0;

  while (WiFi.status() != WL_CONNECTED && tentativas < 30) {
    delay(500);
    Serial.print(".");
    tentativas++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n[Wi-Fi] Conectado!");
    Serial.print("[Wi-Fi] IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("\n[Wi-Fi] Falha na conexao!");
    Serial.print("[Wi-Fi] Status: ");
    Serial.println(WiFi.status());
  }
}

// =====================================================
// ENVIO HTTP GENERICO
// =====================================================

bool enviarPOST(const char* rota, const String& payload) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("Sem WiFi. Requisicao nao enviada.");
    return false;
  }

  String url = String(BACKEND_URL) + rota;
  const bool usaHttps = url.startsWith("https://");

  WiFiClient clienteHttp;
  WiFiClientSecure clienteHttps;
  if (usaHttps) {
    clienteHttps.setInsecure();
  }

  HTTPClient http;
  const bool iniciado = usaHttps
    ? http.begin(clienteHttps, url)
    : http.begin(clienteHttp, url);

  if (!iniciado) {
    Serial.println("Falha ao iniciar HTTP.");
    return false;
  }

  http.setTimeout(15000);
  http.addHeader("Content-Type", "application/json");

  Serial.println("\nEnviando para:");
  Serial.println(url);
  Serial.println(payload);

  int codigoHTTP = http.POST(payload);

  bool sucesso = codigoHTTP >= 200 && codigoHTTP < 300;

  if (codigoHTTP > 0) {
    Serial.print("Resposta HTTP: ");
    Serial.println(codigoHTTP);
    Serial.println(http.getString());
  } else {
    Serial.print("Erro HTTP: ");
    Serial.println(http.errorToString(codigoHTTP));
  }

  http.end();
  return sucesso;
}

// =====================================================
// LEITURA DO SENSOR DE SOLO
// =====================================================

int lerADC() {
  long soma = 0;

  for (int i = 0; i < NUM_AMOSTRAS; i++) {
    soma += analogRead(SOIL_SENSOR_PIN);
    delay(10);
  }

  return soma / NUM_AMOSTRAS;
}

float calcularUmidade(int valorADC) {
  if (ADC_SECO == ADC_MOLHADO) return -1;

  float umidade =
    100.0 * (ADC_SECO - valorADC) /
    (ADC_SECO - ADC_MOLHADO);

  return constrain(umidade, 0.0, 100.0);
}

// =====================================================
// LEITURA DO DHT22
// =====================================================

void lerDHT22() {
  float novaUmidade = dht.readHumidity();
  float novaTemperatura = dht.readTemperature();

  if (isnan(novaUmidade) || isnan(novaTemperatura)) {
    Serial.println("Falha na leitura do DHT22.");
    temperaturaAr = NAN;
    umidadeAr = NAN;
    return;
  }

  temperaturaAr = novaTemperatura;
  umidadeAr = novaUmidade;

  Serial.print("Temperatura do ar: ");
  Serial.print(temperaturaAr, 1);
  Serial.println(" C");

  Serial.print("Umidade do ar: ");
  Serial.print(umidadeAr, 1);
  Serial.println("%");
}

// =====================================================
// REGISTRO DE EVENTOS DE IRRIGACAO
// =====================================================

void registrarEvento(const char* evento) {
  String payload = "{";

  payload += "\"fazenda\":\"";
  payload += FAZENDA;
  payload += "\",";

  payload += "\"setor\":\"";
  payload += SETOR;
  payload += "\",";

  payload += "\"evento\":\"";
  payload += evento;
  payload += "\",";

  if (strcmp(evento, "INICIADA") == 0) {
    payload += "\"modoAcionamento\":\"AUTOMATICO\",";
    payload += "\"observacao\":\"Irrigacao iniciada automaticamente pelo ESP32 no Wokwi.\"";
  } else {
    payload += "\"observacao\":\"Irrigacao finalizada automaticamente pelo ESP32 no Wokwi.\"";
  }

  payload += "}";

  Serial.print("Registrando evento: ");
  Serial.println(evento);

  if (!enviarPOST(ROTA_EVENTOS, payload)) {
    Serial.println("ATENCAO: evento nao confirmado pelo backend.");
  }
}

// =====================================================
// CONTROLE AUTOMATICO DA BOMBA
// =====================================================

void controlarBomba(float umidadeSolo) {
  bool estadoAnterior = bombaLigada;

  if (!bombaLigada && umidadeSolo <= LIMITE_LIGAR) {
    bombaLigada = true;
  }
  else if (bombaLigada && umidadeSolo >= LIMITE_DESLIGAR) {
    bombaLigada = false;
  }

  digitalWrite(BOMBA_PIN, bombaLigada ? HIGH : LOW);

  if (estadoAnterior != bombaLigada) {
    if (bombaLigada) {
      Serial.println("\n*** BOMBA LIGADA AUTOMATICAMENTE ***");
      registrarEvento("INICIADA");
    } else {
      Serial.println("\n*** BOMBA DESLIGADA AUTOMATICAMENTE ***");
      registrarEvento("FINALIZADA");
    }
  }
}

// =====================================================
// ENVIO DA TELEMETRIA
// =====================================================

void enviarDados(float umidadeSolo) {
  String payload = "{";

  payload += "\"fazenda\":\"";
  payload += FAZENDA;
  payload += "\",";

  payload += "\"setor\":\"";
  payload += SETOR;
  payload += "\",";

  payload += "\"umidade_solo\":";
  payload += String((int)round(umidadeSolo));

  if (!isnan(temperaturaAr) && !isnan(umidadeAr)) {
    payload += ",\"temperatura_ar\":";
    payload += String(temperaturaAr, 1);

    payload += ",\"umidade_ar\":";
    payload += String(umidadeAr, 1);
  }

  payload += ",\"bomba_ligada\":";
  payload += bombaLigada ? "true" : "false";

  payload += "}";

  Serial.println("\nEnviando telemetria...");

  if (enviarPOST(ROTA_LEITURAS, payload)) {
    Serial.println("Telemetria enviada com sucesso!");
  }
}

// =====================================================
// SETUP
// =====================================================

void setup() {
  Serial.begin(115200);
  delay(1000);

  Serial.println("\n======================================");
  Serial.println(" AGROTECH - IRRIGACAO AUTOMATICA");
  Serial.println(" ESP32 + SENSOR SOLO + DHT22");
  Serial.println("======================================");

  pinMode(SOIL_SENSOR_PIN, INPUT);

  pinMode(BOMBA_PIN, OUTPUT);
  digitalWrite(BOMBA_PIN, LOW);

  bombaLigada = false;

  analogReadResolution(12);
  analogSetPinAttenuation(SOIL_SENSOR_PIN, ADC_11db);

  dht.begin();

  conectarWiFi();

  Serial.println("\nSistema inicializado.");
  Serial.println("Controle automatico habilitado.");
  Serial.println("Bomba inicia desligada.");
}

// =====================================================
// LOOP
// =====================================================

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    conectarWiFi();
  }

  int valorADC = lerADC();
  float umidadeAtual = calcularUmidade(valorADC);

  if (umidadeAtual >= 0) {
    if (umidadeFiltrada < 0) {
      umidadeFiltrada = umidadeAtual;
    } else {
      umidadeFiltrada =
        FATOR_FILTRO * umidadeAtual +
        (1.0 - FATOR_FILTRO) * umidadeFiltrada;
    }
  }

  // Leitura do DHT22 a cada 2,5 segundos
  if (millis() - ultimaLeituraDHT >= INTERVALO_DHT ||
      ultimaLeituraDHT == 0) {
    ultimaLeituraDHT = millis();
    lerDHT22();
  }

  if (umidadeFiltrada >= 0) {
    controlarBomba(umidadeFiltrada);
  }

  Serial.println("\n--------- AGROTECH ---------");

  Serial.print("ADC solo: ");
  Serial.println(valorADC);

  Serial.print("Umidade do solo: ");
  Serial.print(umidadeFiltrada, 1);
  Serial.println("%");

  if (!isnan(temperaturaAr)) {
    Serial.print("Temperatura: ");
    Serial.print(temperaturaAr, 1);
    Serial.println(" C");
  }

  if (!isnan(umidadeAr)) {
    Serial.print("Umidade do ar: ");
    Serial.print(umidadeAr, 1);
    Serial.println("%");
  }

  Serial.print("Estado da bomba: ");
  Serial.println(bombaLigada ? "LIGADA" : "DESLIGADA");

  Serial.println("----------------------------");

  if (millis() - ultimoEnvio >= INTERVALO_ENVIO) {
    ultimoEnvio = millis();

    if (umidadeFiltrada >= 0) {
      enviarDados(umidadeFiltrada);
    }
  }

  delay(1000);
}
