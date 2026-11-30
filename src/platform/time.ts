export const tehranDay = (timestamp: number): string =>
  new Date(timestamp).toLocaleDateString("en-CA", { timeZone: "Asia/Tehran" });

const persianDigits = "۰۱۲۳۴۵۶۷۸۹";
export const toPersianDigits = (value: number): string =>
  String(value).replace(/\d/g, digit => persianDigits[Number(digit)]);
