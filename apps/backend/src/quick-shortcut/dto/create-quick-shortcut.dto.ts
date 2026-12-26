import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { QuickShortcutKind } from 'src/generated/prisma/client/client';
import {
  QUICK_SHORTCUT_ICONS,
  QUICK_SHORTCUT_KINDS,
} from '../quick-shortcut.constants';

export class CreateQuickShortcutDto {
  @IsIn([...QUICK_SHORTCUT_KINDS])
  kind!: QuickShortcutKind;

  /** Sem nome (ou vazio), a app dá-o pelo tipo. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  label?: string | null;

  @IsIn([...QUICK_SHORTCUT_ICONS])
  icon!: string;

  /**
   * O que o atalho regista: INTAKE `{ presetId | itemId, quantity? }`, WATER
   * `{ ml }`; WEIGHT e MOOD não levam nada (o valor pede-se ao tocar).
   */
  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;
}
