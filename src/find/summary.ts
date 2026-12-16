type Translate = (en: string, ru: string) => string;
const captions: Record<string, [string, string]> = {
  count: ["Row count", "Число строк"],
  countcolumn: ["Count non-empty values", "Число непустых значений"],
  distinctcount: ["Count unique values", "Число уникальных значений"],
  sum: ["Sum", "Сумма"],
  avg: ["Average", "Среднее"],
  min: ["Minimum", "Минимум"],
  max: ["Maximum", "Максимум"],
  day: ["Day", "День"],
  week: ["Week", "Неделя"],
  month: ["Month", "Месяц"],
  quarter: ["Quarter", "Квартал"],
  year: ["Year", "Год"],
  "fiscal-period": ["Fiscal period", "Финансовый период"],
  "fiscal-year": ["Fiscal year", "Финансовый год"],
};
export const calculationName = (fn: string, t: Translate) =>
  captions[fn] ? t(...captions[fn]) : fn;
export const dateName = calculationName;
