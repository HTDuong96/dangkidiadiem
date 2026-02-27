# Go-live checklist (triển khai thật)

## 1) Chuẩn bị Google OAuth

1. Vào Google Cloud Console.
2. Tạo project (hoặc dùng project sẵn có).
3. OAuth consent screen:
   - Chọn External.
   - Điền app name, support email.
   - Thêm test users nếu app chưa publish.
4. Tạo Credentials -> OAuth Client ID -> Web application.
5. Authorized redirect URI:
   - Local: `http://localhost:3000/auth/google/callback`
   - Production: `https://<ten-app>.onrender.com/auth/google/callback`
6. Lưu lại:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`

## 2) Chuẩn bị Gmail gửi mail kết quả

1. Dùng tài khoản Gmail để gửi mail tự động.
2. Bật 2-Step Verification cho tài khoản đó.
3. Tạo App Password trong Google Account Security.
4. Dùng thông số:
   - `SMTP_HOST=smtp.gmail.com`
   - `SMTP_PORT=587`
   - `SMTP_SECURE=false`
   - `SMTP_USER=<gmail_gui_mail>`
   - `SMTP_PASS=<app_password>`
   - `SMTP_FROM=<gmail_gui_mail>`

## 3) Cấu hình Render

1. Render -> New -> Blueprint -> chọn repo.
2. Apply file `render.yaml`.
3. Mở service -> Environment -> điền các biến còn thiếu:
   - `ADMIN_EMAILS`
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `GOOGLE_CALLBACK_URL`
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
4. `GOOGLE_CALLBACK_URL` phải trùng đúng domain Render của app.
5. Có thể copy danh sách biến từ `.env.render.example`.
6. Deploy lại service.

## 4) Kiểm tra trước khi mở cho học sinh

0. (Tuỳ chọn) Tạo dữ liệu test nhanh:

```bash
npm run seed:quick
```

1. Chạy local preflight:

```bash
npm run preflight
```

2. Kiểm tra URL production:
   - `https://<ten-app>.onrender.com/healthz` trả về `{ "ok": true }`
3. Login bằng 1 Gmail test.
4. Tạo campaign với 4 địa điểm từ tài khoản admin.
5. Đăng ký test 1 học sinh và xác nhận:
   - Đăng ký thành công đúng 1 lần.
   - Nhận được email xác nhận.
   - Admin xuất được file Excel.

## 5) Lỗi thường gặp

- Lỗi `redirect_uri_mismatch`: callback URL trong Google Console không trùng `GOOGLE_CALLBACK_URL`.
- Login không vào admin: email không nằm trong `ADMIN_EMAILS`.
- Đăng ký xong không có mail: sai SMTP hoặc chưa dùng App Password.
- Render chạy nhưng lỗi DB: kiểm tra `DATABASE_URL` và `DB_SSL=true`.
