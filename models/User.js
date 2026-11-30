const { DataTypes } = require('sequelize');
const bcrypt = require('bcryptjs');
const sequelize = require('../config/db');

const ROLES = ['superadmin', 'mentor', 'coordinator', 'student'];
const STATUSES = ['active', 'pending', 'rejected', 'blocked'];

const User = sequelize.define('User', {
  firstName: { type: DataTypes.STRING, allowNull: false },
  lastName: { type: DataTypes.STRING, allowNull: false },
  fullName: {
    type: DataTypes.VIRTUAL(DataTypes.STRING, ['firstName', 'lastName']),
    get() { return `${this.getDataValue('firstName') || ''} ${this.getDataValue('lastName') || ''}`.trim(); },
  },
  email: { type: DataTypes.STRING, unique: true, validate: { isEmail: true } },
  phone: { type: DataTypes.STRING, unique: true },
  password: { type: DataTypes.STRING, allowNull: false },
  role: { type: DataTypes.STRING, allowNull: false, defaultValue: 'student', validate: { isIn: [ROLES] } },
  // pending — koordinator arizasi yoki o'quvchi tasdiqlashni kutmoqda
  status: { type: DataTypes.STRING, allowNull: false, defaultValue: 'active', validate: { isIn: [STATUSES] } },
  rejectReason: DataTypes.TEXT,

  // Ro'yxatdan o'tishda admin tanlagan usul (email/telegram) bilan tasdiqlangan
  isVerified: { type: DataTypes.BOOLEAN, defaultValue: false },
  emailVerified: { type: DataTypes.BOOLEAN, defaultValue: false },
  phoneVerified: { type: DataTypes.BOOLEAN, defaultValue: false },
  telegramId: { type: DataTypes.STRING, unique: true },

  // O'quvchi profili
  birthDate: DataTypes.DATEONLY,
  grade: DataTypes.INTEGER,
  level: { type: DataTypes.STRING, validate: { isIn: [['beginner', 'intermediate', 'advanced']] } },
  parentName: DataTypes.STRING,
  parentPhone: DataTypes.STRING,
  parentConsent: { type: DataTypes.BOOLEAN, defaultValue: false },
  clubMember: { type: DataTypes.BOOLEAN, defaultValue: false },
  isLeader: { type: DataTypes.BOOLEAN, defaultValue: false },

  // Koordinator / mentor profili
  position: DataTypes.STRING,
  specialty: DataTypes.STRING,
  experience: DataTypes.STRING,
  bio: DataTypes.TEXT,
  avatar: DataTypes.STRING,

  // Xavfsizlik
  failedLogins: { type: DataTypes.INTEGER, defaultValue: 0 },
  lockedUntil: DataTypes.DATE,
  lastLoginAt: DataTypes.DATE,
}, {
  defaultScope: { attributes: { exclude: ['password'] } },
  scopes: { withPassword: { attributes: { include: ['password'] } } },
  indexes: [{ fields: ['role'] }, { fields: ['schoolId'] }],
});

User.beforeSave(async (user) => {
  if (user.changed('password')) user.password = await bcrypt.hash(user.password, 10);
});

User.prototype.checkPassword = function (plain) {
  return bcrypt.compare(String(plain || ''), this.getDataValue('password') || '');
};

User.prototype.toJSON = function () {
  const values = { ...this.get({ plain: true }) };
  delete values.password;
  return values;
};

User.ROLES = ROLES;
User.STATUSES = STATUSES;
User.STAFF = ['superadmin', 'mentor', 'coordinator'];
User.PUBLIC_ATTRS = ['id', 'fullName', 'role', 'position', 'specialty', 'avatar'];
User.BRIEF = ['id', 'fullName', 'role', 'email', 'phone', 'grade', 'schoolId'];
module.exports = User;
