require('dotenv').config();

const required = [
  'DATABASE_URL',
  'SESSION_SECRET',
  'ADMIN_EMAILS',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_CALLBACK_URL',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_FROM',
];

const missing = required.filter((key) => {
  const value = process.env[key];
  return !value || !String(value).trim();
});

if (missing.length > 0) {
  console.error('❌ Thiếu biến môi trường:');
  missing.forEach((key) => console.error(`- ${key}`));
  process.exit(1);
}

const callback = process.env.GOOGLE_CALLBACK_URL;
if (!/\/auth\/google\/callback\/?$/.test(callback)) {
  console.error('❌ GOOGLE_CALLBACK_URL phải kết thúc bằng /auth/google/callback');
  process.exit(1);
}

if (!process.env.ADMIN_EMAILS.includes('@')) {
  console.error('❌ ADMIN_EMAILS chưa hợp lệ. Ví dụ: admin1@gmail.com,admin2@gmail.com');
  process.exit(1);
}

console.log('✅ Preflight thành công. Có thể deploy/public.');
