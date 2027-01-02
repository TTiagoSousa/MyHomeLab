import { BASE_URL } from '../../../config/urls';
import { End_Points } from '../../../Service/endPoints';
import type { HealthFile } from '../../../Hooks/Health/medicalTypes';

export const healthFileUrl = (file: HealthFile, thumb = false) =>
  `${BASE_URL}${End_Points.Health_File_Endpoint(file.id)}${thumb && file.hasThumb ? '?thumb=1' : ''}`;

export const isImage = (file: HealthFile) => file.mime.startsWith('image/') && file.mime !== 'image/heic';
