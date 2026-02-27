require('dotenv').config();

const { pool } = require('../src/db');

async function run() {
  await pool.query('TRUNCATE TABLE email_logs, registrations, places, campaigns, students RESTART IDENTITY CASCADE');
  console.log('✅ Đã reset dữ liệu nghiệp vụ (students/campaigns/places/registrations/email_logs).');
}

run()
  .catch((error) => {
    console.error('❌ Reset DB thất bại:', error.message);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
