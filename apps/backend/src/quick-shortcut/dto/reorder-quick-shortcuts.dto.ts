import { ArrayMaxSize, IsArray, IsUUID } from 'class-validator';
import { MAX_QUICK_SHORTCUTS } from '../quick-shortcut.constants';

export class ReorderQuickShortcutsDto {
  /** Todos os atalhos dele, pela ordem nova. */
  @IsArray()
  @ArrayMaxSize(MAX_QUICK_SHORTCUTS)
  @IsUUID('all', { each: true })
  ids!: string[];
}
