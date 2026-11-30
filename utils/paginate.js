// ?page=1&limit=20 -> { limit, offset, page }; javob: { items, total, page, pages }
exports.pageParams = (req, def = 20) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || def, 1), 200);
  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  return { limit, offset: (page - 1) * limit, page };
};

exports.pageResult = ({ rows, count }, { limit, page }) => ({
  items: rows, total: count, page, pages: Math.max(Math.ceil(count / limit), 1),
});

// ?sort=createdAt&order=asc — faqat ruxsat etilgan maydonlar
exports.sortParam = (req, allowed, def = [['createdAt', 'DESC']]) => {
  const field = req.query.sort;
  if (!allowed.includes(field)) return def;
  return [[field, String(req.query.order).toLowerCase() === 'asc' ? 'ASC' : 'DESC']];
};
