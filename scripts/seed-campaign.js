require('dotenv').config();

const { pool } = require('../src/db');

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    if (current.startsWith('--')) {
      const key = current.slice(2);
      const value = argv[index + 1];
      args[key] = value;
      index += 1;
    }
  }
  return args;
}

function defaultPlaces() {
  return [
    { name: 'Xưởng STEM', capacity: 40 },
    { name: 'Phòng thí nghiệm Hóa', capacity: 40 },
    { name: 'Studio Truyền thông', capacity: 40 },
    { name: 'Khu thực hành Tin học', capacity: 40 },
  ];
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  const campaignName = args.name || 'Đợt đăng ký trải nghiệm';

  const startsAt = args.startsAt ? new Date(args.startsAt) : new Date(Date.now() - 5 * 60 * 1000);
  const endsAt = args.endsAt ? new Date(args.endsAt) : new Date(Date.now() + 24 * 60 * 60 * 1000);

  const places = defaultPlaces().map((item, idx) => {
    const capacityArg = Number(args[`capacity${idx + 1}`]);
    return {
      name: args[`place${idx + 1}`] || item.name,
      capacity: Number.isNaN(capacityArg) ? item.capacity : capacityArg,
    };
  });

  if (places.some((item) => item.capacity < 0)) {
    throw new Error('Sức chứa phải >= 0.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE campaigns SET is_active = FALSE WHERE is_active = TRUE');

    const created = await client.query(
      `INSERT INTO campaigns(name, starts_at, ends_at, is_active)
       VALUES ($1, $2, $3, TRUE)
       RETURNING id`,
      [campaignName, startsAt, endsAt]
    );

    const campaignId = created.rows[0].id;

    for (let i = 0; i < places.length; i += 1) {
      const place = places[i];
      await client.query(
        `INSERT INTO places(campaign_id, position, name, capacity, remaining_seats)
         VALUES ($1, $2, $3, $4, $4)`,
        [campaignId, i + 1, place.name, place.capacity]
      );
    }

    await client.query('COMMIT');
    console.log(`✅ Đã seed campaign #${campaignId}: ${campaignName}`);
    places.forEach((item, index) => {
      console.log(`   ${index + 1}. ${item.name} (${item.capacity} chỗ)`);
    });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

run()
  .catch((error) => {
    console.error('❌ Seed campaign thất bại:', error.message);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
