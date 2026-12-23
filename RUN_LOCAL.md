# 🚀 Chạy Livestream AI Commerce Local

## 1️⃣ Chuẩn bị (lần đầu)

```bash
# Terminal - Clone repo (nếu chưa có)
git clone https://github.com/DaiNghia800/livestream-ai-commerce.git
cd livestream-ai-commerce
```

## 2️⃣ Cài dependencies

```bash
# Commerce backend
cd services/commerce
npm ci

# Frontend
cd ../../apps/web
npm ci

# AI Worker (Python)
cd ../../services/ai-worker
pip install -r requirements.txt
```

## 3️⃣ Setup environment

```bash
# Copy template
cp .env.example .env

# Sau khi copy, sửa DATABASE_URL trong .env trỏ về commerce_db
# (database do infra/postgres/init.sql tạo; .env.example hiện vẫn ghi liveorder):
# - DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commerce_db
# Các giá trị mặc định khác:
# - NEXT_PUBLIC_COMMERCE_API_URL=http://localhost:8000
# - NEXT_PUBLIC_DEFAULT_MERCHANT_ID=a0000000-0000-0000-0000-000000000001
```

## 4️⃣ Start toàn bộ hệ thống

### Windows PowerShell:
```powershell
scripts/start-local-dev.bat
```

Hoặc chạy trực tiếp:
```powershell
powershell -ExecutionPolicy Bypass -File scripts/start-local-dev.ps1
```

### macOS/Linux:
```bash
# Chưa có script bash, chạy manual:

# Terminal 1: Database
docker compose up -d
docker compose logs -f postgres

# Terminal 2: Backend (chờ DB healthy)
cd services/commerce
npm run dev

# Terminal 3: Frontend (chờ backend :8000 sẵn sàng)
cd apps/web
npm run dev
```

## 5️⃣ Truy cập dịch vụ

Khi tất cả xanh, truy cập:

| Dịch vụ | URL | Ghi chú |
|---------|-----|--------|
| 🛍️ Web (Customer) | http://localhost:3000 | Chọn sản phẩm, đặt hàng |
| 👨‍💼 Web (Merchant) | http://localhost:3000/shop/orders | Xem đơn hàng |
| 🔌 API | http://localhost:8000/api | Commerce backend |
| 🗄️ pgAdmin | http://localhost:5050 | Database GUI (admin/admin) |

## 6️⃣ Test AI Worker (Local)

```bash
cd services/ai-worker

# Offline demo (không gọi Gemini)
python -X utf8 -B read_example.py --offline

# Run pytest (số test pass/skip hiện tại: xem kết quả CI)
python -B -m pytest tests -q

# Test với tệp fixture cụ thể
python -X utf8 -B read_example.py --offline --file examples/needs-clarification.json
```

## 7️⃣ Kiểm tra Order Flow

```bash
# Terminal - Chạy smoke test (tạo đơn hàng)
cd services/commerce
npm run smoke

# Hoặc manual test:
# 1. Truy cập http://localhost:3000
# 2. Chọn sản phẩm (VD: A12)
# 3. Nhập bình luận "Chốt A12 2 cái"
# 4. Kiểm tra xem order được tạo không
# 5. Vào http://localhost:3000/shop/orders xem chi tiết
```

## 8️⃣ Troubleshoot

### Docker không chạy
```
Error: docker: command not found
→ Cài Docker Desktop từ https://www.docker.com/products/docker-desktop
```

### Port 8000 / 3000 đang dùng
```bash
# Kill process cũ
lsof -ti:8000 | xargs kill -9
lsof -ti:3000 | xargs kill -9
```

### Database connection error
```bash
# Check container running
docker ps

# View logs
docker compose logs postgres

# Reset database (⚠️ mất dữ liệu)
docker compose down -v
docker compose up -d
```

### Commerce migration fail
```bash
# Chạy migration manual
cd services/commerce
npm run migrate
```

## 9️⃣ Deploy lên AWS Lambda (sau)

Khi local test xong:
```bash
# Build Lambda ZIP
cd services/ai-worker
python -X utf8 -B scripts/build_lambda_zip.py --output /tmp/ai-worker.zip

# Upload lên AWS Lambda
# (Em tự upload trong AWS Console)
```

---

**Ghi chú:**
- 🟢 Mọi service xanh = sẵn sàng test
- 🟡 Nếu Commerce chậm lần đầu = đang chạy migration
- 🔵 AI Worker: chỉ cần test offline (Gemini lúc deploy lên Lambda)
