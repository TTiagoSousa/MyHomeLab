import { useState, type DragEvent } from 'react';

export interface Drag_Item {
  kind: 'doc' | 'section';
  id: string;
}

let dragging: Drag_Item | null = null;

export const dragProps = (item: Drag_Item) => ({
  draggable: true,
  onDragStart: (event: DragEvent) => {
    event.stopPropagation();
    dragging = item;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', item.id);
  },
  onDragEnd: () => {
    dragging = null;
  },
});

export const useDropZone = (accepts: (item: Drag_Item) => boolean, onDrop: (item: Drag_Item) => void) => {
  const [over, setOver] = useState(false);
  const fits = () => Boolean(dragging && accepts(dragging));

  const handlers = {
    onDragOver: (event: DragEvent) => {
      if (!fits()) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = 'move';
      if (!over) setOver(true);
    },
    onDragLeave: (event: DragEvent) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      setOver(false);
    },
    onDrop: (event: DragEvent) => {
      setOver(false);
      if (!dragging || !fits()) return;
      event.preventDefault();
      event.stopPropagation();
      const item = dragging;
      dragging = null;
      onDrop(item);
    },
  };

  return { over, handlers };
};
