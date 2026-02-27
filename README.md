# Website đăng ký địa điểm trải nghiệm môn học

Website MVP cho học sinh đăng ký 1 trong 4 địa điểm trải nghiệm.

## Tính năng

- Đăng nhập bằng Gmail (Google OAuth).
- Mỗi tài khoản học sinh chỉ đăng ký 1 lần trong đợt mở.
- Mỗi địa điểm có chỉ tiêu do admin nhập.
- Học sinh khai báo bắt buộc: Họ tên, Lớp (10.1-10.8, 11.1-11.8, 12.1-12.8).
- Gửi email xác nhận kết quả về Gmail học sinh.
- Trang admin tạo/đóng đợt đăng ký và xuất Excel kết quả.
- Đăng ký chỉ hợp lệ trong thời gian bắt đầu/kết thúc của đợt.

## Công nghệ

- Node.js + Express + EJS
- PostgreSQL
- Passport Google OAuth 2.0
- Nodemailer
- ExcelJS

## Chạy local

1. Cài dependency:

```bash
npm install
```

2. Tạo file `.env` từ `.env.example` và điền biến môi trường.

3. Chạy server:

```bash
npm run dev
```

Kiểm tra đủ biến môi trường trước khi public:

```bash
npm run preflight
```

4. Mở:

- Trang chủ: http://localhost:3000
- Trang admin: http://localhost:3000/admin (email phải nằm trong `ADMIN_EMAILS`)

## Tạo dữ liệu test nhanh

Sau khi đã cấu hình `.env` và DB:

```bash
npm run seed:quick
```

Lệnh này sẽ reset dữ liệu nghiệp vụ và tạo 1 đợt đăng ký active gồm 4 địa điểm mặc định.

Tuỳ biến bằng tham số:

```bash
npm run seed:campaign -- --name "Đợt trải nghiệm tháng 3" --capacity1 50 --capacity2 45 --capacity3 40 --capacity4 35
```

## Thiết lập Google OAuth

1. Vào Google Cloud Console -> OAuth consent screen.
2. Tạo OAuth Client ID (Web application).
3. Authorized redirect URI:
	- local: `http://localhost:3000/auth/google/callback`
	- production: `https://your-domain/auth/google/callback`
4. Điền `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`.

## Thiết lập gửi email Gmail

1. Bật xác thực 2 lớp cho Gmail gửi.
2. Tạo App Password.
3. Điền `SMTP_USER` (gmail) + `SMTP_PASS` (app password).

## Public nhanh (Render)

1. Push code lên GitHub.
2. Cách nhanh nhất: dùng Blueprint `render.yaml` trong repo để tạo cả Web Service + Postgres.
3. Trên Render: New -> Blueprint -> chọn repo này -> Apply.
4. Điền các biến còn thiếu: `ADMIN_EMAILS`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, SMTP.
	- Có thể copy từ file mẫu `.env.render.example`.
5. Cập nhật Google OAuth callback URL thành:
	- `https://<ten-app>.onrender.com/auth/google/callback`
6. Render sẽ kiểm tra sống qua `GET /healthz`.

## Deploy bằng Docker (tuỳ chọn)

Repo đã có `Dockerfile` và `.dockerignore`.

```bash
docker build -t dangkidiadiem .
docker run --env-file .env -p 3000:3000 dangkidiadiem
```

Sau khi deploy xong, học sinh có thể đăng ký ngay.

## Go-live nhanh

Xem checklist chi tiết tại `GO_LIVE_CHECKLIST.md` để cấu hình Google OAuth + Gmail SMTP + Render đúng ngay lần đầu.