import { IsArray } from 'class-validator';

export class SaveStructureDto {
  @IsArray()
  nodes: unknown[];

  @IsArray()
  edges: unknown[];
}
