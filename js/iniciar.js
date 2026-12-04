/* Ethos Controle · Partida do app. Carrega por último, depois de todos os módulos. */
'use strict';
/* ---------- início ---------- */
function iniciar() { indexar(LS.get('cat', [])); rota(); atualizarInicio(); agendarEnvio(0); }
if (AUTH && AUTH.token) iniciar(); else telaLogin();
