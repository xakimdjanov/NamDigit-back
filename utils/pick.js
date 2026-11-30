// Faqat ruxsat etilgan maydonlarni oladi, '' -> null
module.exports = (obj = {}, keys) =>
  Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k] === '' ? null : obj[k]]));
