# Kết quả load test luồng đặt hàng và thanh toán

Đo ngày 2026-12-17 bằng `order-flow.js` (cách chạy ở [README.md](README.md)).
Mỗi mức tải chạy trên database mới seed và server mới bật.

## Môi trường

| | |
|---|---|
| Máy | Laptop Windows 11, Intel i5-12450H (12 luồng), RAM 16 GB |
| Commerce | 1 tiến trình Node 24.18, bản build `dist/`, `NODE_ENV=development` |
| Database | PostgreSQL 16.15 trong Docker Desktop (WSL2), `max_connections` 100 |
| Pool `pg` | Mặc định của thư viện: tối đa 10 kết nối, không timeout |
| Dịch vụ ngoài | Hãng ship `mock`, cổng thanh toán `mock`. Không SQS, không realtime (outbox chỉ ghi log). Redis local có bật. |
| k6 | v2.3.0, chạy **trên cùng máy** với server |
| Kịch bản | Tăng dần 30s lên `VUS`, giữ 60s, giảm 10s. Nghỉ 1s giữa hai bước. Mỗi vòng là một khách mới đi đủ 7 bước. |

Đây là con số tương đối để so các mức tải với nhau và tìm chỗ nghẽn, không phải
sức chịu tải của môi trường thật. Server, database và k6 tranh CPU của cùng một
máy, và không có độ trễ mạng.

## Tổng hợp

| VUs | Request | RPS | Lỗi HTTP | p50 | p95 | p99 | Hành trình xong | Hành trình/s | Hỏng |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 50 | 3,852 | 34.6 | 0.00% | 64 ms | 239 ms | 431 ms | 543 | 4.9 | 0 |
| 200 | 9,354 | 81.9 | 0.00% | 643 ms | 2,225 ms | 3,186 ms | 1,329 | 11.6 | 0 |
| 500 | 12,854 | 105.6 | 0.00% | 2,115 ms | 5,890 ms | 8,053 ms | 1,829 | 15.0 | 0 |

Sau mức 500 VU, database có đúng 1,829 đơn `CONFIRMED`, 1,829 payment `PAID` và
1,829 comment, khớp với số hành trình k6 báo xong.

## Theo từng bước (ms)

| Bước | 50 VU p50 / p95 | 200 VU p50 / p95 | 500 VU p50 / p95 |
|---|---:|---:|---:|
| comment | 36 / 198 | 1,125 / 2,992 | 4,255 / 7,981 |
| draft | 70 / 248 | 404 / 1,155 | 1,526 / 3,905 |
| open | 54 / 191 | 674 / 1,435 | 1,554 / 3,450 |
| quote | 28 / 113 | 224 / 1,059 | 1,312 / 2,792 |
| confirm | 110 / 269 | 1,173 / 2,258 | 3,030 / 6,185 |
| checkout | 41 / 206 | 818 / 3,070 | 4,219 / 7,428 |
| ipn | 90 / 313 | 683 / 1,614 | 1,723 / 4,109 |

## Nhận xét

1. **Không có lỗi ở cả ba mức, nhưng throughput chững lại từ 200 VU.**
   - Từ 200 lên 500 VU, số VU tăng 2.5 lần mà RPS chỉ tăng 29% (81.9 lên
     105.6), còn p95 tăng từ 2.2 s lên 5.9 s.
   - Request không bị từ chối mà phải xếp hàng chờ.

2. **Pool kết nối Postgres là chỗ nghẽn chính.**
   - Ở cả ba mức, `pg_stat_activity` (lấy mẫu mỗi 2 s) luôn thấy đủ 10 kết
     nối mở. Số kết nối đang chạy cao nhất là 6 ở 50 VU và 9 ở 200 và 500 VU.
   - Postgres còn dư rất nhiều: `max_connections` là 100.
   - Pool lấy mặc định của thư viện và hiện không chỉnh được qua env.
   - Task đã có: **SCRUM-61**, đã bổ sung số đo này vào đó.

3. **Comment và checkout chậm nhất vì mượn kết nối nhiều lần.**
   - `POST /livestreams/:id/comments` chạy 3 truy vấn rời: tra user của JWT,
     tra livestream, insert comment.
   - Checkout tra đơn theo token, tra payment, rồi mở kết nối khác để cập nhật.
   - Khi pool đã đầy, mỗi lần mượn lại phải xếp hàng. Ở 500 VU, p50 của hai
     bước này khoảng 4.2 s, so với 1.5 s của draft (chỉ dùng một transaction).
   - Follow-up: **SCRUM-69**.

4. **Outbox xả chậm hơn tốc độ sinh sự kiện.**
   - `PublishOutboxJob` gửi tối đa 100 sự kiện mỗi 2 s, tức khoảng 50 sự
     kiện/s. Mỗi hành trình sinh khoảng 5 sự kiện (9,145 sự kiện cho 1,829
     hành trình).
   - Ở 500 VU hệ thống sinh khoảng 75 sự kiện/s, nên ngay sau khi bài chạy xong
     vẫn còn 7,146 sự kiện `PENDING`, sự kiện cũ nhất đã chờ gần 2 phút. Từ 200 VU
     (khoảng 58 sự kiện/s) đã vượt mức trần này.
   - Trong bài test outbox chỉ ghi log. Khi có `REALTIME_EVENTS_URL` thì mỗi sự
     kiện là một request HTTP, nên trần thật còn thấp hơn.
   - Follow-up: **SCRUM-68**.

5. **Ghi chú nhỏ.**
   - Mỗi comment ghi 3 dòng log ra stdout (`TRACE-COMMENT-IN`,
     `TRACE-SQS-PUSH`, `SqsService`), có cả nội dung comment.
   - Ở mức này, log chưa phải chỗ nghẽn: khoảng 1 MB cho cả bài 500 VU.

## Chưa đo

- Khi có nhiều instance API cùng chạy (xem SCRUM-67).
- Với cổng thanh toán và hãng ship sandbox thật: bài này cố ý không gọi ra ngoài.
- Với pool lớn hơn: cần SCRUM-61 xong trước. Chạy lại `k6 run -e VUS=500` để so.
