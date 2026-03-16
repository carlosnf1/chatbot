/**
 * ======================================================================================
 * CHATBOT WHATSAPP - LOJA PLENUS (COM SUPORTE A ATENDIMENTO HUMANO)
 * ======================================================================================
 * MENU: 1-Fardamento | 2-Horário | 3-Pagamento | 4-Lista de Materiais
 *   └─ Materiais: 1-Infantil | 2-Fund.I | 3-Fund.II | 4-Médio
 *       └─ Infantil:  1-Maternal I | 2-Maternal II | 3-Pré I | 4-Pré II
 *       └─ Fund. I:   1-1ºano | 2-2ºano | 3-3ºano | 4-4ºano | 5-5ºano
 *       └─ Fund. II:  1-6ºano | 2-7ºano | 3-8ºano | 4-9ºano
 *       └─ Médio:     1-1ªsérie | 2-2ªsérie | 3-3ªsérie
 * ======================================================================================
 */

const qrcode  = require("qrcode-terminal");
const { Client, LocalAuth } = require("whatsapp-web.js");
const path    = require("path");

const MSG = require(path.join(__dirname, "mensagens_loja.json"));

const SETOR          = "LOJA";
const chatsPausados  = new Map();
const estadoUsuario  = new Map();
const TEMPO_PAUSA_MS = 60 * 60 * 1000;
let   botAtivo       = true; // #desativar / #ativar

// Opções do menu principal (apenas acionadas quando NÃO há submenu ativo)
const mensagensCustomizadas = [
    { gatilho: /^(1|fardamento|uniforme|roupa|camisa)$/i,              chave: "fardamento" },
    { gatilho: /^(2|hor[aá]rio|funcionamento)$/i,                      chave: "horario"    },
    { gatilho: /^(3|pagamento|formas de pagamento|pix|cart[aã]o)$/i,   chave: "pagamento"  },
];

// Estados que indicam que o usuário está dentro de um submenu de séries
const ESTADOS_SUBMENU = new Set([
    "submenu_materiais",
    "submenu_infantil",
    "submenu_fund1",
    "submenu_fund2",
    "submenu_medio",
]);

// Mapa: estado do submenu de séries -> { número digitado -> chave em MSG.opcoes }
const SERIES = {
    submenu_infantil: {
        "1": "infantil_maternal1",
        "2": "infantil_maternal2",
        "3": "infantil_pre1",
        "4": "infantil_pre2",
    },
    submenu_fund1: {
        "1": "fund1_ano1",
        "2": "fund1_ano2",
        "3": "fund1_ano3",
        "4": "fund1_ano4",
        "5": "fund1_ano5",
    },
    submenu_fund2: {
        "1": "fund2_ano6",
        "2": "fund2_ano7",
        "3": "fund2_ano8",
        "4": "fund2_ano9",
    },
    submenu_medio: {
        "1": "medio_serie1",
        "2": "medio_serie2",
        "3": "medio_serie3",
    },
};

// Mensagem exibida ao entrar em cada submenu de séries
const SUBMENU_SERIES_MSG = {
    submenu_infantil: MSG.submenu_series_infantil,
    submenu_fund1:    MSG.submenu_series_fund1,
    submenu_fund2:    MSG.submenu_series_fund2,
    submenu_medio:    MSG.submenu_series_medio,
};

const respostasDoBot = [
    ...mensagensCustomizadas.map(m => MSG.opcoes[m.chave]),
    MSG.saudacao_menu,
    MSG.fora_semana,
    MSG.fora_horario,
    MSG.bot_pausado,
    MSG.bot_reativado,
    MSG.fallback,
    MSG.submenu_materiais,
    MSG.submenu_series_infantil,
    MSG.submenu_series_fund1,
    MSG.submenu_series_fund2,
    MSG.submenu_series_medio,
    ...Object.values(MSG.opcoes),
];

const client = new Client({
    authStrategy: new LocalAuth({ clientId: "sessao_loja" }),
    puppeteer: {
        headless: true,
        args: [
            "--no-sandbox",
            "--disable-setuid-sandbox",
            "--disable-dev-shm-usage",
            "--disable-accelerated-2d-canvas",
            "--no-first-run",
            "--no-zygote",
            "--disable-gpu",
        ],
    },
});

client.on("qr", (qr) => {
    console.log(`📲 [${SETOR}] Escaneie o QR Code:`);
    qrcode.generate(qr, { small: true });
});

client.on("ready", () => {
    console.log(`✅ Chatbot [${SETOR}] Online!`);
});

process.on("SIGINT",  () => { client.destroy(); process.exit(0); });
process.on("SIGTERM", () => { client.destroy(); process.exit(0); });

client.initialize();

const delay = (ms) => new Promise((res) => setTimeout(res, ms));

client.on("message", async (msg) => {
    try {
        // Ignora grupos, status e canais
        if (!msg.from)                        return;
        if (msg.from === "status@broadcast")  return;
        if (msg.from.endsWith("@g.us"))        return;
        if (msg.from.endsWith("@newsletter"))  return;

        // Bot globalmente desativado
        if (!botAtivo) return;

        const chat          = await msg.getChat();
        const textoRecebido = msg.body ? msg.body.trim().toLowerCase() : "";

        const simularDigitando = async (tempo = 1000) => {
            await chat.sendStateTyping();
            await delay(tempo);
        };

        // ── 1. FINAL DE SEMANA ────────────────────────────────────────────────────────
        const dataAtual = new Date();
        const diaSemana = dataAtual.getDay();
        const horaAtual = dataAtual.getHours();

        if (diaSemana === 0 || diaSemana === 6) {
            await simularDigitando(2000);
            await client.sendMessage(msg.from, MSG.fora_semana);
            return;
        }

        // ── 2. HORÁRIO COMERCIAL (08:00–18:00) ───────────────────────────────────────
        if (horaAtual < 7 || horaAtual >= 18) {
            await simularDigitando(2000);
            await client.sendMessage(msg.from, MSG.fora_horario);
            return;
        }

        // ── 3. CHAT PAUSADO ───────────────────────────────────────────────────────────
        if (chatsPausados.has(msg.from)) {
            const expiraEm = chatsPausados.get(msg.from);
            if (Date.now() > expiraEm) {
                chatsPausados.delete(msg.from);
            } else {
                if (textoRecebido === "#voltar") {
                    chatsPausados.delete(msg.from);
                    await chat.sendMessage(MSG.bot_reativado);
                }
                return;
            }
        }

        // ── 4. ATENDIMENTO HUMANO ─────────────────────────────────────────────────────
        if (/falar\s+com\s+(um\s+)?atendente/i.test(textoRecebido)) {
            chatsPausados.set(msg.from, Date.now() + TEMPO_PAUSA_MS);
            await chat.sendMessage(MSG.bot_pausado);
            return;
        }

        // ── 5. SAUDAÇÃO / MENU PRINCIPAL (limpa qualquer estado ativo) ───────────────
        if (/^(menu|oi|ol[aá]|bom dia|boa tarde|boa noite)$/i.test(textoRecebido)) {
            estadoUsuario.delete(msg.from);
            await simularDigitando(1000);
            const hora     = new Date().getHours();
            const saudacao = hora < 12 ? "Bom dia" : (hora < 18 ? "Boa tarde" : "Boa noite");
            await client.sendMessage(msg.from, MSG.saudacao_menu.replace("{saudacao}", saudacao));
            return;
        }

        // Lê o estado atual UMA vez — usado nos blocos 6, 7 e 8
        const estadoAtual = estadoUsuario.get(msg.from);
        const emSubmenu   = ESTADOS_SUBMENU.has(estadoAtual);

        // ── 6. OPÇÃO 4 do menu principal → entra no submenu de segmentos ─────────────
        // Só dispara se o usuário NÃO estiver dentro de nenhum submenu ativo
        if (!emSubmenu && (textoRecebido === "4" || /^(materiais?|lista)$/i.test(textoRecebido))) {
            estadoUsuario.set(msg.from, "submenu_materiais");
            await simularDigitando(1000);
            await client.sendMessage(msg.from, MSG.submenu_materiais);
            return;
        }

        // ── 7. SELEÇÃO DO SEGMENTO → abre submenu de séries ──────────────────────────
        if (estadoAtual === "submenu_materiais") {
            const segmentoMap = {
                "1": "submenu_infantil",
                "2": "submenu_fund1",
                "3": "submenu_fund2",
                "4": "submenu_medio",
            };
            if (segmentoMap[textoRecebido]) {
                const novoEstado = segmentoMap[textoRecebido];
                estadoUsuario.set(msg.from, novoEstado);
                await simularDigitando(1000);
                await client.sendMessage(msg.from, SUBMENU_SERIES_MSG[novoEstado]);
                return;
            }
        }

        // ── 8. SELEÇÃO DA SÉRIE → envia lista de materiais ───────────────────────────
        if (estadoAtual && SERIES[estadoAtual]) {
            const chave = SERIES[estadoAtual][textoRecebido];
            if (chave && MSG.opcoes[chave]) {
                await simularDigitando(1000);
                await client.sendMessage(msg.from, MSG.opcoes[chave]);
                estadoUsuario.delete(msg.from);
                return;
            }
            // Número inválido dentro do submenu de séries → fallback contextual
            await simularDigitando(800);
            await client.sendMessage(msg.from, MSG.fallback);
            return;
        }

        // ── 9. OPÇÕES DO MENU PRINCIPAL (1–3) ────────────────────────────────────────
        // Só executado quando não há submenu ativo
        if (!emSubmenu) {
            for (const item of mensagensCustomizadas) {
                const match = item.gatilho instanceof RegExp
                    ? item.gatilho.test(textoRecebido)
                    : textoRecebido.includes(item.gatilho.toLowerCase());
                if (match) {
                    await simularDigitando(1000);
                    await client.sendMessage(msg.from, MSG.opcoes[item.chave]);
                    return;
                }
            }
        }

        // ── 10. FALLBACK ───────────────────────────────────────────────────────────────
        await simularDigitando(800);
        await client.sendMessage(msg.from, MSG.fallback);

    } catch (error) {
        console.error(`❌ Erro [${SETOR}]:`, error);
    }
});

// ======================================================================================
// DETECTAR INTERVENÇÃO HUMANA (pausa automática do bot)
// ======================================================================================
const emojisBot = ["👋", "👕", "🕒", "💳", "📚", "🧸", "✏️", "📐", "🎓", "⏳", "🗓️", "✅", "🌙", "🤔"];

client.on("message_create", async (msg) => {
    // Ignora status, grupos e canais
    if (!msg.to)                          return;
    if (msg.to === "status@broadcast")    return;
    if (msg.to.endsWith("@g.us"))         return;
    if (msg.to.endsWith("@newsletter"))   return;

    // Comandos de controle global do bot
    if (msg.fromMe) {
        const cmd = msg.body ? msg.body.trim().toLowerCase() : "";
        if (cmd === "#desativar") {
            botAtivo = false;
            console.log(`🔴 Bot [${SETOR}] DESATIVADO via comando.`);
            return;
        }
        if (cmd === "#ativar") {
            botAtivo = true;
            console.log(`🟢 Bot [${SETOR}] ATIVADO via comando.`);
            return;
        }
    }

    const isBotMessage = respostasDoBot.includes(msg.body)
        || emojisBot.some(emoji => msg.body.startsWith(emoji));

    if (msg.fromMe && !isBotMessage) {
        const chatID = msg.to;
        if (!chatsPausados.has(chatID)) {
            chatsPausados.set(chatID, Date.now() + TEMPO_PAUSA_MS);
            console.log(`✅ Bot [${SETOR}] pausado para ${chatID} — intervenção humana detectada.`);
        }
    }
});