import { MerchantOrderList } from "@/features/orders/merchant-order-list";
export const metadata = { title: "Đơn hàng livestream" };

/**
 * `?livestreamId=` đến từ nút "Xem đơn hàng" ở trang chi tiết phiên:
 * khi có thì chỉ hiện đơn của đúng phiên đó.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ livestreamId?: string | string[] }>;
}) {
  const { livestreamId } = await searchParams;
  const sessionId = typeof livestreamId === "string" && livestreamId ? livestreamId : undefined;
  // `key` theo phiên: chuyển từ phiên này sang phiên khác (hay về "tất
  // cả") thì bộ lọc, trang đang xem… làm mới, không mang theo của phiên cũ.
  return <MerchantOrderList key={sessionId ?? "all"} livestreamId={sessionId} />;
}
