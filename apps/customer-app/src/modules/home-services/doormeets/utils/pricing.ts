/* eslint-disable */
// @ts-nocheck -- a screen file of Doormeets as it is there; its data comes from ../bridge
// Arithmetic only (+ - * / and brackets), for admin price formulas
export const evaluate = (expression: string): number => {
  const tokens = expression.match(/\d+(\.\d+)?|[+\-*/()]/g) ?? [];
  let i = 0;
  const primary = (): number => {
    const t = tokens[i++];
    if (t === '(') {
      const v = sum();
      i++;
      return v;
    }
    if (t === '-') return -primary();
    if (t === '+') return primary();
    return Number(t);
  };
  const product = (): number => {
    let v = primary();
    while (tokens[i] === '*' || tokens[i] === '/') v = tokens[i++] === '*' ? v * primary() : v / primary();
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? v + product() : v - product();
    return v;
  };
  const result = sum();
  return i >= tokens.length ? result : NaN;
};

type Rule = { ruleType?: string; formulaString?: string; fieldName?: string; operator?: string; value?: unknown; priceModifierType?: string; modifierValue?: number };

export const applyPricingRules = (basePrice: number, rules: Rule[], answers: Record<string, unknown>): number => {
  if (!rules.length) return basePrice;
  let price = basePrice;
  const formula = rules.find(r => r.ruleType === 'formula')?.formulaString;
  if (formula) {
    let text = formula;
    const vars: Record<string, unknown> = { basePrice, ...answers };
    Object.keys(vars).forEach(key => {
      text = text.replace(new RegExp(`\\b${key}\\b`, 'g'), String(parseFloat(String(vars[key])) || 0));
    });
    const value = evaluate(text.replace(/[^0-9\s+\-*/().]/g, ''));
    if (!Number.isNaN(value)) price = value;
  }
  rules.filter(r => r.ruleType === 'conditional').forEach(rule => {
    const answer = answers[rule.fieldName ?? ''];
    if (answer === undefined) return;
    const match =
      rule.operator === 'equals' ? String(answer).toLowerCase() === String(rule.value).toLowerCase()
      : rule.operator === 'greater_than' ? parseFloat(String(answer)) > parseFloat(String(rule.value))
      : rule.operator === 'less_than' ? parseFloat(String(answer)) < parseFloat(String(rule.value))
      : false;
    if (!match) return;
    if (rule.priceModifierType === 'add') price += rule.modifierValue ?? 0;
    else if (rule.priceModifierType === 'multiply') price *= rule.modifierValue ?? 1;
    else if (rule.priceModifierType === 'fixed') price = rule.modifierValue ?? price;
  });
  return Math.max(0, price);
};
