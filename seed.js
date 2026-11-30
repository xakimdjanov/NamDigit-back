const { User, Program } = require('./models');

const PROGRAMS = [
  { slug: 'digital-academy', name: 'Digital Academy', short: 'Dasturlash, web development, Python, raqamli savodxonlik', icon: 'Code2', color: '#0A84FF' },
  { slug: 'ai-academy', name: 'AI Academy', short: 'AI vositalari, prompt engineering, AI bilan ishlash va xavfsizlik', icon: 'Sparkles', color: '#5E5CE6' },
  { slug: 'school-tech-clubs', name: 'School Tech Clubs', short: 'Maktablardagi IT klublar va o‘quvchi jamoalari', icon: 'Users', color: '#30B0C7' },
  { slug: 'young-developers', name: 'Young Developers', short: 'Sayt, bot, mobil ilova va boshqa loyihalar', icon: 'Rocket', color: '#FF9500' },
  { slug: 'it-challenge', name: 'Namangan IT Challenge', short: 'Hackathon, musobaqa va maktablararo tanlovlar', icon: 'Trophy', color: '#FF2D55' },
  { slug: 'future-tech-careers', name: 'Future Tech Careers', short: 'IT kasblari, kompaniyalar va universitetlar bilan tanishuv', icon: 'Briefcase', color: '#34C759' },
];

module.exports = async () => {
  if (!(await Program.count())) {
    await Program.bulkCreate(PROGRAMS.map((p, i) => ({ ...p, order: i + 1 })));
    console.log('📚 6 ta dastur yo‘nalishi qo‘shildi');
  }
  const { SUPERADMIN_EMAIL: email, SUPERADMIN_PASSWORD: password } = process.env;
  if (!email || !password) return console.log('⚠️  SUPERADMIN_EMAIL/PASSWORD berilmagan');
  if (await User.findOne({ where: { role: 'superadmin' } })) return;
  await User.create({
    firstName: 'Super', lastName: 'Admin', email: email.toLowerCase(), password, role: 'superadmin',
    status: 'active', isVerified: true, emailVerified: true,
  });
  console.log(`👑 Super admin yaratildi: ${email}`);
};
