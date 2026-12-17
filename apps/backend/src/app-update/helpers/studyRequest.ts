import { COMPONENT_LABELS, FRESH_RELEASE_DAYS } from '../app-update.constants';
import { UpdateWithAccount } from '../app-update.types';
import { lisbon } from './updateDates';
import { updateLabel } from './updateFields';

/**
 * A primeira coisa do estudo: a data de lançamento. Uma versão com menos de
 * FRESH_RELEASE_DAYS dias não se estuda — fica em Rever mais tarde até ao lançamento + esses
 * dias, e o timer da coluna devolve-a ao estudo nessa data.
 */
function freshReleaseCheck(update: UpdateWithAccount): string {
  return (
    `. PRIMEIRO, antes de estudar: vê a data de lançamento da ${update.toVersion} (o update_release_notes mostra a data ao lado de cada versão). ` +
    `Se foi lançada há menos de ${FRESH_RELEASE_DAYS} dias, não estudes: update_set_status com status later, recheckOn = a data de lançamento + ${FRESH_RELEASE_DAYS} dias (à mesma hora, ou às 09:00) e o comentário "Lançada a DD/MM: espera ${FRESH_RELEASE_DAYS} dias antes do estudo", e acabas aí (a tarefa fica na coluna de Rever mais tarde e volta sozinha ao estudo nessa data). ` +
    `Sem data de lançamento (ex.: os pacotes do Proxmox), estuda já. Com ${FRESH_RELEASE_DAYS} dias ou mais, estuda normalmente`
  );
}

/** O pedido que o agente recebe para estudar uma atualização. */
export function studyRequest(update: UpdateWithAccount): string {
  const before = update.recommendation
    ? ` Já a estudaste antes${update.studiedAt ? ` (a ${lisbon(update.studiedAt)})` : ''}: risco ${update.risk ?? '?'}, "${update.recommendation}". ` +
      'Vê o que mudou desde então (issues novas ou fechadas, versões de correção, respostas do utilizador no histórico com update_status) e atualiza o relatório.'
    : '';
  return (
    `Estuda a atualização ${update.id}: ${updateLabel(update)} da ${update.fromVersion} para a ${update.toVersion}` +
    (update.boardTaskKey ? ` (tarefa ${update.boardTaskKey})` : '') +
    freshReleaseCheck(update) +
    (update.account
      ? '. Segue "Atualizações das apps e do Proxmox – como funcionam" e as regras da app (os documentos dela vêm no fim deste pedido e mandam nos pormenores): update_release_notes, ' +
        'update_known_issues, as regras do estudo, e no fim update_save_study. ' +
        'Os documentos da app vêm no fim deste pedido: segue-os à letra. No fim escolhes em next o que acontece: install (vai para Ready to update e o agente das instalações instala-a sozinho na volta das 02:00; os riscos e os cuidados ficam no estudo para ele), waiting (só para algo extremamente urgente ou grave que só ele pode decidir, com a pergunta) ou later (voltar a estudar daqui a N dias, ex.: à espera de uma correção). Um salto major ou outra versão melhor não são perguntas: ficam no estudo. ' +
        'O que precisa de ser lido ou verificado lê-se e verifica-se agora, no estudo; as decisões dele vão todas numa só pergunta, com as respostas em options (botões A, B, C; a recomendada marcada). ' +
        'O que se resolve com segurança dentro das regras (limpar caches, aumentar o disco de um CT dentro de "Falta espaço") não é pergunta: fica no estudo como o que se faz no início da instalação. Passos à mão (manualSteps) só se forem reais na instalação.'
      : `. É o próprio servidor (o host Proxmox VE de ${update.hostServer?.name ?? 'servidor'}), não uma app: não há snapshot do host. ` +
        (update.hostPackages !== null
          ? `São os ${update.hostPackages} pacotes do sistema (o kernel e o resto do Debian) por atualizar, sem o Proxmox VE em si (pve-manager e proxmox-ve): a versão nova dele, se houver, é outra atualização com o seu estudo. Instalam-se só estes pacotes (apt-get install --only-upgrade), nunca o pve-manager; se o apt quiser puxar o Proxmox VE, é um ponto do estudo. ` +
            'Segue as regras do servidor (os documentos dele vêm no fim deste pedido), update_release_notes (a lista dos pacotes, de → para), ' +
            'quais são de segurança, se há kernel ou pacotes do Proxmox (pede reinício?), e no fim update_save_study. ' +
            'Escolhe em next: install (vai para Ready to update; quem instala nunca reinicia o nó, pede-lhe o reinício), waiting (só se for extremamente urgente) ou later. ' +
            'Sem passos à mão (manualSteps vazio): o que for preciso depois, como reiniciar, fica escrito no estudo.'
          : 'Segue as regras do servidor (os documentos dele vêm no fim deste pedido), update_release_notes (o changelog do pve-manager), ' +
            'update_known_issues (o fórum e o bugzilla do Proxmox não se conseguem ler: se não vier nada, escreve "não se consegue ver"; não sobe o risco nem bloqueia, e não lhe pedes para ir lá ver), os pacotes por atualizar e se há kernel novo (pede reinício), e no fim update_save_study. ' +
            'Escolhe em next: install (vai para Ready to update; quem instala nunca reinicia o nó, pede-lhe o reinício), waiting (só se for extremamente urgente) ou later. Sem passos à mão (manualSteps vazio).')) +
    (update.component && update.account?.provider === 'NEXTCLOUD'
      ? ` É uma app DENTRO do Nextcloud (${update.componentTitle}, id ${update.component}): as notas e as issues são as do repositório dela (a ficha está em ${update.releaseUrl ?? 'https://apps.nextcloud.com'}); segue as regras do Nextcloud (as das apps lá dentro valem, as só do servidor não se aplicam). Instala-se com o occ na máquina do Nextcloud (occ app:update ${update.component}; num CT por pct exec, numa VM por qm guest exec), com snapshot antes, como a app. As apps instaladas veem-se com nextcloud_list_apps, sem comandos na máquina.`
      : '') +
    (update.component && update.account?.provider !== 'NEXTCLOUD'
      ? ` É uma peça DENTRO do Home Assistant (${COMPONENT_LABELS[update.componentGroup ?? 'other'] ?? 'peça'}: ${update.componentTitle}, entidade ${update.component}): as notas e as issues são as do repositório dela; vê também o resumo em ha_list_updates e o documento do Home Assistant. Não se instala com comandos no servidor: instala-se pelo próprio Home Assistant (update.install, com backup).`
      : '') +
    (update.account?.provider === 'NEXTCLOUD' && !update.component
      ? ' As apps dentro do Nextcloud têm atualizações próprias (uma por app): aqui é só o servidor; segue as regras do Nextcloud (as do servidor valem, as só das apps lá dentro não se aplicam). As apps instaladas e as que não têm versão para o Nextcloud novo vêm abaixo, lidas pelo MyHomeLab.'
      : '') +
    (update.account?.provider === 'HOME_ASSISTANT' && !update.component
      ? ' Vê também ha_list_updates e junta ao estudo uma secção à parte, "## Dentro do Home Assistant", com o que há por atualizar lá dentro por grupo (add-ons, repositórios do HACS, firmware, outras integrações) e o que aconselhas para cada grupo.'
      : '') +
    (update.account?.hostAccountId
      ? ` Esta app está instalada pelo Coolify (${update.account.hostResourceName ?? update.account.hostResourceUuid ?? 'recurso por indicar'}${update.account.hostResourceUuid ? `, uuid ${update.account.hostResourceUuid}` : ''}): gere-se e atualiza-se pelo Coolify (as ferramentas coolify_*: a imagem ou a versão, as variáveis e o deploy do recurso), não com docker compose ou comandos diretos na máquina.`
      : '') +
    before +
    ` Durante o estudo não mudas nada: só lês e medes. O update_save_study põe-na na coluna pelo next (Ready to update, Voltar a estudar mais tarde ou Waiting for reply; a versão com menos de ${FRESH_RELEASE_DAYS} dias é a exceção, lá em cima): não a mudas de coluna nem a instalas.`
  );
}
