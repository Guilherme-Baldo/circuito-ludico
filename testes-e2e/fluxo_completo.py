"""
Teste ponta a ponta do Circuito Lúdico: abre o navegador, faz login, cria uma oficina,
joga os três desafios com o kit simulado, confere ranking, relatório e CSV, e falha se
aparecer qualquer erro no console (inclusive bloqueios da política de segurança, CSP).

Pré-requisitos:  pip install playwright  &&  python -m playwright install chromium
Uso:             (com a API rodando)  python testes-e2e/fluxo_completo.py http://localhost:3000
Variável CHROME: caminho de um Chrome já instalado, se não quiser baixar o Chromium.
"""
import re, sys, os, time
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "telas")
os.makedirs(OUT, exist_ok=True)
CORES = ['#1d1d1f', '#7a4a24', '#d32f2f', '#f57c00', '#fbc02d', '#388e3c', '#1976d2', '#7b1fa2', '#8a8a8a', '#f5f5f5']
NOMES = ['preto', 'marrom', 'vermelho', 'laranja', 'amarelo', 'verde', 'azul', 'violeta', 'cinza', 'branco']
erros = []

def shot(page, nome):
    page.screenshot(path=f"{OUT}/{nome}.png", full_page=nome.endswith("resultado"))
    print("tela:", nome)

def ohms_de_texto(t):
    t = t.strip().replace(',', '.')
    m = re.match(r"([\d.]+)\s*(k|M)?Ω", t)
    v = float(m.group(1)); u = m.group(2)
    return round(v * (1000 if u == 'k' else 1_000_000 if u == 'M' else 1))

with sync_playwright() as p:
    chrome = os.environ.get("CHROME")
    b = p.chromium.launch(executable_path=chrome, args=["--no-sandbox"]) if chrome else p.chromium.launch()
    page = b.new_page(viewport={"width": 1280, "height": 800}, device_scale_factor=2)
    page.on("console", lambda m: m.type == "error" and erros.append(m.text))
    page.on("pageerror", lambda e: erros.append(str(e)))

    page.goto(BASE)
    page.wait_for_selector("text=Circuito Lúdico")
    shot(page, "01-login")
    page.fill("input[type=email]", "monitor@ellp.utfpr")
    page.fill("input[type=password]", "errada")
    page.click("button:has-text('Entrar')")
    page.wait_for_selector("text=E-mail ou senha incorretos")
    page.fill("input[type=password]", "ellp2026")
    page.click("button:has-text('Entrar')")
    page.wait_for_selector("h1:has-text('Oficinas')")

    # cria oficina
    page.fill("input[type=date]", "2026-11-28")
    page.fill("input[placeholder*='Turma']", "Turma de sábado – manhã")
    page.click("button:has-text('Criar oficina')")
    page.wait_for_selector("h2:has-text('Participantes')")
    for apelido, faixa in [("Raio Azul", "10-12"), ("Faísca", "13-14"), ("Pixel", "10-12"), ("Volt", "15-16"), ("Luna", "13-14")]:
        page.fill("input[placeholder*='Raio']", apelido)
        page.select_option("select", faixa)
        page.click("button:has-text('Adicionar')")
        page.wait_for_selector(f".lista-participantes >> text={apelido}")
    shot(page, "03-oficina")

    # volta ao painel para screenshot com dados
    page.click("button.voltar")
    page.wait_for_selector(".cartao.oficina")
    shot(page, "02-painel")
    page.click(".cartao.oficina")
    page.wait_for_selector("h2:has-text('Participantes')")

    # jogar sem kit
    page.click("button:has-text('Começar desafios')")
    page.wait_for_selector("text=Nenhum kit conectado")
    page.click("button.link:has-text('Conectar o kit')")
    page.wait_for_selector("h1:has-text('Conectar o kit')")
    page.click("button:has-text('Usar kit simulado')")
    page.wait_for_selector(".status-kit.on")
    page.click("button:has-text('Calibrar')")
    page.wait_for_selector("text=Calibrado")
    shot(page, "04-conectar-kit")
    page.click("button.voltar")
    page.wait_for_selector("h1:has-text('Quem vai jogar?')")

    def escolher(apelido, desafio):
        page.click(f".chip:has-text('{apelido}')")
        page.click(f".desafio-cartao:has-text('{desafio}')")

    page.click(".chip:has-text('Raio Azul')")
    shot(page, "05-escolha-desafio")

    # ---------------- Genius: joga 6 rodadas certas e erra na 7ª
    page.click(".desafio-cartao:has-text('Genius')")
    page.wait_for_selector("button:has-text('Começar')")
    page.click("button:has-text('Começar')")
    cores_led = ['g-vermelho', 'g-amarelo', 'g-verde', 'g-azul']
    capturou = False
    for rodada in range(1, 8):
        seq = []
        anterior = None
        # observa a sequência até aparecer "Sua vez"
        t0 = time.time()
        while time.time() - t0 < 30:
            if page.locator(".fase-sua_vez").count():
                break
            acesos = page.eval_on_selector_all(".led.aceso", "els => els.map(e => [...e.classList].find(c => c.startsWith('g-')))")
            if acesos and acesos[0] != anterior:
                seq.append(cores_led.index(acesos[0]))
                if rodada == 3 and not capturou:
                    shot(page, "06-genius"); capturou = True
            anterior = acesos[0] if acesos else None
            page.wait_for_timeout(25)
        assert len(seq) == rodada, f"rodada {rodada}: li {seq}"
        if rodada == 7:
            errado = (seq[0] + 1) % 4
            page.click(f".led.{cores_led[errado]}")
            break
        for c in seq:
            page.click(f".led.{cores_led[c]}")
            page.wait_for_timeout(250)
        page.wait_for_selector(".fase-mostrando", timeout=5000)
    page.wait_for_selector(".resultado")
    page.wait_for_selector("text=salvo no ranking")
    txt = page.inner_text(".resultado")
    assert "6 pontos" in txt, txt
    shot(page, "07-genius-resultado")

    # ---------------- Qual é o resistor? (acerta)
    page.click("button:has-text('Trocar desafio')")
    escolher("Raio Azul", "Qual é o resistor")
    page.wait_for_selector(".bancada svg")
    fills = page.eval_on_selector_all(".bancada svg rect", "els => els.map(e => e.getAttribute('fill'))")
    bandas = [CORES.index(f) for f in fills[1:4]]
    for i, rot in enumerate(["1ª faixa", "2ª faixa", "Multiplicador"]):
        page.click(f"button[aria-label='{rot}: {NOMES[bandas[i]]}']")
    shot(page, "08-qual-resistor")
    page.click("button:has-text('Conferir com o kit')")
    page.wait_for_selector("text=salvo no ranking")
    assert "Mandou bem" in page.inner_text(".resultado")
    shot(page, "09-qual-resistor-resultado")

    # outros jogadores com resultados variados
    def jogar_resistor(apelido, acertar):
        page.click("button:has-text('Trocar desafio')")
        escolher(apelido, "Qual é o resistor")
        page.wait_for_selector(".bancada svg")
        fills = page.eval_on_selector_all(".bancada svg rect", "els => els.map(e => e.getAttribute('fill'))")
        bandas = [CORES.index(f) for f in fills[1:4]]
        if not acertar:
            bandas[0] = (bandas[0] % 8) + 1
        for i, rot in enumerate(["1ª faixa", "2ª faixa", "Multiplicador"]):
            page.click(f"button[aria-label='{rot}: {NOMES[bandas[i]]}']")
        page.click("button:has-text('Conferir com o kit')")
        page.wait_for_selector("text=salvo no ranking")

    jogar_resistor("Faísca", True)
    jogar_resistor("Pixel", False)
    jogar_resistor("Volt", True)
    jogar_resistor("Luna", True)

    # ---------------- Monte o circuito nível 2 (usa a dica)
    def jogar_montagem(apelido, nivel, shot_nome=None):
        page.click("button:has-text('Trocar desafio')")
        escolher(apelido, "Monte o circuito")
        page.wait_for_selector(".alvo")
        page.click(f".abas button:has-text('Nível {nivel}')")
        page.click("button:has-text('Ver dica')")
        dica = page.inner_text(".alvo .dica").replace("Uma solução: ", "")
        valores = [ohms_de_texto(x) for x in re.findall(r"[\d,]+ (?:k|M)?Ω", dica)]
        for i, v in enumerate(valores):
            page.select_option(f".vagas label:nth-child({i+1}) select", str(v))
        page.click("button:has-text('Esconder dica')")
        if shot_nome: shot(page, shot_nome)
        page.click("button:has-text('Encaixar no soquete')")
        page.click("button:has-text('Conferir com o kit')")
        page.wait_for_selector("text=salvo no ranking")
        return page.inner_text(".resultado")

    r = jogar_montagem("Raio Azul", 2, "10-montagem")
    assert "Mandou bem" in r, r
    shot(page, "11-montagem-resultado")
    jogar_montagem("Faísca", 3)
    jogar_montagem("Volt", 1)

    # Genius rápido para outros (erra logo)
    page.click("button:has-text('Trocar desafio')")
    escolher("Luna", "Genius")
    page.click("button:has-text('Começar')")
    page.wait_for_selector(".fase-sua_vez", timeout=10000)
    page.click(".led.g-vermelho"); page.wait_for_timeout(100)
    if not page.locator(".resultado").count():
        page.wait_for_selector(".fase-sua_vez, .resultado", timeout=10000)
        if not page.locator(".resultado").count():
            for c in cores_led:
                if page.locator(".resultado").count(): break
                page.click(f".led.{c}"); page.wait_for_timeout(100)
    page.wait_for_selector("text=salvo no ranking", timeout=15000)

    # ---------------- ranking e relatório
    oficina_id = re.search(r"oficina/(\d+)", page.url).group(1)
    page.goto(f"{BASE}/#/oficina/{oficina_id}/ranking")
    page.wait_for_selector("table.ranking tbody tr")
    shot(page, "12-ranking")
    nomes = page.eval_on_selector_all("table.ranking tbody tr td:nth-child(2)", "els => els.map(e => e.innerText)")
    print("ranking:", nomes)
    page.goto(f"{BASE}/#/oficina/{oficina_id}/relatorio")
    page.wait_for_selector(".indicadores")
    shot(page, "13-relatorio")
    with page.expect_download() as d:
        page.click("button:has-text('Baixar CSV')")
    d.value.save_as(f"{OUT}/relatorio.csv")
    b.close()

# Erros esperados: o 401 do teste de senha errada aparece no console do navegador
inesperados = [e for e in erros if "401" not in e]
print("erros no console:", inesperados or "nenhum")
assert not inesperados, "Há erros no console (veja acima)"
print("FLUXO COMPLETO OK")
