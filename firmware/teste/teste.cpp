// Testes do firmware no computador, sem Arduino.
// O Arduino.h desta pasta simula millis(), analogRead(), digitalWrite() e a Serial.
// Compile e rode:  g++ -std=c++17 -Wall -o teste teste.cpp && ./teste
#include "Arduino.h"
unsigned long g_millis = 0;
int g_adc[20];
int g_pins[20];
SerialMock Serial;
#include "../circuito_ludico/circuito_ludico.ino"

#include <cmath>
#include <iostream>
#include <string>
#include <vector>

static int falhas = 0, total = 0;
static void verificar(bool ok, const std::string &descricao) {
  total++;
  if (!ok) falhas++;
  std::cout << (ok ? "  ok    " : "  FALHA ") << descricao << "\n";
}

static std::string saida() { std::string o = Serial.out; Serial.out.clear(); return o; }
static void rodar(unsigned long ms) { for (unsigned long i = 0; i < ms; i++) { loop(); g_millis++; } }
static void comando(const std::string &c) { Serial.in += c + "\n"; rodar(1); }
static int adcDivisor(double rCima, double rBaixo) { return (int)std::lround(1023.0 * rBaixo / (rCima + rBaixo)); }
static long campo(const std::string &json, const std::string &nome) {
  size_t p = json.rfind("\"" + nome + "\":");
  return p == std::string::npos ? -1 : std::stol(json.substr(p + nome.size() + 3));
}
static int contar(const std::string &texto, const std::string &trecho) {
  int n = 0; for (size_t p = 0; (p = texto.find(trecho, p)) != std::string::npos; p++) n++; return n;
}
const int LEITURA_BOTAO[4] = {0, 184, 327, 512};

/** Roda até o kit pedir a resposta e devolve a sequência de LEDs mostrada. */
static std::vector<int> lerSequencia() {
  std::vector<int> seq;
  for (int t = 0; t < 30000; t++) {
    loop(); g_millis++;
    std::string o = saida();
    for (size_t p = 0; (p = o.find("\"led\",\"id\":", p)) != std::string::npos; p++)
      if (o.compare(o.find("\"aceso\":", p) + 8, 4, "true") == 0) seq.push_back(o[p + 11] - '0');
    if (o.find("sua_vez") != std::string::npos) break;
  }
  return seq;
}
static std::string apertar(int botao, unsigned long ms = 120) {
  g_adc[A0] = LEITURA_BOTAO[botao]; rodar(ms);
  g_adc[A0] = 1023; rodar(120);
  return saida();
}

int main() {
  std::cout << std::unitbuf;
  for (int i = 0; i < 20; i++) g_adc[i] = 1023;
  setup();

  std::cout << "Inicialização e protocolo\n";
  verificar(saida().find("\"pronto\"") != std::string::npos, "anuncia 'pronto' ao ligar");
  comando("{\"cmd\":\"ping\"}");
  verificar(saida().find("\"pronto\"") != std::string::npos, "responde ao ping");
  comando("{\"cmd\":\"formatar\"}");
  verificar(saida().find("comando desconhecido") != std::string::npos, "comando desconhecido gera erro");
  comando(std::string(200, 'x'));
  std::string longa = saida();
  verificar(longa.find("linha longa demais") != std::string::npos && longa.find("comando desconhecido") == std::string::npos,
            "linha longa demais é descartada inteira (o resto não vira comando)");
  comando("{\"cmd\":\"ping\"}");
  verificar(saida().find("\"pronto\"") != std::string::npos, "depois disso o kit segue respondendo");

  std::cout << "Ohmímetro (Rref = 10 kΩ)\n";
  const double resistores[] = {1000, 2200, 4700, 10000, 39000, 82000};
  for (double r : resistores) {
    g_adc[A1] = adcDivisor(10000, r);
    comando("{\"cmd\":\"medir\"}");
    std::string o = saida();
    long rx = campo(o, "rx"), e12 = campo(o, "e12");
    double erro = std::fabs(rx - r) / r * 100;
    verificar(e12 == (long)r && erro < 1.0,
              std::to_string((long)r) + " Ω -> medido " + std::to_string(rx) + " Ω, E12 " + std::to_string(e12));
  }
  g_adc[A1] = 1023; comando("{\"cmd\":\"medir\"}");
  verificar(saida().find("\"aberto\":true") != std::string::npos, "soquete vazio é detectado como aberto");
  g_adc[A1] = 0; comando("{\"cmd\":\"medir\"}");
  verificar(saida().find("\"curto\":true") != std::string::npos, "curto-circuito é detectado");

  std::cout << "Calibração\n";
  g_adc[A1] = adcDivisor(10050, 10000);  // Rref real com +0,5% de erro
  comando("{\"cmd\":\"calibrar\",\"r\":10000}");
  long rref = campo(saida(), "rref");
  verificar(std::labs(rref - 10050) <= 20, "estima o Rref real (10050 Ω): " + std::to_string(rref) + " Ω");
  g_adc[A1] = 1023; comando("{\"cmd\":\"calibrar\",\"r\":10000}");
  verificar(saida().find("\"erro\"") != std::string::npos, "calibrar sem resistor gera erro");
  rRef = 10000.0;

  std::cout << "Genius\n";
  comando("{\"cmd\":\"genius\"}");
  bool sequenciasCertas = true, acertos = true;
  for (int rodada = 1; rodada <= 4; rodada++) {
    std::vector<int> seq = lerSequencia();
    sequenciasCertas &= ((int)seq.size() == rodada);
    std::string o;
    for (int cor : seq) o += apertar(cor);
    acertos &= o.find("\"acerto\",\"n\":" + std::to_string(rodada)) != std::string::npos;
  }
  verificar(sequenciasCertas, "a sequência cresce uma cor por rodada");
  verificar(acertos, "4 rodadas respondidas certo geram 4 eventos de acerto");

  std::vector<int> seq = lerSequencia();  // rodada 5
  if (seq.empty()) { verificar(false, "rodada 5 mostrou a sequência"); return 1; }
  std::string o = apertar((seq[0] + 1) % 4, 600);   // botão segurado por 600 ms, cor errada
  verificar(contar(o, "\"botao\"") == 1, "botão segurado gera um único evento (debounce)");
  verificar(campo(o, "pontos") == 4 && o.find("\"motivo\":\"erro\"") != std::string::npos, "errar na 5ª rodada termina com 4 pontos");

  comando("{\"cmd\":\"genius\"}");
  lerSequencia();
  g_adc[A0] = LEITURA_BOTAO[2]; rodar(20); g_adc[A0] = 1023; rodar(200);  // pulso de 20 ms: ruído
  verificar(saida().find("\"botao\"") == std::string::npos, "pulso de 20 ms (ruído) não conta como aperto");
  comando("{\"cmd\":\"parar\"}");
  verificar(saida().find("\"motivo\":\"parado\"") != std::string::npos, "comando parar encerra o jogo");

  std::cout << "\n" << (total - falhas) << " de " << total << " verificações passaram\n";
  return falhas ? 1 : 0;
}
