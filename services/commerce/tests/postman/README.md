# API test (Postman + newman)

Có hai collection, chạy riêng và báo cáo riêng:

| Collection | Module | Số ca |
|---|---|---|
| `commerce-orders-payments-shipping` | Đơn hàng, thanh toán, vận chuyển | 28 |
| `commerce-other-members` | Đăng nhập (NguyenThuyTram), sản phẩm và kho (NguyenDucTinh), livestream và bình luận (Nguyen0362) | 46 |

Tên trong bảng là người viết module. AI Worker không có API HTTP nên không có
collection; phần đó kiểm bằng pytest.

Bộ test hộp đen gọi HTTP thật vào một server commerce **đang chạy**. Nó kiểm
status code, body, mã lỗi `{error, message}`, header và thời gian phản hồi, như
cách frontend, cổng thanh toán hay hãng ship nhìn thấy API.

Khác integration test (`tests/integration`, dùng supertest): integration dựng
app ngay trong tiến trình test, còn bộ này bắn qua mạng tới server đã khởi động
thật. Server đó có cấu hình môi trường thật, migration chạy lúc khởi động và
middleware thật.

## Chạy

```sh
cd services/commerce
npm run test:api                 # cả hai bộ
npm run test:api -- --mine       # chỉ đơn hàng, thanh toán, vận chuyển
npm run test:api -- --others     # chỉ module của các thành viên khác
```

Lệnh này tự làm mọi bước rồi tự dọn:

1. Bật một server commerce **riêng** ở cổng 8200, trỏ vào `commerce_test_db`.
   Server này không đụng server dev 8000/3000 và không ghi vào `commerce_db`.
2. Chỉ dùng mock cho ship và thanh toán: khoá GHN, GoShip, AWS và AI để trống,
   nên không gọi ra ngoài.
3. Seed dữ liệu nền (`npm run seed:api-test`):
   - một SKU còn hàng và một SKU hết hàng;
   - một phiên live đang LIVE;
   - ghi tất cả vào `.fixture.postman_environment.json`.
4. Chạy newman. Kết quả ra màn hình, kèm `results/junit.xml` (để CI đọc) và
   `results/newman.json`; bộ thứ hai ghi `junit-others.xml`, `newman-others.json`.
5. Tắt server, kể cả khi có test đỏ.

Cần có: Docker đang chạy `liveorder-postgres`, `commerce_test_db` đã migrate
(xem CLAUDE.md), và newman (`npm i -g newman`). Nếu chưa cài newman, script tự
tải tạm qua `npx`.

**Không chạy cùng lúc với `npm test`.** Vitest xoá sạch (TRUNCATE)
`commerce_test_db` khi chạy xong, nên sẽ xoá mất dữ liệu nền giữa chừng.

Chạy lại bao nhiêu lần cũng được. Mỗi lần seed dữ liệu mới, và mỗi request tạo
đơn dùng một khách mới với một `Idempotency-Key` mới.

## Mở bằng Postman (giao diện)

1. Bật server test và để cửa sổ đó mở: `npm run serve:api`
2. Import hai file `*.postman_collection.json` và file
   `.fixture.postman_environment.json` vừa sinh ra.
3. Chọn environment đó, rồi bấm **Run collection** cho từng bộ.

`local.postman_environment.json` là mẫu, liệt kê các biến cần có. Các id để
trống, vì chúng do bước seed sinh ra. Hai khoá ký trong file là khoá sandbox
mặc định của cổng mock và hãng mock, không phải bí mật thật.

## Test case: đơn hàng, thanh toán, vận chuyển

Mọi request còn được kiểm thêm hai điều chung (đặt ở mức collection): phản hồi
là JSON, và thời gian phản hồi dưới 3 giây.

| ID | Trường hợp | Kỳ vọng |
|---|---|---|
| TC-API-01 | Tạo đơn nháp hợp lệ | 201, có `id`, `orderCode`, `confirmToken`; `DRAFT`; tiền = giá SKU |
| TC-API-02 | Gửi lại cùng `Idempotency-Key` | 201, **cùng** `id`, không tạo đơn mới |
| TC-API-03 | Thiếu `Idempotency-Key` | 400 `BadRequest` |
| TC-API-04 | Số lượng 101 (vượt biên trên) | 400 `ValidationError`, `details[0].path = lines[0].quantity` |
| TC-API-05 | Số lượng 0 (dưới biên dưới) | 400 `ValidationError` |
| TC-API-06 | Số lượng 100 (đúng biên trên) | 201 |
| TC-API-07 | SKU hết hàng | 409 `OutOfStock` |
| TC-API-08 | Khách mở link xác nhận | 200, đúng đơn, chuyển `PENDING_CONFIRMATION` |
| TC-API-09 | Token xác nhận bịa | 404 `OrderNotFound` |
| TC-API-10 | Báo giá vận chuyển | 200, có phương án, chỉ hãng `mock` |
| TC-API-11 | Xác nhận với phí ship đã đổi | 409 `ShippingQuoteChanged`, trả lại phí đúng |
| TC-API-12 | Xác nhận với hãng không có | 422 `ShippingOptionUnavailable` |
| TC-API-13 | Xác nhận hợp lệ | 200 `AWAITING_PAYMENT`, tổng = giá + phí ship |
| TC-API-14 | Tạo link thanh toán cổng mock | 201, `provider = mock`, link mang `txnRef` và mã đơn |
| TC-API-15 | IPN chữ ký sai | `INVALID_SIGNATURE` |
| TC-API-16 | Đơn sau IPN giả | vẫn `AWAITING_PAYMENT` |
| TC-API-17 | IPN sửa số tiền (ký đúng) | `INVALID_AMOUNT` |
| TC-API-18 | IPN hợp lệ | `SUCCESS` |
| TC-API-19 | Cổng gửi lại cùng IPN | `ALREADY_CONFIRMED` |
| TC-API-20 | Trạng thái thanh toán | `PAID`, `paidAmount` = tiền đơn (không cộng hai lần) |
| TC-API-21 | Tạo vận đơn | 201 `CREATED`, hãng `mock`, có mã vận đơn |
| TC-API-22 | Vận đơn cân nặng 0 | 400 |
| TC-API-23 | Webhook không chữ ký | 401 `WEBHOOK_UNAUTHORIZED` |
| TC-API-24 | Webhook hãng không tồn tại | 404 `UNKNOWN_CARRIER` |
| TC-API-25 | Webhook hợp lệ (đã lấy hàng) | 200 `APPLIED`, `PICKED_UP` |
| TC-API-26 | Hãng gửi lại cùng webhook | 200 `NO_CHANGE` |
| TC-API-27 | Khách tra cứu vận đơn công khai | 200, trạng thái mới nhất, **che** SĐT và tên người nhận |
| TC-API-28 | Tra cứu bằng token bịa | 404 `TRACKING_NOT_FOUND` |

Hai chỗ cần biết khi đọc kết quả:

- IPN trả **HTTP 200** cả khi từ chối (TC-API-15, TC-API-17). Đó là quy ước với
  cổng thanh toán: trả mã khác 200 thì cổng gửi lại mãi. Kết quả thật nằm ở
  trường `result`, và TC-API-16 kiểm lại rằng đơn không bị đổi trạng thái.
- Lỗi validation trả chi tiết trong trường `details`, không phải `issues`.

## Test case: module của các thành viên khác

| ID | Trường hợp | Kỳ vọng |
|---|---|---|
| TC-NHOM-01 | Đăng ký hợp lệ | 201, có access_token và refresh_token |
| TC-NHOM-02 | Đăng ký trùng email | 409, có thông báo lỗi |
| TC-NHOM-03 | Đăng ký mật khẩu 7 ký tự (dưới biên) | 400, có thông báo lỗi |
| TC-NHOM-04 | Đăng ký tự chọn role admin | 400, không cho khách tự chọn role |
| TC-NHOM-05 | Đăng nhập đúng | 200, có token |
| TC-NHOM-06 | Đăng nhập sai mật khẩu | 401, có thông báo lỗi |
| TC-NHOM-07 | Làm mới phiên bằng refresh token | 200, cấp refresh token mới |
| TC-NHOM-08 | Refresh token bịa | 401, có thông báo lỗi |
| TC-NHOM-09 | Xem danh sách user khi chưa đăng nhập | 401 |
| TC-NHOM-10 | Khách thường xem danh sách user | 403, chỉ admin được xem |
| TC-NHOM-11 | Danh mục sản phẩm (dùng chung) | 200, data là mảng |
| TC-NHOM-12 | Thiếu X-Shop-Id | 400 BadRequest |
| TC-NHOM-13 | Tạo sản phẩm có 1 SKU | 201, đúng mã, giá SKU 150000 |
| TC-NHOM-14 | Tạo sản phẩm trùng mã | 409 trùng mã |
| TC-NHOM-15 | Tạo sản phẩm thiếu mã | 400 ValidationError |
| TC-NHOM-16 | Tạo sản phẩm giá âm | 400 ValidationError |
| TC-NHOM-17 | Tìm sản phẩm theo mã | 200, tìm thấy đúng sản phẩm |
| TC-NHOM-18 | Shop khác xem sản phẩm | 404, không thấy hàng của shop khác |
| TC-NHOM-19 | Sửa tên sản phẩm | 200, tên mới |
| TC-NHOM-20 | Tồn kho của SKU vừa tạo | 200, tồn 20 |
| TC-NHOM-21 | Trừ kho 5 | 200, tồn còn 15 |
| TC-NHOM-22 | Trừ quá số tồn | 409 InsufficientStock |
| TC-NHOM-23 | Tồn sau lần trừ bị từ chối | 200, tồn vẫn 15 |
| TC-NHOM-24 | Điều chỉnh với delta = 0 | 400 ValidationError |
| TC-NHOM-25 | Gửi cả delta và newQuantity | 400 ValidationError |
| TC-NHOM-26 | SKU không tồn tại | 404 NotFound |
| TC-NHOM-27 | Thiếu X-Shop-Id | 400 |
| TC-NHOM-28 | Tạo phiên live | 201, trạng thái draft |
| TC-NHOM-29 | Thiếu X-Merchant-Id | 400 BadRequest |
| TC-NHOM-30 | Tiêu đề 255 ký tự (đúng biên) | 201, giữ đủ 255 ký tự |
| TC-NHOM-31 | Tiêu đề 256 ký tự (vượt biên) | 400 ValidationError |
| TC-NHOM-32 | Phiên không tồn tại | 404 NotFoundError |
| TC-NHOM-33 | Shop khác sửa phiên live | 403 ForbiddenError |
| TC-NHOM-34 | Gắn sản phẩm vào phiên | 201 |
| TC-NHOM-35 | Gắn trùng sản phẩm | 409, không gắn hai lần |
| TC-NHOM-36 | Bình luận khi phiên chưa live | 400, phiên chưa phát |
| TC-NHOM-37 | Bắt đầu live | 200, trạng thái live |
| TC-NHOM-38 | Mở phiên live thứ hai cùng shop | 409 MerchantAlreadyLiveError |
| TC-NHOM-39 | Bình luận khi chưa đăng nhập | 401 |
| TC-NHOM-40 | Bình luận hợp lệ | 201, đúng nội dung |
| TC-NHOM-41 | Khách mạo danh role host | 403 Forbidden |
| TC-NHOM-42 | Đọc bình luận của phiên | 200, có bình luận vừa gửi |
| TC-NHOM-43 | Xoá phiên đang live | 400, không xoá được khi đang phát |
| TC-NHOM-44 | Kết thúc live | 200, trạng thái ended |
| TC-NHOM-45 | Mở lại phiên đã kết thúc | 400 InvalidStateTransition |
| TC-NHOM-46 | Lưu trữ sản phẩm (dọn dữ liệu) | 200, trạng thái archived |

## Ghép request

Request sau dùng giá trị mà request trước lưu vào **collection variables**:
`confirmToken`, `orderId`, `txnRef`, `amount`, `trackingCode`, `trackingToken`…
Vì vậy phải chạy theo đúng thứ tự trong collection.

Chữ ký được tính trong Pre-request Script bằng `CryptoJS.HmacSHA256`, giống hệt
cách cổng mock và hãng mock ký:

- IPN thanh toán ký chuỗi `txnRef|amount|providerTxnId|resultCode`.
- Webhook vận chuyển ký chính thân gói tin JSON, gửi qua header `x-mock-signature`.
