import { useState } from "react";
import { End_Points } from "../../Service/endPoints";
import http from "../../Service/httpService";
import { useAlert } from "../../Contexts/Alert_Context";
import i18n from "../../i18n";
import { healthErrorMessage } from "./healthErrors";
import type { HealthFileOwner } from "./medicalTypes";

const THUMB_SIZE = 360;

const makeThumb = async (file: File): Promise<Blob | null> => {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return null;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, THUMB_SIZE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
  } catch {
    return null;
  }
};

export const useHealthFiles = (owner: HealthFileOwner, ownerId: string, onChange: () => void) => {
  const [uploading, setUploading] = useState(false);
  const { setAlert } = useAlert();

  const uploadFiles = async (files: File[]) => {
    setUploading(true);
    try {
      for (const file of files) {
        const form = new FormData();
        form.append('file', file);
        const thumb = await makeThumb(file);
        if (thumb) form.append('thumb', thumb, 'thumb.jpg');
        await http.post(End_Points.Health_Files_Endpoint(owner, ownerId), form, { withCredentials: true });
      }
      setAlert({ open: true, message: i18n.t('health:files.uploaded', { count: files.length }), type: 'success' });
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    } finally {
      setUploading(false);
      onChange();
    }
  };

  const saveCaption = async (id: string, caption: string) => {
    try {
      await http.put(End_Points.Health_File_Endpoint(id), { caption }, { withCredentials: true });
      onChange();
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    }
  };

  const removeFile = async (id: string) => {
    try {
      await http.delete(End_Points.Health_File_Endpoint(id), { withCredentials: true });
      onChange();
    } catch (error: any) {
      setAlert({ open: true, message: healthErrorMessage(error), type: 'error' });
    }
  };

  return { uploading, uploadFiles, saveCaption, removeFile };
};
