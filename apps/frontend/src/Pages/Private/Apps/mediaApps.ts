import type { ComponentType } from 'react';
import * as Icon from '../../../Imports/icons';

export type Media_App_Kind = 'RADARR' | 'SONARR' | 'PROWLARR' | 'BAZARR' | 'QBITTORRENT';

interface Media_App_Info {
  name: string;
  path: string;
  icon: ComponentType;
  auth: 'apiKey' | 'login';
  urlPlaceholder: string;
}

export const MEDIA_APP_KINDS: Media_App_Kind[] = ['RADARR', 'SONARR', 'PROWLARR', 'BAZARR', 'QBITTORRENT'];

export const MEDIA_APPS: Record<Media_App_Kind, Media_App_Info> = {
  RADARR: { name: 'Radarr', path: '/MyHomeLab/Apps/Radarr', icon: Icon.Radarr, auth: 'apiKey', urlPlaceholder: 'https://radarr.exemplo.com' },
  SONARR: { name: 'Sonarr', path: '/MyHomeLab/Apps/Sonarr', icon: Icon.Sonarr, auth: 'apiKey', urlPlaceholder: 'https://sonarr.exemplo.com' },
  PROWLARR: { name: 'Prowlarr', path: '/MyHomeLab/Apps/Prowlarr', icon: Icon.Prowlarr, auth: 'apiKey', urlPlaceholder: 'https://prowlarr.exemplo.com' },
  BAZARR: { name: 'Bazarr', path: '/MyHomeLab/Apps/Bazarr', icon: Icon.Bazarr, auth: 'apiKey', urlPlaceholder: 'https://bazarr.exemplo.com' },
  QBITTORRENT: { name: 'qBittorrent', path: '/MyHomeLab/Apps/Qbittorrent', icon: Icon.Qbittorrent, auth: 'login', urlPlaceholder: 'https://qbittorrent.exemplo.com' },
};
