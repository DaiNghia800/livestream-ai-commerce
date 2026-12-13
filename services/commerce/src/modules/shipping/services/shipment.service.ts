/**
 * Tạo và huỷ vận đơn.
 *
 * ── ĐIỂM QUAN TRỌNG NHẤT CỦA FILE NÀY ──
 *
 * Lời gọi sang hãng vận chuyển nằm NGOÀI transaction, và dòng vận đơn
 * được ghi + COMMIT trước khi gọi.
 *
 * Nếu để lời gọi mạng bên trong transaction thì có hai cách hỏng, cả
 * hai đều tệ:
 *
 *   - Hãng trả lời chậm 10 giây: transaction giữ khoá dòng đơn suốt
 *     ngần ấy thời gian, và một phiên live đẩy 50 đơn là nghẽn cứng.
 *   - Hãng tạo đơn THÀNH CÔNG rồi transaction rollback vì một lỗi
 *     khác: bên hãng có một vận đơn mà bên ta không biết, shipper vẫn
 *     tới lấy hàng, không ai đối soát được.
 *
 * Đổi lại, có một cửa sổ ngắn vận đơn nằm ở REQUESTED mà chưa biết
 * kết quả. Job quét `REQUESTED` quá hạn sẽ hỏi lại hãng bằng
 * `client_order_code` — đó là lý do mã đó phải duy nhất toàn hệ thống.
 */

import crypto from "crypto";
import type { Pool } from "pg";
import {
  CarrierRejectedError,
  canAdvance,
  type ShippingAddress,
  type ShippingCarrier,
} from "../carriers/index.js";
import { config } from "../../../config.js";
import { getCarrier } from "../carriers/index.js";
import {
  AddressNotNormalizedError,
  CannotCancelShipmentError,
  CodNotAllowedError,
  GhnHeavyShipmentNotSupportedError,
  InvalidManualShipmentStatusError,
  InvalidSimulationStepError,
  OrderNotReadyForShipmentError,
  ShipmentAlreadyExistsError,
  ShipmentNotFoundError,
} from "../errors/shipping.errors.js";
import {
  advanceStatus,
  findOrderForShipment,
  findShipmentById,
  findShipmentParties,
  insertEvent,
  insertShipmentRequested,
  listEvents,
  listShipments,
  markOrderProcessing,
  markOrderReadyForReshipment,
  markShipmentCancelled,
  markShipmentCreated,
  markShipmentRejected,
  markShipmentUncertain,
  setTrackingToken,
  type ShipmentFilter,
  type Shipment,
} from "../repositories/shipment.repository.js";
import { applyMajorCheckpoint } from "./apply-shipment-status.js";
import {
  SIMULATED_LEGS,
  buildPayload,
  authHeaders,
  simulationEnabled,
} from "./simulate-carrier.service.js";
import { ShippingWebhookService } from "./shipping-webhook.service.js";

/**
 * Link theo dõi sống bao nhiêu ngày kể từ lúc tạo vận đơn.
 *
 * Để sống mãi nghĩa là một cái link chuyển tiếp nhầm sẽ lộ thông tin
 * khách vĩnh viễn. 30 ngày đủ cho cả giao chậm lẫn khiếu nại.
 */
const TRACKING_TTL_DAYS = 30;

export interface CreateShipmentInput {
  orderId: string;
  carrier?: string;
  serviceCode?: string | null;
  weightGram: number;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  /** Khai giá hàng hoá để hãng bồi thường khi vỡ hoặc mất. */
  insuranceValue?: string | null;
  note?: string | null;
}

export class ShipmentService {
  constructor(private readonly pool: Pool) {}

  async createShipment(input: CreateShipmentInput): Promise<Shipment> {
    // Hãng khách đã chọn lúc xác nhận là mặc định; shop vẫn ghi đè
    // được khi hộp thoại nêu rõ, nhưng phần chênh phí là của shop.
    // Phải đọc đơn mới biết, nên hãng được chốt bên trong giao dịch.
    let carrier: ShippingCarrier;
    let serviceCode: string | null = input.serviceCode ?? null;

    // Chặn sớm trước khi chạm database khi đã biết chắc sẽ đi GHN (shop
    // nêu hãng, hoặc hãng mặc định là GHN). Kiểm tra lại bên trong giao
    // dịch vì hãng cuối cùng có thể là hãng khách đã chọn.
    const expectedCarrier = getCarrier(input.carrier ?? undefined);
    if (
      expectedCarrier.name === "ghn" &&
      (input.weightGram >= 20000 || Number(serviceCode) === 5)
    ) {
      throw new GhnHeavyShipmentNotSupportedError();
    }

    // ── Giai đoạn 1: kiểm tra và đặt chỗ, rồi COMMIT ────────────────
    const client = await this.pool.connect();
    let shipmentId: string;
    let clientOrderCode: string;
    let codAmount: string;
    let address: ShippingAddress;
    let orderCode: string;
    let items: Array<{ name: string; quantity: number; price: string }>;

    try {
      await client.query("BEGIN");

      const order = await findOrderForShipment(client, input.orderId);
      if (!order) {
        throw new ShipmentNotFoundError(input.orderId);
      }

      carrier = getCarrier(input.carrier ?? order.shippingCarrier ?? undefined);
      if (!input.carrier && !input.serviceCode && order.shippingCarrier === carrier.name) {
        serviceCode = order.shippingServiceCode;
      }

      // GHN service 5 requires weight and dimensions for every item.
      // The shipment form only collects dimensions for the whole parcel.
      if (
        carrier.name === "ghn" &&
        (input.weightGram >= 20000 || Number(serviceCode) === 5)
      ) {
        throw new GhnHeavyShipmentNotSupportedError();
      }

      // Chỉ đơn đã xác nhận mới được đẩy đi. Đơn nháp thì khách còn có
      // thể huỷ, đơn hết hạn thì tồn đã trả về kho.
      if (order.status !== "CONFIRMED") {
        throw new OrderNotReadyForShipmentError(order.orderCode, order.status);
      }

      if (!order.address || !order.address.normalizedAt) {
        throw new AddressNotNormalizedError(
          order.orderCode,
          order.address ? "chưa chuẩn hoá" : "chưa có địa chỉ giao"
        );
      }

      // Số bưu tá phải thu = tổng đơn trừ phần đã thu được.
      //
      // Đặt bằng tổng tiền cho đơn đã trả VNPay là THU CỦA KHÁCH LẦN
      // THỨ HAI. Đây là lỗi tiền bạc, không phải lỗi hiển thị.
      const stillToCollect = Math.max(
        0,
        Number(order.totalAmount) - Number(order.paidAmount)
      );
      codAmount = String(stillToCollect);

      if (stillToCollect > 0 && order.codBlocked) {
        throw new CodNotAllowedError(order.orderCode);
      }

      // Mã của ta gửi sang hãng. Có phần ngẫu nhiên vì một đơn có thể
      // sinh nhiều vận đơn (giao hụt rồi hoàn, tạo lại), mà hãng
      // không nhận trùng mã.
      clientOrderCode = `${order.orderCode}-${crypto
        .randomBytes(3)
        .toString("hex")}`;

      const id = await insertShipmentRequested(client, {
        orderId: order.id,
        carrier: carrier.name,
        serviceCode,
        clientOrderCode,
        codAmount,
        weightGram: input.weightGram,
        lengthCm: input.lengthCm ?? null,
        widthCm: input.widthCm ?? null,
        heightCm: input.heightCm ?? null,
        insuranceValue: input.insuranceValue ?? "0",
        note: input.note ?? null,
      });

      // null = chỉ mục duy nhất một phần đã chặn. Đơn này đang có vận
      // đơn sống rồi.
      if (!id) {
        throw new ShipmentAlreadyExistsError(order.orderCode);
      }

      shipmentId = id;
      orderCode = order.orderCode;
      address = {
        recipientName: order.address.recipientName,
        recipientPhone: order.address.recipientPhone,
        provinceName: order.address.provinceName,
        districtName: order.address.districtName,
        wardName: order.address.wardName,
        streetLine: order.address.streetLine,
        isNewFormat: order.address.isNewFormat,
      };
      items = order.items.map((i) => ({
        name: i.name,
        quantity: i.quantity,
        price: i.unitPrice,
      }));

      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }

    // ── Giai đoạn 2: gọi hãng, KHÔNG giữ transaction nào ────────────
    let result: Awaited<ReturnType<typeof carrier.createShipment>>;
    try {
      result = await carrier.createShipment({
        to: address,
        weightGram: input.weightGram,
        lengthCm: input.lengthCm ?? null,
        widthCm: input.widthCm ?? null,
        heightCm: input.heightCm ?? null,
        codAmount,
        insuranceValue: input.insuranceValue ?? "0",
        serviceCode,
        clientOrderCode,
        orderCode,
        note: input.note ?? null,
        items,
      });
    } catch (err) {
      if (err instanceof CarrierRejectedError) {
        // Hãng xác nhận từ chối: an toàn để giải phóng đơn.
        await this.recordRejection(shipmentId, err.reason);
        throw err;
      }
      // Mất mạng/timeout không chứng minh hãng chưa tạo đơn. Giữ
      // REQUESTED để job hỏi bằng client_order_code, tránh tạo đôi.
      const pending = await this.pool.connect();
      try {
        await markShipmentUncertain(
          pending,
          shipmentId,
          "Mất kết nối khi tạo vận đơn. Đang xác minh với hãng; không tạo lại."
        );
      } finally {
        pending.release();
      }
      return this.getShipment(shipmentId);
    }

    // ── Giai đoạn 3: lưu kết quả ────────────────────────────────────
    const client2 = await this.pool.connect();
    try {
      await client2.query("BEGIN");

      // Khoá dòng đơn hàng TRƯỚC khi chạm vào vận đơn. Cú bấm đúp: request
      // thua đang giữ FOR UPDATE trên đơn (giai đoạn 1) và INSERT vận đơn
      // của nó phải chờ bản ghi chỉ mục chưa commit nếu ta UPDATE vận đơn
      // trước; ta lại chờ khoá đơn của nó -> Postgres báo deadlock, một
      // bên trả 500. Lấy khoá đơn trước thì bên thua thấy vận đơn đã
      // commit, nhận 409 và nhả khoá, ta đi tiếp.
      //
      // Đơn hàng sang PROCESSING. Tồn kho CHƯA đụng tới: hàng vẫn nằm
      // trong kho tới khi hãng đến lấy (QĐ-V3).
      await markOrderProcessing(client2, input.orderId);

      await markShipmentCreated(client2, {
        shipmentId,
        trackingCode: result.trackingCode,
        feeQuoted: result.fee,
        serviceCode: result.serviceCode,
        expectedDeliveryText: result.expectedDeliveryText,
      });

      await insertEvent(client2, {
        shipmentId,
        eventCode: "created",
        mappedStatus: "CREATED",
        occurredAt: new Date(),
        description: `Đã tạo vận đơn qua ${carrier.name}`,
        rawPayload: result.raw,
      });

      // Link theo dõi cho khách. Token ngẫu nhiên chứ không phải mã
      // vận đơn: mã hãng ngắn và có quy luật, đoán tuần tự vài trăm
      // lần là xem được tên, số điện thoại, địa chỉ của người khác.
      await setTrackingToken(
        client2,
        shipmentId,
        crypto.randomBytes(24).toString("base64url"),
        TRACKING_TTL_DAYS
      );

      await client2.query("COMMIT");
    } catch (err) {
      await client2.query("ROLLBACK");
      throw err;
    } finally {
      client2.release();
    }

    const shipment = await this.getShipment(shipmentId);
    return shipment;
  }

  /** Ghi lý do hãng từ chối, dùng transaction riêng vì đang ở nhánh lỗi. */
  private async recordRejection(shipmentId: string, reason: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await markShipmentRejected(client, shipmentId, reason);
      await insertEvent(client, {
        shipmentId,
        eventCode: "rejected",
        mappedStatus: "REJECTED",
        occurredAt: new Date(),
        description: reason,
        rawPayload: null,
      });
    } finally {
      client.release();
    }
  }

  async cancelShipment(shipmentId: string): Promise<Shipment> {
    const client = await this.pool.connect();
    try {
      const shipment = await findShipmentById(client, shipmentId);
      if (!shipment) {
        throw new ShipmentNotFoundError(shipmentId);
      }

      // Hỏi hãng TRƯỚC khi đánh dấu trong database.
      //
      // Đánh dấu trước rồi hãng từ chối huỷ là tình huống tệ nhất: hệ
      // thống báo đã huỷ trong khi shipper vẫn đang đi giao, và không
      // ai đi tìm kiện hàng đó nữa.
      if (shipment.trackingCode) {
        const carrier = getCarrier(shipment.carrier);
        if (carrier.supportsApi) {
          await carrier.cancelShipment(shipment.trackingCode);
        }
      }

      await client.query("BEGIN");
      try {
        const wasCancelled = await markShipmentCancelled(client, shipmentId);
        if (!wasCancelled) {
          throw new CannotCancelShipmentError(shipment.status);
        }

        await insertEvent(client, {
          shipmentId,
          eventCode: "cancelled",
          mappedStatus: "CANCELLED",
          occurredAt: new Date(),
          description: "Shop huỷ vận đơn",
          rawPayload: null,
        });
        await markOrderReadyForReshipment(client, shipment.orderId);
        const cancelled = (await findShipmentById(client, shipmentId)) as Shipment;
        await client.query("COMMIT");
        return cancelled;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    } finally {
      client.release();
    }
  }

  async getShipment(shipmentId: string): Promise<Shipment> {
    const client = await this.pool.connect();
    try {
      const shipment = await findShipmentById(client, shipmentId);
      if (!shipment) {
        throw new ShipmentNotFoundError(shipmentId);
      }
      return shipment;
    } finally {
      client.release();
    }
  }

  async getShipmentDetail(shipmentId: string): Promise<unknown> {
    const client = await this.pool.connect();
    try {
      const shipment = await findShipmentById(client, shipmentId);
      if (!shipment) {
        throw new ShipmentNotFoundError(shipmentId);
      }
      const [events, parties] = await Promise.all([
        listEvents(client, shipmentId),
        findShipmentParties(client, shipmentId),
      ]);

      return {
        ...shipment,
        events,
        ...parties,
        // Kho gửi nằm trong cấu hình chứ không trong database, nhưng
        // màn chi tiết vẫn cần nó: "hàng đi từ đâu" là câu shop hỏi
        // ngay khi bưu tá báo không tìm thấy điểm lấy.
        // Mốc giả lập được, để giao diện biết vẽ nút nào. Rỗng ở
        // production, và rỗng với hãng không nhận webhook.
        simulated: simulationEnabled()
          ? (SIMULATED_LEGS[shipment.carrier] ?? [])
          : [],
        sender: {
          name: config.shipFrom.name,
          phone: config.shipFrom.phone,
          streetLine: config.shipFrom.address,
          wardName: config.shipFrom.wardName || null,
          districtName: config.shipFrom.districtName || null,
          provinceName: config.shipFrom.provinceName,
        },
      };
    } finally {
      client.release();
    }
  }

  /**
   * Đóng vai hãng bắn một mốc về, cho môi trường thử.
   *
   * Đi qua ĐÚNG đường mà gói tin thật đi: dựng gói tin đúng hình
   * dạng hãng gửi, ký đúng cách hãng ký, rồi đưa vào
   * `ShippingWebhookService`. Nhờ vậy ba lớp bảo vệ vẫn áp dụng —
   * bấm hai lần cùng một mốc sẽ bị chặn đúng như hãng gửi trùng.
   */
  async simulateCarrierEvent(
    shipmentId: string,
    code: string
  ): Promise<unknown> {
    const client = await this.pool.connect();
    let shipment;
    try {
      shipment = await findShipmentById(client, shipmentId);
    } finally {
      client.release();
    }

    if (!shipment) {
      throw new ShipmentNotFoundError(shipmentId);
    }

    const legs = SIMULATED_LEGS[shipment.carrier];
    if (!legs) {
      throw new InvalidSimulationStepError(
        `Hãng "${shipment.carrier}" không nhận webhook nên không giả lập ` +
          `được. Đơn tự giao thì bấm tay, hãng giả thì tự chạy.`
      );
    }
    if (!legs.some((c) => c.code === code)) {
      throw new InvalidSimulationStepError(
        `Mốc "${code}" không có trong hành trình của hãng ` +
          `"${shipment.carrier}".`
      );
    }

    const body = JSON.stringify(
      buildPayload(
        {
          carrier: shipment.carrier,
          trackingCode: shipment.trackingCode,
          clientOrderCode: shipment.clientOrderCode,
          codAmount: shipment.codAmount,
        },
        code
      )
    );

    const result = await new ShippingWebhookService(this.pool).handle(
      shipment.carrier,
      JSON.parse(body),
      authHeaders(shipment.carrier, body),
      // Hãng ký theo thân NGUYÊN BẢN, nên phải đưa đúng chuỗi vừa ký.
      body
    );

    return { ...result, detail: await this.getShipmentDetail(shipmentId) };
  }

  async listForMerchant(filter: Partial<ShipmentFilter>): Promise<unknown[]> {
    const client = await this.pool.connect();
    try {
      return await listShipments(client, {
        ...filter,
        limit: Math.min(filter.limit ?? 50, 200),
      });
    } finally {
      client.release();
    }
  }

  /**
   * Shop bấm tay một mốc cho đơn tự giao.
   *
   * Vẫn đi qua đúng kiểm tra thứ hạng như webhook của hãng thật, nên
   * không thể bấm lùi trạng thái hay bấm nhảy cóc ngược.
   */
  async pushManualStatus(
    shipmentId: string,
    to: Shipment["status"],
    description = "Shop cập nhật"
  ): Promise<Shipment> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");

      const shipment = await findShipmentById(client, shipmentId);
      if (!shipment) {
        throw new ShipmentNotFoundError(shipmentId);
      }

      if (shipment.carrier !== "self") {
        throw new InvalidManualShipmentStatusError("Chỉ vận đơn shop tự giao mới được cập nhật trạng thái bằng tay.");
      }
      if (shipment.status === "CREATED" && to !== "PICKED_UP") {
        throw new InvalidManualShipmentStatusError("Cần ghi nhận đã lấy hàng trước khi cập nhật các mốc giao tiếp theo.");
      }

      const now = new Date();

      // Mốc nào cũng ghi vào nhật ký, kể cả mốc không hợp lệ: đó vẫn
      // là chuyện đã xảy ra, và sau này còn tra được ai bấm nhầm gì.
      await insertEvent(client, {
        shipmentId,
        eventCode: to.toLowerCase(),
        mappedStatus: to,
        occurredAt: now,
        description,
        rawPayload: null,
      });

      // Nhưng TRẠNG THÁI thì chỉ đổi khi được phép tiến.
      //
      // Điều kiện `status = $from` trong câu UPDATE chỉ chặn hai yêu
      // cầu chạy đua nhau, KHÔNG chặn đi lùi — bấm DELIVERED rồi bấm
      // PICKED_UP thì `from` vẫn khớp và trạng thái tụt ngược. Phép
      // so thứ hạng dưới đây mới là thứ chặn chuyện đó.
      if (canAdvance(shipment.status, to)) {
        const changed = await advanceStatus(client, {
          shipmentId,
          from: shipment.status,
          to,
          occurredAt: now,
          incrementAttempt: shipment.status === "FAILED",
        });
        if (changed) {
          await applyMajorCheckpoint(client, shipment, to, description);
        }
      }

      const after = (await findShipmentById(client, shipmentId)) as Shipment;
      await client.query("COMMIT");
      return after;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }
}
