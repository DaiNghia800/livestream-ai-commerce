# Kịch bản demo Project 1 (2027-01-05)

Bản nháp 2027-01-01, chưa chạy thử trên staging. Chạy trọn 3 lần rồi sửa lại theo thực tế.

## Trước giờ demo 30 phút
- [ ] `https://rylmt4pnyk.execute-api.ap-southeast-1.amazonaws.com/health` trả `status: ok`.
- [ ] Đăng nhập sẵn hai trình duyệt: người bán và khách.
- [ ] Phiên live có sản phẩm mã `A12`, còn hàng, đủ màu và size dùng trong câu thử.
- [ ] Gửi một comment thật và thấy đơn nháp.
- [ ] Hai DLQ trống.
- [ ] Credit AWS còn đủ.
- [ ] Video dự phòng mở sẵn trên máy, không cần mạng.

## Luồng chính
1. Người bán mở phiên live (`/admin/livestream/<id>/studio`).
2. Khách vào xem (`/live/<id>`).
3. Khách lần lượt gõ bốn câu trong bảng dưới.
4. Khách mở link xác nhận (`/confirm/<token>`), nhập địa chỉ, xác nhận đơn.
5. Thanh toán bằng cổng mock. Nói rõ đây là cổng giả lập.
6. Người bán thấy đơn ở `/admin/orders`.

## Bốn câu thử
Cột "Chỉ regex" là kết quả chạy offline ngày 2027-01-01. Cột "Cần thấy" là kỳ vọng khi AI bật, chưa kiểm trên staging.

| Câu | Chỉ regex | Cần thấy khi AI bật | Điều muốn cho thấy |
|---|---|---|---|
| `Chốt A12 2 cái` | `purchase_candidate` | Đơn nháp, nguồn `regex` | Câu rõ thì không tốn lượt AI |
| `cho mình A12 2 cái nha` | `needs_clarification` (`uncertain_intent`) | Đơn nháp, nguồn `gemini` | Gemini đọc được câu regex không chắc |
| `Chốt A12 đỏ hoặc đen 2 cái` | `needs_clarification` (`ambiguous_color`) | Hỏi lại khách, không có đơn | Mơ hồ thì không đoán |
| `A12 còn size M không?` | `no_purchase` (`question`) | Không có đơn | Câu hỏi không phải lệnh mua |

Nếu sản phẩm bắt buộc chọn màu hoặc size, thêm chúng vào hai câu đầu, ví dụ `mình lấy 2 cái A12 màu đen size M`.

Hai câu cần AI nên gửi cách nhau hơn 8 giây. Gửi dồn sẽ chạm giới hạn lượt gọi và phải chờ thử lại.

## Khi có sự cố
| Hiện tượng | Xử lý |
|---|---|
| Gemini lỗi hoặc hết lượt | Nói về ADR-01: khách được hỏi lại, không có đơn sai. Tiếp tục bằng câu regex |
| Đơn không hiện sau 1 phút | Chuyển sang video dự phòng, không sửa lỗi trước hội đồng |
| Mất mạng hoặc staging chết | Video dự phòng |
| Tên miền mới lỗi | Dùng URL Amplify cũ |

## Không đưa vào demo
- Trang `/admin` tổng quan: còn số liệu giả (issue #113), trừ khi đã sửa.
- Cổng thanh toán thật: dự án chỉ dùng mock và sandbox.

## Câu hỏi hay gặp
- **Tải tăng 10 lần thì sao?** Nhánh Gemini nghẽn trước, khoảng 15 lượt/phút. Comment regex hiểu được vẫn chạy. SQS giữ phần dồn lại. Chi tiết: [PROJECT1.md](PROJECT1.md) mục 9.1.
- **Rate limit của AI đi qua queue thế nào?** Gặp giới hạn thì worker trả message về SQS, chờ 10 giây rồi 15 giây. Lần giao thứ 3 vẫn hết lượt thì hỏi lại khách.
- **AI sai thì có ra đơn sai không?** AI chỉ được dùng mã, số lượng, màu, size có bằng chứng trong comment. Commerce kiểm lại SKU, giá, tồn kho. Khách còn phải xác nhận.
- **Sao không dùng Kubernetes?** ADR-05 trong [ARCHITECTURE.md](../00-overview/ARCHITECTURE.md).
- **Một comment bị xử lý hai lần thì sao?** SQS giao ít nhất một lần, nên Commerce chống trùng theo `event_id`.
