const { Op } = require('sequelize');
const pick = require('./pick');
const audit = require('./audit');
const { httpError } = require('./http');

/**
 * Oddiy CRUD controller yaratuvchi
 * opts: { name, fields, include, order, search: [maydonlar], where(req) }
 */
module.exports = (Model, opts) => {
  const { name, fields, include, order = [['createdAt', 'DESC']], search = [] } = opts;
  const baseWhere = (req) => (opts.where ? opts.where(req) : {});

  const find = async (req) => {
    const item = await Model.findOne({ where: { id: req.params.id, ...baseWhere(req) }, include });
    if (!item) throw httpError(404, `${name} topilmadi`);
    return item;
  };

  return {
    list: async (req, res) => {
      const where = { ...baseWhere(req) };
      if (req.query.q && search.length) where[Op.or] = search.map((f) => ({ [f]: { [Op.iLike]: `%${req.query.q}%` } }));
      res.json(await Model.findAll({ where, include, order }));
    },
    getOne: async (req, res) => res.json(await find(req)),
    create: async (req, res) => {
      const item = await Model.create({ ...pick(req.body, fields), ...(opts.extra ? opts.extra(req) : {}) });
      audit(req, 'create', Model.name, item.id, { title: item.title || item.name });
      res.status(201).json(item);
    },
    update: async (req, res) => {
      const item = await find(req);
      await item.update(pick(req.body, fields));
      audit(req, 'update', Model.name, item.id);
      res.json(item);
    },
    remove: async (req, res) => {
      const item = await find(req);
      await item.destroy();
      audit(req, 'delete', Model.name, item.id, { title: item.title || item.name });
      res.json({ message: 'O‘chirildi' });
    },
    find,
  };
};
