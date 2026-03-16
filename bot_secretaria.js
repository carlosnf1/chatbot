/**
 * ======================================================================================
 * CHATBOT WHATSAPP - SECRETARIA PLENUS (COM SUPORTE A ATENDIMENTO HUMANO)
 * ======================================================================================
 * MELHORIAS IMPLEMENTADAS:
 *  [1] Mensagens carregadas de mensagens.json (editável sem mexer no código)
 *  [2] Mensagem de fallback para entradas não reconhecidas
 *  [3] Compatível com PM2 (gerenciador de processos — substitui o .bat)
 * ======================================================================================
 */

const qrcode  = require("qrcode-terminal");
const { Client, LocalAuth } = require("whatsapp-web.js");
const path    = require("path");

// ======================================================================================
// [1] CARREGAMENTO DE MENSAGENS EXTERNAS
// Todas as mensagens ficam em mensagens_secretaria.json — edite lá sem precisar alterar este arquivo
// ======================================================================================
const MSG = require(path.join(__dirname, "mensagens_secretaria.json"));

const SETOR         = "SECRETARIA";
const chatsPausados = new Map();
const estadoUsuario = new Map();
const TEMPO_PAUSA_MS = 60 * 60 * 1000; // 1 hora
let   botAtivo      = true; // #desativar / #ativar

// Gatilhos das opções 1–7 (apenas o padrão de reconhecimento fica aqui)
const mensagensCustomizadas = [
    { gatilho: /^(1|matrícula|matricula|inscrição|vaga)$/i,         chave: "matricula"   },
    { gatilho: /^(2|boletim|nota|desempenho)$/i,                    chave: "boletim"     },
    { gatilho: /^(3|horário|horario|aula|calendário)$/i,            chave: "horario"     },
    { gatilho: /^(4|coordenações|coordenação|coordenadora)$/i,      chave: "coordenacoes"},
    { gatilho: /^(5|financeiro|pagamento|mensalidade|boleto)$/i,    chave: "financeiro"  },
    { gatilho: /^(6|loja|fardamento|livros|livro)$/i,               chave: "loja"        },
    { gatilho: /^(7|historico|documentos)$/i,                       chave: "historico"   },
];

// Lista de respostas do bot para detectar intervenção humana
const respostasDoBot = [
    ...mensagensCustomizadas.map(m => MSG.opcoes[m.chave]),
    MSG.saudacao_menu,
    MSG.fora_semana,
    MSG.fora_horario,
    MSG.bot_pausado,
    MSG.bot_reativado,
    MSG.fallback,
    MSG.submenu_comercial,
    MSG.opcoes.comercial_contato,
    MSG.opcoes.comercial_valores,
];

// ======================================================================================
// CONFIGURAÇÃO DO CLIENTE (SESSÃO EXCLUSIVA)
// ======================================================================================
const client = new Client({
    authStrategy: new LocalAuth({ clientId: "sessao_secretaria" }),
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

// ======================================================================================
// [3] GRACEFUL SHUTDOWN — permite que o PM2 encerre o processo corretamente
// ======================================================================================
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
        const dataAtual  = new Date();
        const diaSemana  = dataAtual.getDay();
        const horaAtual  = dataAtual.getHours();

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

        // ── 5. SAUDAÇÃO / MENU PRINCIPAL ─────────────────────────────────────────────
        if (/^(menu|oi|olá|ola|bom dia|boa tarde|boa noite)$/i.test(textoRecebido)) {
            estadoUsuario.delete(msg.from);
            await simularDigitando(1000);

            const hora     = new Date().getHours();
            const saudacao = hora < 12 ? "Bom dia" : (hora < 18 ? "Boa tarde" : "Boa noite");
            const mensagem = MSG.saudacao_menu.replace("{saudacao}", saudacao);

            await client.sendMessage(msg.from, mensagem);
            return;
        }

        // ── 6. SUBMENU COMERCIAL ──────────────────────────────────────────────────────
        if (textoRecebido === "8" || textoRecebido === "comercial") {
            estadoUsuario.set(msg.from, "submenu_comercial");
            await simularDigitando(1000);
            await client.sendMessage(msg.from, MSG.submenu_comercial);
            return;
        }

        if (estadoUsuario.get(msg.from) === "submenu_comercial") {
            if (textoRecebido === "1") {
                await simularDigitando(1000);
                await client.sendMessage(msg.from, MSG.opcoes.comercial_contato);
                estadoUsuario.delete(msg.from);
                return;
            }
            if (textoRecebido === "2") {
                await simularDigitando(1000);
                await client.sendMessage(msg.from, MSG.opcoes.comercial_valores);
                estadoUsuario.delete(msg.from);
                return;
            }
        }

        // ── 7. RESPOSTAS CUSTOMIZADAS (OPÇÕES 1–7) ───────────────────────────────────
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

        // ── 8. [2] FALLBACK — mensagem não reconhecida ────────────────────────────────
        await simularDigitando(800);
        await client.sendMessage(msg.from, MSG.fallback);

    } catch (error) {
        console.error(`❌ Erro [${SETOR}]:`, error);
    }
});

// ======================================================================================
// 9. DETECTAR QUANDO O HUMANO RESPONDE PELO CELULAR (pausa automática do bot)
// ======================================================================================
const emojisBot = ["👋", "📝", "📊", "🕒", "🤝", "💳", "👕", "📂", "⏳", "🗓️", "✅", "🌙", "💼", "📞", "💰", "🤔"];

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
