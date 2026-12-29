import type { WorkflowNode } from '../../../Hooks/Workflows/workflowTypes';
import * as Icon from '../../../Imports/icons';
import { nodeKind } from './nodeCatalog';
import { mediaAppKind } from './mediaAppCatalog';
import { MEDIA_APPS } from '../Apps/mediaApps';
import './Node_Icon.scss';

interface Node_Icon_Props {
  node: Pick<WorkflowNode, 'type' | 'config' | 'name'>;
  agentColor?: number;
  agentName?: string;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');

const Node_Icon = ({ node, agentColor, agentName }: Node_Icon_Props) => {
  const kind = nodeKind(node.type);
  if (node.type === 'agent') {
    return (
      <span className={`Node_Icon agent hue-${agentColor ?? 'none'}`}>
        <span className='Node_Icon_initials'>{initials(agentName ?? node.name)}</span>
      </span>
    );
  }
  const glyph = () => {
    switch (node.type) {
      case 'trigger':
        if (node.config.mode === 'gmail') return <Icon.Gmail />;
        if (node.config.mode === 'github') return <Icon.Github />;
        if (node.config.mode === 'schedule') return <Icon.Clock />;
        if (node.config.mode === 'interval') return <Icon.Refresh />;
        if (node.config.mode === 'called') return <Icon.Flow />;
        if (node.config.mode === 'column') return <Icon.Board />;
        return <Icon.Send />;
      case 'gmail':
        return <Icon.Gmail />;
      case 'proxmox':
        return <Icon.Proxmox />;
      case 'homeassistant':
        return <Icon.HomeAssistant />;
      case 'opengym':
        return <Icon.OpenGym />;
      case 'trek':
        return <Icon.Trek />;
      case 'adguard':
        return <Icon.Adguard />;
      case 'nextcloud':
        return <Icon.Nextcloud />;
      case 'forgejo':
        return <Icon.Forgejo />;
      case 'dispatcharr':
        return <Icon.Dispatcharr />;
      case 'gametracker':
        return <Icon.GameTracker />;
      case 'immich':
        return <Icon.Immich />;
      case 'stirling':
        return <Icon.StirlingPdf />;
      case 'clickhouse':
        return <Icon.ClickHouse />;
      case 'nginx':
        return <Icon.NginxProxyManager />;
      case 'coolify':
        return <Icon.Coolify />;
      case 'pbs':
        return <Icon.Pbs />;
      case 'frigate':
        return <Icon.Frigate />;
      case 'jellyfin':
        return <Icon.Jellyfin />;
      case 'mediaapp': {
        const MediaIcon = MEDIA_APPS[mediaAppKind(node.config.app)].icon;
        return <MediaIcon />;
      }
      case 'giteamirror':
        return <Icon.GiteaMirror />;
      case 'github':
        return <Icon.Github />;
      case 'zigbeedongle':
        return <Icon.ZigbeeDongle />;
      case 'netbird':
        return <Icon.Netbird />;
      case 'doc':
        return <Icon.Doc />;
      case 'update':
        if (node.config.operation === 'update.open') return <Icon.Plus />;
        if (node.config.operation === 'update.study') return <Icon.Search />;
        if (node.config.operation === 'update.fromColumn') return <Icon.Board />;
        if (node.config.operation === 'update.hasMore') return <Icon.Branch />;
        if (node.config.operation === 'update.ask') return <Icon.Chat />;
        if (node.config.operation === 'update.checks') return <Icon.Shield />;
        if (node.config.operation === 'update.install') return <Icon.Server />;
        return <Icon.Refresh />;
      case 'ai':
        return <Icon.Spark />;
      case 'if':
        return <Icon.Branch />;
      case 'wait':
        return <Icon.Clock />;
      case 'forEach':
        return <Icon.Refresh />;
      case 'filter':
        return <Icon.Search />;
      case 'switch':
        return <Icon.Flow />;
      case 'stop':
        return node.config.status === 'restart' ? <Icon.Refresh /> : <Icon.Close />;
      case 'set':
        return <Icon.Pencil />;
      case 'merge':
        return <Icon.Grid />;
      case 'subworkflow':
        return <Icon.Send />;
      case 'notify':
        return <Icon.Bell />;
      case 'ping':
        return <Icon.Heart />;
      case 'chat':
        return <Icon.Chat />;
      case 'todo':
        return <Icon.Checklist />;
      case 'calendar':
        return <Icon.Calendar />;
      case 'board':
        return <Icon.Board />;
      default:
        return <Icon.Flow />;
    }
  };
  return <span className={`Node_Icon ${kind}`}>{glyph()}</span>;
};

export default Node_Icon;
