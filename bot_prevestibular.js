/**
 * ======================================================================================
 * CHATBOT WHATSAPP - PRÉ VESTIBULAR PLENUS (COM SUPORTE A ATENDIMENTO HUMANO)
 * ======================================================================================
 * MENU PRINCIPAL:
 *   1 - SSA 1  |  2 - SSA 2  |  3 - Pré Vestibular
 *
 * SUBMENUS (para cada curso):
 *   1 - Horários | 2 - Dias | 3 - Professores | 4 - Valores | 5 - Matrícula
 * ======================================================================================
 */

const qrcode  = require("qrcode-terminal");
const { Client, LocalAuth } = require("whatsapp-web.js");
const path    = require("path");

// ======================================================================================
// CARREGAMENTO DE MENSAGENS EXTERNAS
// ======================================================================================
const MSG = require(path.join(__dirname, "mensagens_prevestibular.json"));

const SETOR          = "PRÉ VESTIBULAR";
const chatsPausados  = new Map();
const estadoUsuario  = new Map();
const TEMPO_PAUSA_MS = 60 * 60 * 1000; // 1 hora
let   botAtivo       = true; // #desativar / #ativar

// Mapa de submenus: prefixo do estado → chave da mensagem e label
const SUBMENUS = {
    ssa1: { menu: "menu_ssa1", label: "SSA 1" },
    ssa2: { menu: "menu_ssa2", label: "SSA 2" },
    prev: { menu: "menu_prev", label: "Pré Vestibular" },
};

// Opções de cada submenu: número → chave da mensagem
const OPCOES_SUBMENU = {
    "1": "horarios",
    "2": "dias",
    "3": "professores",
    "4": "valores",
    "5": "matricula",
};

const client = new Client({
    authStrategy: new LocalAuth({ clientId: "sessao_prevestibular" }),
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

// ======================================================================================
// LÓGICA DO CHATBOT
// ======================================================================================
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

        // ── 1. VERIFICAÇÃO DE FINAL DE SEMANA ────────────────────────────────────────
        const dataAtual = new Date();
        const diaSemana = dataAtual.getDay();
        const horaAtual = dataAtual.getHours();

        if (diaSemana === 0 || diaSemana === 6) {
            await simularDigitando(2000);
            await client.sendMessage(msg.from, MSG.fora_semana);
            return;
        }

        // ── 2. VERIFICAÇÃO DE HORÁRIO COMERCIAL (08:00 às 18:00) ─────────────────────
        if (horaAtual < 8 || horaAtual >= 18) {
            await simularDigitando(2000);
            await client.sendMessage(msg.from, MSG.fora_horario);
            return;
        }

        // ── 3. CHAT PAUSADO (atendimento humano ativo) ────────────────────────────────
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

        // ── 4. COMANDO PARA ATENDIMENTO HUMANO ───────────────────────────────────────
        if (/falar\s+com\s+(um\s+)?atendente/i.test(textoRecebido)) {
            chatsPausados.set(msg.from, Date.now() + TEMPO_PAUSA_MS);
            await chat.sendMessage(MSG.bot_pausado);
            return;
        }

        // ── 5. SAUDAÇÃO / MENU PRINCIPAL — exibe para qualquer mensagem sem estado ──────
        if (!estadoUsuario.get(msg.from)) {
            await simularDigitando(1000);

            const hora     = new Date().getHours();
            const saudacao = hora < 12 ? "Bom dia" : (hora < 18 ? "Boa tarde" : "Boa noite");
            const mensagem = MSG.saudacao_menu.replace("{saudacao}", saudacao);

            await client.sendMessage(msg.from, mensagem);
            return;
        }

        // ── 6. SUBMENUS (controle de estado) ─────────────────────────────────────────
        const estado = estadoUsuario.get(msg.from);

        // Usuário está dentro de um submenu (ssa1, ssa2 ou prev)
        if (estado && SUBMENUS[estado]) {
            // Opção 5 = Matrícula → envia mensagem e aciona atendente
            if (textoRecebido === "5" || /matrícula|matricula/i.test(textoRecebido)) {
                estadoUsuario.delete(msg.from);
                chatsPausados.set(msg.from, Date.now() + TEMPO_PAUSA_MS);
                await simularDigitando(1000);
                await client.sendMessage(msg.from, MSG.opcoes.matricula);
                return;
            }

            const opcao = OPCOES_SUBMENU[textoRecebido];
            if (opcao) {
                const chave = `${estado}_${opcao}`;
                estadoUsuario.delete(msg.from);
                await simularDigitando(1000);
                await client.sendMessage(msg.from, MSG.opcoes[chave]);
                return;
            }

            // Entrada inválida: reapresenta o submenu
            await simularDigitando(800);
            await client.sendMessage(msg.from, MSG.opcoes[SUBMENUS[estado].menu]);
            return;
        }

        // ── 7. MENU PRINCIPAL — seleção de curso ─────────────────────────────────────
        if (textoRecebido === "1" || /ssa\s*1/i.test(textoRecebido)) {
            estadoUsuario.set(msg.from, "ssa1");
            await simularDigitando(1000);
            await client.sendMessage(msg.from, MSG.opcoes.menu_ssa1);
            return;
        }

        if (textoRecebido === "2" || /ssa\s*2/i.test(textoRecebido)) {
            estadoUsuario.set(msg.from, "ssa2");
            await simularDigitando(1000);
            await client.sendMessage(msg.from, MSG.opcoes.menu_ssa2);
            return;
        }

        if (textoRecebido === "3" || /pré.?vestibular|pre.?vestibular/i.test(textoRecebido)) {
            estadoUsuario.set(msg.from, "prev");
            await simularDigitando(1000);
            await client.sendMessage(msg.from, MSG.opcoes.menu_prev);
            return;
        }

        // ── 8. FALLBACK — mensagem não reconhecida ────────────────────────────────────
        await simularDigitando(800);
        await client.sendMessage(msg.from, MSG.fallback);

    } catch (error) {
        console.error(`❌ Erro [${SETOR}]:`, error);
    }
});

// ======================================================================================
// DETECTAR QUANDO O HUMANO RESPONDE PELO CELULAR (pausa automática do bot)
// ======================================================================================
const emojisBot = ["👋", "📚", "🎓", "🕒", "📅", "👨‍🏫", "💰", "⏳", "🗓️", "✅", "🌙", "🤔"];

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

    const isBotMessage = emojisBot.some(emoji => msg.body.startsWith(emoji));

    if (msg.fromMe && !isBotMessage) {
        const chatID = msg.to;
        if (!chatsPausados.has(chatID)) {
            chatsPausados.set(chatID, Date.now() + TEMPO_PAUSA_MS);
            console.log(`✅ Bot [${SETOR}] pausado para ${chatID} — intervenção humana detectada.`);
        }
    }
});
