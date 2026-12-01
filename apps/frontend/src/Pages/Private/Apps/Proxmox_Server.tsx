import './Apps.scss';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { useServers } from '../../../Hooks/Servers/useServers';
import { useServerCheck } from '../../../Hooks/Servers/useServerCheck';
import { useServerUpdates } from '../../../Hooks/Servers/useServerUpdates';
import { SERVER_KINDS } from '../../../Constants/serverKinds';
import Server_Modal from '../../../Components/Modals/Server_Modal/Server_Modal';
import { Apps_Detail_Header } from './appsShared';
import App_Account from './App_Account';
import App_Summary from './App_Summary';
import App_Updates_Panel from './App_Updates_Panel';
import App_Settings_Menu from './App_Settings_Menu';
import App_Cron_Button from './App_Cron_Button';
import App_Modal from './App_Modal';
import App_Linked_Cards from './App_Linked_Cards';
import App_Remove_Account from './App_Remove_Account';
import { appSettingsItems, type App_Panel } from './appSettingsItems';
import Proxmox_Server_Commands from './Proxmox_Server_Commands';
import Proxmox_Server_Packages from './Proxmox_Server_Packages';
import Linked_Docs from '../../../Components/Linked_Docs/Linked_Docs';
import Agent_Access from '../../../Components/Agent_Access/Agent_Access';
import Linked_Schedules from '../../../Components/Linked_Schedules/Linked_Schedules';
import * as Icon from '../../../Imports/icons';

type Proxmox_Panel = App_Panel | 'commands' | 'packages';

const Proxmox_Server = () => {
  const { t } = useTranslation('addons');
  const { serverId } = useParams();
  const navigate = useNavigate();
  const { servers, loading, saving, saveServer, removeServer, refreshServers } = useServers();
  const server = servers.find((item) => item.id === serverId);
  const { check, loading: checking, fetchCheck } = useServerCheck(serverId, server?.updatedAt);
  const { updates, loading: loadingUpdates, error: updatesError } = useServerUpdates(serverId);
  const [panel, setPanel] = useState<Proxmox_Panel | null>(null);
  const [editing, setEditing] = useState(false);
  const [linkedServices, setLinkedServices] = useState<string[] | null>(null);
  const [linkedVersion, setLinkedVersion] = useState(0);

  const state = checking ? 'checking' : check ? (check.ok ? 'ok' : 'error') : 'unknown';
  const sshValue = server?.sshEnabled ? `${server.sshUser}@${server.host}:${server.sshPort}` : t('apps.proxmox.sshOff');

  const disconnect = async () => {
    if (!server) return;
    const services = await removeServer(server.id, Boolean(linkedServices));
    if (services) {
      setLinkedServices(services);
      return;
    }
    navigate('/MyHomeLab/Apps/Proxmox');
  };

  const closePanel = () => {
    if (panel === 'agents' || panel === 'docs' || panel === 'schedules') setLinkedVersion(linkedVersion + 1);
    setLinkedServices(null);
    setPanel(null);
  };

  const pendingCount = updates ? updates.packages.length + (updates.pve ? 1 : 0) : 0;
  const updatesSummary = loadingUpdates
    ? t('apps.loading')
    : updates?.pve
      ? t('apps.proxmox.pveUpdate', { from: updates.pve.from, to: updates.pve.to })
      : updates && updates.packages.length
        ? t('apps.proxmox.packagesSummary', { count: updates.packages.length })
        : updates
          ? t('apps.updates.upToDate')
          : t('apps.proxmox.updatesDescription');

  const menuItems = appSettingsItems(t, setPanel, {
    onReplace: () => setEditing(true),
    replaceHint: t('apps.appSettings.items.credentials.proxmoxHint'),
    location: false,
    extra: [
      {
        id: 'commands',
        icon: Icon.Server,
        name: t('apps.proxmox.commands.title'),
        hint: server?.sshEnabled ? t('apps.appSettings.items.commands.onHint') : t('apps.appSettings.items.commands.offHint'),
        onSelect: () => setPanel('commands'),
      },
    ],
  });

  return (
    <div className='Apps'>
      <Apps_Detail_Header
        backTo='/MyHomeLab/Apps/Proxmox'
        backLabel={t('apps.proxmox.title')}
        title={server?.name ?? 'Proxmox'}
        actions={
          server && (
            <>
              <button type='button' className='Apps_header_button compact' onClick={() => navigate(`/MyHomeLab/Apps/Proxmox/${serverId}/Connections`)}>
                {t('apps.proxmox.connections.title')}
              </button>
              <App_Cron_Button />
              <App_Settings_Menu items={menuItems} />
            </>
          )
        }
      />

      {!server ? (
        <p className='Apps_intro'>{loading ? t('apps.loading') : t('apps.proxmox.notFound')}</p>
      ) : (
        <div className='Apps_list'>
          <App_Summary
            icon={<Icon.Server />}
            state={state}
            host={`${server.host}:${server.port}`}
            user={server.tokenId}
            version={check?.ok ? (check.version ?? null) : null}
            latestVersion={updates?.pve?.to ?? null}
            checking={checking}
            onCheck={() => void fetchCheck()}
            onOpenAccount={() => setPanel('account')}
            facts={[
              {
                label: t('apps.proxmox.nodes'),
                value: check?.ok ? String(check.nodes ?? 0) : checking ? t('apps.loading') : '—',
              },
              {
                label: t('apps.proxmox.guests'),
                value: check?.ok ? String(check.guests ?? 0) : '—',
                hint: check?.ok ? t('apps.proxmox.guestsValue', { count: check.guests ?? 0, running: check.running }) : undefined,
              },
              {
                label: t('apps.proxmox.commands.title'),
                value: server.sshEnabled ? t('apps.proxmox.sshOn') : t('apps.proxmox.sshOff'),
                hint: sshValue,
              },
            ]}
          >
            {check && !check.ok && <p className='Apps_section_note error'>{check.error}</p>}
          </App_Summary>

          <App_Updates_Panel
            title={t('apps.proxmox.updatesTitle')}
            summary={updatesSummary}
            collapsible={false}
            action={
              <div className='Apps_updates_actions'>
                <span className={`Apps_updates_badge${pendingCount ? ' has' : ''}`}>
                  {pendingCount ? t('apps.updates.count', { count: pendingCount }) : updates ? t('apps.updates.none') : '—'}
                </span>
                {pendingCount > 0 && (
                  <button type='button' className='primary' onClick={() => setPanel('packages')}>
                    {t('apps.proxmox.viewUpdates')}
                  </button>
                )}
              </div>
            }
          >
            {updatesError && <p className='Apps_section_note error'>{updatesError}</p>}
          </App_Updates_Panel>

          <App_Linked_Cards key={linkedVersion} type='SERVER' targetId={server.id} onOpen={setPanel} />
        </div>
      )}

      {server && panel && (
        <App_Modal onClose={closePanel}>
          {panel === 'account' && (
            <App_Account
              icon={<Icon.Server />}
              description={t('apps.proxmox.accountDescription')}
              type={t('apps.proxmox.typeName')}
              name={server.name}
              host={`${server.host}:${server.port}`}
              user={server.tokenId}
              userLabel={t('apps.proxmox.token')}
              version={check?.ok ? (check.version ?? null) : null}
              latestVersion={updates?.pve?.to ?? null}
              state={state}
              checking={checking}
              onCheck={() => void fetchCheck()}
              actions={
                <>
                  <button type='button' onClick={() => setEditing(true)}>
                    {t('apps.appSettings.items.replace.name')}
                  </button>
                  <button type='button' className='danger' onClick={() => setPanel('remove')}>
                    {t('apps.account.disconnect')}
                  </button>
                </>
              }
              details={
                <>
                  {check?.ok && (
                    <>
                      <dt>{t('apps.proxmox.nodes')}</dt>
                      <dd>{check.nodes}</dd>
                      <dt>{t('apps.proxmox.guests')}</dt>
                      <dd>{t('apps.proxmox.guestsValue', { count: check.guests ?? 0, running: check.running })}</dd>
                    </>
                  )}
                  <dt>{t('apps.proxmox.commands.title')}</dt>
                  <dd>{sshValue}</dd>
                </>
              }
            >
              <p className='Apps_section_note'>{t('apps.proxmox.agentsHint')}</p>
              {check && !check.ok && <p className='Apps_section_note error'>{check.error}</p>}
            </App_Account>
          )}
          {panel === 'remove' && (
            <App_Remove_Account
              name={server.name}
              confirmLabel={linkedServices ? t('apps.proxmox.removeAnyway') : undefined}
              onCancel={closePanel}
              onConfirm={disconnect}
            >
              {linkedServices && <p className='Apps_section_note error'>{t('apps.proxmox.hasServices', { services: linkedServices.join(', ') })}</p>}
            </App_Remove_Account>
          )}
          {panel === 'commands' && <Proxmox_Server_Commands server={server} onChanged={refreshServers} />}
          {panel === 'packages' && updates && <Proxmox_Server_Packages updates={updates} />}
          {panel === 'agents' && <Agent_Access type='SERVER' targetId={server.id} label={server.name} />}
          {panel === 'docs' && <Linked_Docs type='SERVER' targetId={server.id} label={server.name} />}
          {panel === 'schedules' && <Linked_Schedules type='SERVER' targetId={server.id} label={server.name} />}
        </App_Modal>
      )}

      {editing && server && (
        <Server_Modal
          kind={SERVER_KINDS[0]}
          existing={server}
          saving={saving}
          onSave={(payload) => saveServer(payload, server.id)}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
};

export default Proxmox_Server;
