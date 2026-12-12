/**
 * Quando este processo arrancou. As recuperações do arranque (o que ficou a meio
 * no processo anterior) só mexem no que começou antes disto: os agendadores podem
 * já ter começado trabalho novo, que não é para dar como interrompido.
 */
export const BOOT_TIME = new Date();
