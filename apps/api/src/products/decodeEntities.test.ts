import { describe, it, expect } from 'vitest';
import { decodeHtmlEntities } from './decodeEntities';

describe('decodeHtmlEntities', () => {
  it('декодирует именованные сущности из товарных названий', () => {
    expect(decodeHtmlEntities('Cooper&amp;Hunter кассетный CHML-IC24RK')).toBe('Cooper&Hunter кассетный CHML-IC24RK');
    expect(decodeHtmlEntities('Модель &quot;Люкс&quot;')).toBe('Модель "Люкс"');
    expect(decodeHtmlEntities('Тепло&amp;Тихо')).toBe('Тепло&Тихо');
  });

  it('декодирует десятичные и hex числовые коды', () => {
    expect(decodeHtmlEntities('CHML&#8209;IC24RK')).toBe('CHML\u2011IC24RK');
    expect(decodeHtmlEntities('R&#x2011;32')).toBe('R\u201132');
    expect(decodeHtmlEntities('Гарантия &#039;5 лет&#039;')).toBe("Гарантия '5 лет'");
  });

  it('раскрывает двойное экранирование', () => {
    expect(decodeHtmlEntities('&amp;lt;')).toBe('<');
    expect(decodeHtmlEntities('A &amp;amp; B')).toBe('A & B');
  });

  it('не трогает «&» вне сущностей и некорректные формы', () => {
    expect(decodeHtmlEntities('A & B')).toBe('A & B');
    expect(decodeHtmlEntities('&amp без точки с запятой')).toBe('&amp без точки с запятой');
    expect(decodeHtmlEntities('&unknownentity;')).toBe('&unknownentity;');
  });

  it('недопустимые коды остаются как есть', () => {
    expect(decodeHtmlEntities('&#0;')).toBe('&#0;');
    expect(decodeHtmlEntities('&#999999999;')).toBe('&#999999999;');
  });

  it('строка без амперсанда возвращается как есть', () => {
    expect(decodeHtmlEntities('Просто название')).toBe('Просто название');
    expect(decodeHtmlEntities('')).toBe('');
  });
});
