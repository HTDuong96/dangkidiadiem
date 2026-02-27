require('dotenv').config();

const express = require('express');
const path = require('path');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const passport = require('passport');
const helmet = require('helmet');
const morgan = require('morgan');
const ExcelJS = require('exceljs');

const { setupPassport } = require('./config/passport');
const { pool, ensureSchema } = require('./db');
const { requireAuth, requireAdmin } = require('./middleware/auth');
const { CLASS_OPTIONS, isValidClass } = require('./utils/classes');
const { sendRegistrationEmail } = require('./utils/mailer');

const app = express();
const PORT = process.env.PORT || 3000;

setupPassport();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(helmet({ contentSecurityPolicy: false }));
app.use(morgan('dev'));
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

app.use(
	session({
		store: new pgSession({
			pool,
			tableName: 'session',
			createTableIfMissing: true,
		}),
		secret: process.env.SESSION_SECRET || 'change-me',
		resave: false,
		saveUninitialized: false,
		cookie: {
			maxAge: 1000 * 60 * 60 * 8,
			secure: process.env.NODE_ENV === 'production',
		},
	})
);

app.use(passport.initialize());
app.use(passport.session());

app.use((req, res, next) => {
	res.locals.user = req.user || null;
	res.locals.flash = req.session.flash || null;
	delete req.session.flash;
	next();
});

function setFlash(req, type, message) {
	req.session.flash = { type, message };
}

function randomCode() {
	return `DGK-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

function getCampaignAvailability(campaign) {
	if (!campaign || !campaign.is_active) {
		return { isOpen: false, reason: 'Hiện chưa có đợt đăng ký mở.' };
	}

	const now = new Date();
	const startsAt = campaign.starts_at ? new Date(campaign.starts_at) : null;
	const endsAt = campaign.ends_at ? new Date(campaign.ends_at) : null;

	if (startsAt && now < startsAt) {
		return {
			isOpen: false,
			reason: `Đợt đăng ký sẽ mở lúc ${startsAt.toLocaleString('vi-VN')}.`,
		};
	}

	if (endsAt && now > endsAt) {
		return {
			isOpen: false,
			reason: `Đợt đăng ký đã kết thúc lúc ${endsAt.toLocaleString('vi-VN')}.`,
		};
	}

	return { isOpen: true, reason: null };
}

async function getOrCreateStudent(email, displayName) {
	const existing = await pool.query('SELECT * FROM students WHERE email = $1', [email]);
	if (existing.rowCount > 0) {
		return existing.rows[0];
	}

	const created = await pool.query(
		'INSERT INTO students(email, full_name) VALUES ($1, $2) RETURNING *',
		[email, displayName || null]
	);
	return created.rows[0];
}

async function getActiveCampaign() {
	const campaign = await pool.query(
		'SELECT * FROM campaigns WHERE is_active = TRUE ORDER BY id DESC LIMIT 1'
	);

	if (campaign.rowCount === 0) {
		return { campaign: null, places: [] };
	}

	const campaignRow = campaign.rows[0];
	const places = await pool.query(
		'SELECT * FROM places WHERE campaign_id = $1 ORDER BY position ASC',
		[campaignRow.id]
	);
	return { campaign: campaignRow, places: places.rows };
}

app.get('/', async (req, res) => {
	const { campaign } = await getActiveCampaign();
	const isAdmin = req.user
		? (process.env.ADMIN_EMAILS || '')
				.split(',')
				.map((item) => item.trim().toLowerCase())
				.includes(req.user.email.toLowerCase())
		: false;

	return res.render('index', {
		campaign,
		isAuthenticated: !!req.user,
		isAdmin,
	});
});

app.get('/healthz', (_req, res) => {
	return res.status(200).json({ ok: true });
});

app.get(
	'/auth/google',
	passport.authenticate('google', {
		scope: ['profile', 'email'],
		prompt: 'select_account',
	})
);

app.get(
	'/auth/google/callback',
	passport.authenticate('google', { failureRedirect: '/' }),
	(_req, res) => res.redirect('/student')
);

app.post('/logout', (req, res, next) => {
	req.logout((err) => {
		if (err) {
			return next(err);
		}

		req.session.destroy(() => {
			res.redirect('/');
		});
	});
});

app.get('/student', requireAuth, async (req, res) => {
	const student = await getOrCreateStudent(req.user.email, req.user.displayName);
	const { campaign, places } = await getActiveCampaign();
	const availability = getCampaignAvailability(campaign);

	let registration = null;
	if (campaign) {
		const reg = await pool.query(
			`SELECT r.*, p.name as place_name
			 FROM registrations r
			 JOIN places p ON p.id = r.place_id
			 WHERE r.campaign_id = $1 AND r.student_id = $2
			 LIMIT 1`,
			[campaign.id, student.id]
		);
		registration = reg.rowCount > 0 ? reg.rows[0] : null;
	}

	return res.render('student', {
		campaign,
		campaignAvailability: availability,
		places,
		student,
		registration,
		classOptions: CLASS_OPTIONS,
	});
});

app.post('/student/profile', requireAuth, async (req, res) => {
	const fullName = (req.body.full_name || '').trim();
	const className = (req.body.class_name || '').trim();

	if (!fullName) {
		setFlash(req, 'error', 'Họ tên là bắt buộc.');
		return res.redirect('/student');
	}
	if (!isValidClass(className)) {
		setFlash(req, 'error', 'Lớp không hợp lệ.');
		return res.redirect('/student');
	}

	await pool.query(
		`INSERT INTO students(email, full_name, class_name)
		 VALUES ($1, $2, $3)
		 ON CONFLICT(email)
		 DO UPDATE SET full_name = EXCLUDED.full_name, class_name = EXCLUDED.class_name, updated_at = NOW()`,
		[req.user.email.toLowerCase(), fullName, className]
	);

	setFlash(req, 'success', 'Đã cập nhật thông tin học sinh.');
	return res.redirect('/student');
});

app.post('/student/register', requireAuth, async (req, res) => {
	const placeId = Number(req.body.place_id);
	if (!placeId) {
		setFlash(req, 'error', 'Vui lòng chọn địa điểm hợp lệ.');
		return res.redirect('/student');
	}

	const student = await getOrCreateStudent(req.user.email, req.user.displayName);
	if (!student.full_name || !student.class_name || !isValidClass(student.class_name)) {
		setFlash(req, 'error', 'Vui lòng cập nhật đầy đủ Họ tên và Lớp trước khi đăng ký.');
		return res.redirect('/student');
	}

	const { campaign } = await getActiveCampaign();
	if (!campaign) {
		setFlash(req, 'error', 'Hiện chưa có đợt đăng ký mở.');
		return res.redirect('/student');
	}

	const availability = getCampaignAvailability(campaign);
	if (!availability.isOpen) {
		setFlash(req, 'error', availability.reason || 'Đợt đăng ký hiện chưa mở.');
		return res.redirect('/student');
	}

	const client = await pool.connect();
	let registrationId;
	let placeName;
	const confirmationCode = randomCode();
	try {
		await client.query('BEGIN');

		const existed = await client.query(
			'SELECT id FROM registrations WHERE campaign_id = $1 AND student_id = $2 FOR UPDATE',
			[campaign.id, student.id]
		);
		if (existed.rowCount > 0) {
			throw new Error('ALREADY_REGISTERED');
		}

		const selectedPlace = await client.query(
			`UPDATE places
			 SET remaining_seats = remaining_seats - 1
			 WHERE id = $1 AND campaign_id = $2 AND remaining_seats > 0
			 RETURNING id, name`,
			[placeId, campaign.id]
		);
		if (selectedPlace.rowCount === 0) {
			throw new Error('NO_SEAT');
		}
		placeName = selectedPlace.rows[0].name;

		const insertReg = await client.query(
			`INSERT INTO registrations(campaign_id, student_id, place_id, full_name_snapshot, class_name_snapshot, confirmation_code)
			 VALUES ($1, $2, $3, $4, $5, $6)
			 RETURNING id`,
			[
				campaign.id,
				student.id,
				selectedPlace.rows[0].id,
				student.full_name,
				student.class_name,
				confirmationCode,
			]
		);
		registrationId = insertReg.rows[0].id;

		await client.query('COMMIT');
	} catch (error) {
		await client.query('ROLLBACK');
		if (error.message === 'ALREADY_REGISTERED') {
			setFlash(req, 'error', 'Bạn đã đăng ký rồi, mỗi tài khoản chỉ đăng ký 1 lần.');
		} else if (error.message === 'NO_SEAT') {
			setFlash(req, 'error', 'Địa điểm đã hết chỗ hoặc không hợp lệ.');
		} else {
			setFlash(req, 'error', 'Có lỗi khi đăng ký, vui lòng thử lại.');
		}
		return res.redirect('/student');
	} finally {
		client.release();
	}

	try {
		await sendRegistrationEmail({
			to: student.email,
			fullName: student.full_name,
			className: student.class_name,
			placeName,
			campaignName: campaign.name,
			confirmationCode,
		});

		await pool.query(
			'INSERT INTO email_logs(registration_id, recipient_email, status) VALUES ($1, $2, $3)',
			[registrationId, student.email, 'sent']
		);
	} catch (error) {
		await pool.query(
			'INSERT INTO email_logs(registration_id, recipient_email, status, error_message) VALUES ($1, $2, $3, $4)',
			[registrationId, student.email, 'failed', error.message]
		);
	}

	setFlash(req, 'success', 'Đăng ký thành công. Kết quả đã được gửi về email của bạn.');
	return res.redirect('/student');
});

app.get('/admin', requireAdmin, async (req, res) => {
	const { campaign, places } = await getActiveCampaign();

	const registrations = campaign
		? (
				await pool.query(
					`SELECT r.created_at, r.confirmation_code, r.full_name_snapshot, r.class_name_snapshot,
									s.email, p.name as place_name
					 FROM registrations r
					 JOIN students s ON s.id = r.student_id
					 JOIN places p ON p.id = r.place_id
					 WHERE r.campaign_id = $1
					 ORDER BY r.created_at ASC`,
					[campaign.id]
				)
			).rows
		: [];

	return res.render('admin', {
		campaign,
		places,
		registrations,
	});
});

app.post('/admin/campaign', requireAdmin, async (req, res) => {
	const campaignName = (req.body.campaign_name || '').trim();
	const startsAt = req.body.starts_at ? new Date(req.body.starts_at) : null;
	const endsAt = req.body.ends_at ? new Date(req.body.ends_at) : null;

	const places = [1, 2, 3, 4].map((position) => ({
		position,
		name: (req.body[`place_name_${position}`] || '').trim(),
		capacity: Number(req.body[`capacity_${position}`]),
	}));

	if (!campaignName) {
		setFlash(req, 'error', 'Tên đợt đăng ký là bắt buộc.');
		return res.redirect('/admin');
	}

	for (const place of places) {
		if (!place.name || Number.isNaN(place.capacity) || place.capacity < 0) {
			setFlash(req, 'error', 'Vui lòng nhập đủ 4 địa điểm và số chỗ hợp lệ.');
			return res.redirect('/admin');
		}
	}

	const client = await pool.connect();
	try {
		await client.query('BEGIN');
		await client.query('UPDATE campaigns SET is_active = FALSE WHERE is_active = TRUE');
		const createdCampaign = await client.query(
			`INSERT INTO campaigns(name, starts_at, ends_at, is_active)
			 VALUES ($1, $2, $3, TRUE)
			 RETURNING id`,
			[campaignName, startsAt, endsAt]
		);

		for (const place of places) {
			await client.query(
				`INSERT INTO places(campaign_id, position, name, capacity, remaining_seats)
				 VALUES ($1, $2, $3, $4, $4)`,
				[createdCampaign.rows[0].id, place.position, place.name, place.capacity]
			);
		}

		await client.query('COMMIT');
		setFlash(req, 'success', 'Đã tạo đợt đăng ký mới và mở cho học sinh.');
	} catch (error) {
		await client.query('ROLLBACK');
		setFlash(req, 'error', 'Không tạo được đợt đăng ký mới.');
	} finally {
		client.release();
	}

	return res.redirect('/admin');
});

app.post('/admin/campaign/close', requireAdmin, async (req, res) => {
	await pool.query('UPDATE campaigns SET is_active = FALSE WHERE is_active = TRUE');
	setFlash(req, 'success', 'Đã đóng đợt đăng ký hiện tại.');
	return res.redirect('/admin');
});

app.get('/admin/export.xlsx', requireAdmin, async (req, res) => {
	const { campaign, places } = await getActiveCampaign();
	if (!campaign) {
		return res.status(400).send('Không có đợt đăng ký đang mở để xuất Excel.');
	}

	const rows = (
		await pool.query(
			`SELECT r.created_at, r.confirmation_code, r.full_name_snapshot, r.class_name_snapshot,
							s.email, p.name as place_name
			 FROM registrations r
			 JOIN students s ON s.id = r.student_id
			 JOIN places p ON p.id = r.place_id
			 WHERE r.campaign_id = $1
			 ORDER BY r.created_at ASC`,
			[campaign.id]
		)
	).rows;

	const workbook = new ExcelJS.Workbook();
	const detail = workbook.addWorksheet('Danh sach');
	detail.columns = [
		{ header: 'Họ tên', key: 'full_name', width: 25 },
		{ header: 'Lớp', key: 'class_name', width: 10 },
		{ header: 'Email', key: 'email', width: 30 },
		{ header: 'Địa điểm', key: 'place', width: 25 },
		{ header: 'Mã xác nhận', key: 'code', width: 15 },
		{ header: 'Thời gian đăng ký', key: 'time', width: 22 },
	];

	rows.forEach((item) => {
		detail.addRow({
			full_name: item.full_name_snapshot,
			class_name: item.class_name_snapshot,
			email: item.email,
			place: item.place_name,
			code: item.confirmation_code,
			time: new Date(item.created_at).toLocaleString('vi-VN'),
		});
	});

	const summary = workbook.addWorksheet('Tong hop');
	summary.columns = [
		{ header: 'Địa điểm', key: 'name', width: 30 },
		{ header: 'Chỉ tiêu', key: 'capacity', width: 10 },
		{ header: 'Đã đăng ký', key: 'registered', width: 12 },
		{ header: 'Còn lại', key: 'remaining', width: 10 },
	];

	places.forEach((item) => {
		summary.addRow({
			name: item.name,
			capacity: item.capacity,
			registered: item.capacity - item.remaining_seats,
			remaining: item.remaining_seats,
		});
	});

	res.setHeader(
		'Content-Disposition',
		`attachment; filename="dang-ky-${campaign.id}.xlsx"`
	);
	res.setHeader(
		'Content-Type',
		'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
	);

	await workbook.xlsx.write(res);
	return res.end();
});

app.use((err, _req, res, _next) => {
	console.error(err);
	return res.status(500).render('message', {
		title: 'Lỗi hệ thống',
		message: 'Có lỗi xảy ra, vui lòng thử lại sau.',
		user: null,
	});
});

async function start() {
	await ensureSchema();
	app.listen(PORT, () => {
		console.log(`Server is running at http://localhost:${PORT}`);
	});
}

start().catch((error) => {
	console.error('Failed to start app:', error);
	process.exit(1);
});
