import { Injectable, PipeTransform } from '@nestjs/common';

/** 20 anos: chega para o "tudo" de qualquer período (a página do bem-estar pede o dobro). */
const MAX_PERIOD_DAYS = 7300;

/**
 * O período `days` das páginas da Saúde, limitado: um número enorme dava uma
 * data inválida e erro 500. Negativo fica 0 (todo o histórico).
 */
@Injectable()
export class PeriodDaysPipe implements PipeTransform<number, number> {
  transform(value: number): number {
    return Math.min(Math.max(value, 0), MAX_PERIOD_DAYS);
  }
}
