/**
 * ======================================================================================
 * CONFIGURAÇÃO PM2 — PLENUS (SECRETARIA + LOJA)
 * ======================================================================================
 *
 * COMO USAR (primeira vez):
 *   1. Instale o PM2 globalmente:    npm install -g pm2
 *   2. Inicie os bots:               pm2 start ecosystem.config.js
 *   3. Salve para reiniciar no boot: pm2 save
 *   4. Configure o boot automático:  pm2 startup
 *
 * COMANDOS ÚTEIS:
 *   pm2 list                    → status de todos os bots
 *   pm2 logs secretaria         → logs da secretaria em tempo real
 *   pm2 logs loja               → logs da loja em tempo real
 *   pm2 logs comercial          → logs do comercial em tempo real
 *   pm2 logs prevestibular      → logs do pré vestibular em tempo real
 *   pm2 restart secretaria      → reiniciar só a secretaria
 *   pm2 restart loja            → reiniciar só a loja
 *   pm2 restart comercial       → reiniciar só o comercial
 *   pm2 restart prevestibular   → reiniciar só o pré vestibular
 *   pm2 restart all             → reiniciar todos
 *   pm2 stop all                → parar todos
 *   pm2 monit                   → painel de monitoramento
 * ======================================================================================
 */

module.exports = {
    apps: [
        {
            name: "secretaria",
            script: "./bot_secretaria.js",
            watch: false,
            autorestart: true,
            max_restarts: 10,
            restart_delay: 5000,
            max_memory_restart: "500M",
            env: {
                NODE_ENV: "production",
                TZ: "America/Recife",
            },
            log_date_format: "YYYY-MM-DD HH:mm:ss",
            out_file: "./logs/secretaria-out.log",
            error_file: "./logs/secretaria-err.log",
            merge_logs: true,
        },
        {
            name: "loja",
            script: "./bot_loja.js",
            watch: false,
            autorestart: true,
            max_restarts: 10,
            restart_delay: 5000,
            max_memory_restart: "500M",
            env: {
                NODE_ENV: "production",
                TZ: "America/Recife",
            },
            log_date_format: "YYYY-MM-DD HH:mm:ss",
            out_file: "./logs/loja-out.log",
            error_file: "./logs/loja-err.log",
            merge_logs: true,
        },
        {
            name: "comercial",
            script: "./bot_comercial.js",
            watch: false,
            autorestart: true,
            max_restarts: 10,
            restart_delay: 5000,
            max_memory_restart: "500M",
            env: {
                NODE_ENV: "production",
                TZ: "America/Recife",
            },
            log_date_format: "YYYY-MM-DD HH:mm:ss",
            out_file: "./logs/comercial-out.log",
            error_file: "./logs/comercial-err.log",
            merge_logs: true,
        },
        {
            name: "prevestibular",
            script: "./bot_prevestibular.js",
            watch: false,
            autorestart: true,
            max_restarts: 10,
            restart_delay: 5000,
            max_memory_restart: "500M",
            env: {
                NODE_ENV: "production",
                TZ: "America/Recife",
            },
            log_date_format: "YYYY-MM-DD HH:mm:ss",
            out_file: "./logs/prevestibular-out.log",
            error_file: "./logs/prevestibular-err.log",
            merge_logs: true,
        },
    ],
};
