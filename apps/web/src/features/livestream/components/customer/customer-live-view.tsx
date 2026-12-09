/* eslint-disable @next/next/no-img-element */
"use client";

import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { CustomerLiveHeader } from "./customer-live-header";
import { CustomerLivePlayer } from "./customer-live-player";
import {
  CustomerLiveProducts,
  MobileStickyProductBar,
  parseProductOptions,
  matchOptionToken,
  type CustomerLiveProductItem,
  type CustomerLiveProductVariant,
} from "./customer-live-products";
import { CustomerLiveChat } from "./customer-live-chat";
import { useIvsChat } from "../../hooks/use-ivs-chat";
import { useLivestreamViewers } from "../../hooks/use-livestream-viewers";
import { useLivestreamLikes } from "../../hooks/use-livestream-likes";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import {
  Zap,
  ShoppingBag,
  ShoppingCart,
  CheckCircle2,
  Check,
  Plus,
  Minus,
  ShieldCheck,
  Truck,
  Mail,
  Clock,
  Sparkles,
  X,
  RotateCcw,
  MessageSquare,
} from "lucide-react";
import type { CustomerAuthUser } from "../../types/customer-auth";
import type { CustomerCartItem } from "../../types/customer-cart";
import { CustomerPersonalCartDialog } from "./customer-personal-cart-dialog";
import { CustomerLiveAuthDialog } from "./customer-live-auth-dialog";
import {
  getLivestreams,
  getLivestreamDetail,
  isValidUuid,
  type BackendLivestreamProductItem,
} from "../../api/get-livestreams";
import { isCommentSentInThisTab } from "../../api/livestream-comments";
import { COMMERCE_API_BASE_URL } from "../../api/create-livestream";
import { LiveCheckoutDialog, type LiveCheckoutLine } from "@/features/orders/live-checkout-dialog";
import { cartApi, layTokenKhach, type CartOrder } from "@/lib/api";
import { useDaGan } from "@/lib/use-da-gan";

/** Web Audio API chime when AI locks stock for the customer */
function playOrderSuccessChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(587.33, now);
    gain1.gain.setValueAtTime(0.12, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.22);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(880, now + 0.1);
    gain2.gain.setValueAtTime(0.16, now + 0.1);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.1);
    osc2.stop(now + 0.42);
  } catch {
    // Autoplay or audio context permission restricted - silent fallback
  }
}

const INITIAL_DEMO_PRODUCTS: CustomerLiveProductItem[] = [
  {
    id: "prod-1",
    code: "A001",
    displayCode: "Mã 1",
    displayIndex: 1,
    name: "Áo sơ mi Linen Cổ Tàu Form Rộng Thoáng Mát Hè 2025",
    price: 199000,
    originalPrice: 399000,
    discountPercent: 50,
    stock: 48,
    soldCount: 254,
    sizes: ["S", "M", "L", "XL"],
    variants: [
      {
        id: "A001-S",
        skuCode: "A001-S",
        name: "Trắng · S",
        price: 199000,
        stock: 12,
        imageUrl:
          "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "A001-M",
        skuCode: "A001-M",
        name: "Trắng · M",
        price: 199000,
        stock: 18,
        imageUrl:
          "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "A001-L",
        skuCode: "A001-L",
        name: "Be · L",
        price: 199000,
        stock: 10,
        imageUrl:
          "https://images.unsplash.com/photo-1598033129183-c4f50c736f10?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "A001-XL",
        skuCode: "A001-XL",
        name: "Be · XL",
        price: 199000,
        stock: 8,
        imageUrl:
          "https://images.unsplash.com/photo-1598033129183-c4f50c736f10?q=80&w=600&auto=format&fit=crop",
      },
    ],
    imageUrl:
      "https://images.unsplash.com/photo-1596755094514-f87e34085b2c?q=80&w=600&auto=format&fit=crop",
    isPinned: true,
  },
  {
    id: "prod-2",
    code: "DM02",
    displayCode: "Mã 2",
    displayIndex: 2,
    name: "Đầm Maxi Linen Cột Nơ Eo Dáng Xòe Đi Biển",
    price: 249000,
    originalPrice: 415000,
    discountPercent: 40,
    stock: 25,
    soldCount: 89,
    sizes: ["S", "M", "L"],
    variants: [
      {
        id: "DM02-S",
        skuCode: "DM02-S",
        name: "Xanh ngọc · S",
        price: 249000,
        stock: 8,
        imageUrl:
          "https://images.unsplash.com/photo-1496747611176-843222e1e57c?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "DM02-M",
        skuCode: "DM02-M",
        name: "Xanh ngọc · M",
        price: 249000,
        stock: 12,
        imageUrl:
          "https://images.unsplash.com/photo-1496747611176-843222e1e57c?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "DM02-L",
        skuCode: "DM02-L",
        name: "Hồng pastel · L",
        price: 249000,
        stock: 5,
        imageUrl:
          "https://images.unsplash.com/photo-1515372039744-b8f02a3ae446?q=80&w=600&auto=format&fit=crop",
      },
    ],
    imageUrl:
      "https://images.unsplash.com/photo-1496747611176-843222e1e57c?q=80&w=600&auto=format&fit=crop",
    isPinned: false,
  },
  {
    id: "prod-3",
    code: "QJ02",
    displayCode: "Mã 3",
    displayIndex: 3,
    name: "Quần Suông Linen Ống Rộng Cạp Cao Tôn Dáng",
    price: 220000,
    originalPrice: 340000,
    discountPercent: 35,
    stock: 60,
    soldCount: 142,
    sizes: ["S", "M", "L", "XL"],
    variants: [
      {
        id: "QJ02-S",
        skuCode: "QJ02-S",
        name: "Xanh nhạt · S",
        price: 220000,
        stock: 15,
        imageUrl:
          "https://images.unsplash.com/photo-1509631179647-0177331693ae?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "QJ02-M",
        skuCode: "QJ02-M",
        name: "Xanh nhạt · M",
        price: 220000,
        stock: 25,
        imageUrl:
          "https://images.unsplash.com/photo-1509631179647-0177331693ae?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "QJ02-L",
        skuCode: "QJ02-L",
        name: "Đen khói · L",
        price: 220000,
        stock: 12,
        imageUrl:
          "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "QJ02-XL",
        skuCode: "QJ02-XL",
        name: "Đen khói · XL",
        price: 220000,
        stock: 8,
        imageUrl:
          "https://images.unsplash.com/photo-1541099649105-f69ad21f3246?q=80&w=600&auto=format&fit=crop",
      },
    ],
    imageUrl:
      "https://images.unsplash.com/photo-1509631179647-0177331693ae?q=80&w=600&auto=format&fit=crop",
    isPinned: false,
  },
  {
    id: "prod-4",
    code: "PL03",
    displayCode: "Mã 4",
    displayIndex: 4,
    name: "Áo Polo Linen Dệt Kim Thoáng Khí Hè 2025",
    price: 189000,
    originalPrice: 320000,
    discountPercent: 41,
    stock: 14,
    soldCount: 110,
    sizes: ["M", "L", "XL", "2XL"],
    variants: [
      {
        id: "PL03-M",
        skuCode: "PL03-M",
        name: "Xanh Navy · M",
        price: 189000,
        stock: 4,
        imageUrl:
          "https://images.unsplash.com/photo-1581655353564-df123a1eb820?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "PL03-L",
        skuCode: "PL03-L",
        name: "Xanh Navy · L",
        price: 189000,
        stock: 4,
        imageUrl:
          "https://images.unsplash.com/photo-1581655353564-df123a1eb820?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "PL03-XL",
        skuCode: "PL03-XL",
        name: "Trắng kem · XL",
        price: 189000,
        stock: 4,
        imageUrl:
          "https://images.unsplash.com/photo-1586363104862-3a5e2ab60d99?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "PL03-2XL",
        skuCode: "PL03-2XL",
        name: "Trắng kem · 2XL",
        price: 189000,
        stock: 2,
        imageUrl:
          "https://images.unsplash.com/photo-1586363104862-3a5e2ab60d99?q=80&w=600&auto=format&fit=crop",
      },
    ],
    imageUrl:
      "https://images.unsplash.com/photo-1581655353564-df123a1eb820?q=80&w=600&auto=format&fit=crop",
    isPinned: false,
  },
  {
    id: "prod-5",
    code: "CV04",
    name: "Chân Váy Midi Linen Xếp Ly Tự Nhiên Vintage",
    price: 215000,
    originalPrice: 360000,
    discountPercent: 40,
    stock: 7,
    soldCount: 65,
    sizes: ["S", "M", "L"],
    variants: [
      {
        id: "CV04-S",
        skuCode: "CV04-S",
        name: "Nâu be · S",
        price: 215000,
        stock: 2,
        imageUrl:
          "https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "CV04-M",
        skuCode: "CV04-M",
        name: "Nâu be · M",
        price: 215000,
        stock: 3,
        imageUrl:
          "https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "CV04-L",
        skuCode: "CV04-L",
        name: "Rêu nhạt · L",
        price: 215000,
        stock: 2,
        imageUrl:
          "https://images.unsplash.com/photo-1509631179647-0177331693ae?q=80&w=600&auto=format&fit=crop",
      },
    ],
    imageUrl:
      "https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?q=80&w=600&auto=format&fit=crop",
    isPinned: false,
  },
  {
    id: "prod-6",
    code: "SM05",
    name: "Áo Sơ Mi Linen Cổ V Pastel Dáng Rộng Nhẹ Mát",
    price: 205000,
    originalPrice: 350000,
    discountPercent: 41,
    stock: 22,
    soldCount: 98,
    sizes: ["S", "M", "L", "XL"],
    variants: [
      {
        id: "SM05-S",
        skuCode: "SM05-S",
        name: "Vàng pastel · S",
        price: 205000,
        stock: 6,
        imageUrl:
          "https://images.unsplash.com/photo-1576995853123-5a10305d93c0?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "SM05-M",
        skuCode: "SM05-M",
        name: "Vàng pastel · M",
        price: 205000,
        stock: 8,
        imageUrl:
          "https://images.unsplash.com/photo-1576995853123-5a10305d93c0?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "SM05-L",
        skuCode: "SM05-L",
        name: "Xanh mint · L",
        price: 205000,
        stock: 5,
        imageUrl:
          "https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "SM05-XL",
        skuCode: "SM05-XL",
        name: "Xanh mint · XL",
        price: 205000,
        stock: 3,
        imageUrl:
          "https://images.unsplash.com/photo-1602810318383-e386cc2a3ccf?q=80&w=600&auto=format&fit=crop",
      },
    ],
    imageUrl:
      "https://images.unsplash.com/photo-1576995853123-5a10305d93c0?q=80&w=600&auto=format&fit=crop",
    isPinned: false,
  },
  {
    id: "prod-7",
    code: "TB06",
    name: "Túi Tote Canvas Linen Mộc Thêu Tay Tối Giản",
    price: 129000,
    originalPrice: 220000,
    discountPercent: 41,
    stock: 35,
    soldCount: 204,
    sizes: ["Freesize"],
    variants: [
      {
        id: "TB06-DEN",
        skuCode: "TB06-DEN",
        name: "Đen tuyền",
        price: 129000,
        stock: 15,
        imageUrl:
          "https://images.unsplash.com/photo-1544816155-12df9643f363?q=80&w=600&auto=format&fit=crop",
      },
      {
        id: "TB06-TRANG",
        skuCode: "TB06-TRANG",
        name: "Trắng mộc",
        price: 129000,
        stock: 20,
        imageUrl:
          "https://images.unsplash.com/photo-1590874103328-eac38a683ce7?q=80&w=600&auto=format&fit=crop",
      },
    ],
    imageUrl:
      "https://images.unsplash.com/photo-1544816155-12df9643f363?q=80&w=600&auto=format&fit=crop",
    isPinned: false,
  },
  {
    id: "prod-8",
    code: "NC07",
    name: "Nón Cói Đi Biển Vành Rộng Phối Ruy Băng Đen",
    price: 110000,
    originalPrice: 190000,
    discountPercent: 42,
    stock: 4,
    soldCount: 42,
    sizes: ["Freesize"],
    variants: [
      {
        id: "NC07-FS",
        skuCode: "NC07-FS",
        name: "Cói tự nhiên · Freesize",
        price: 110000,
        stock: 4,
        imageUrl:
          "https://images.unsplash.com/photo-1572495532056-8583af1cbae0?q=80&w=600&auto=format&fit=crop",
      },
    ],
    imageUrl:
      "https://images.unsplash.com/photo-1572495532056-8583af1cbae0?q=80&w=600&auto=format&fit=crop",
    isPinned: false,
  },
];

/**
 * Ánh xạ sản phẩm từ backend API (kèm đầy đủ các biến thể SKUs và ảnh theo biến thể) sang CustomerLiveProductItem
 */
function mapBackendProductToLiveItem(
  p: BackendLivestreamProductItem,
  idx: number
): CustomerLiveProductItem {
  const rawVariants = Array.isArray(p.variants) && p.variants.length > 0 ? p.variants : [];

  const variants: CustomerLiveProductVariant[] =
    rawVariants.length > 0
      ? rawVariants.map((v) => ({
          id: v.id,
          skuCode: v.skuCode,
          name: v.variantName || v.skuCode,
          price: typeof v.price === "number" ? v.price : (p.price || 199000),
          stock: v.availableStock ?? 25,
          imageUrl: v.imageUrl || p.imageUrl || undefined,
        }))
      : p.variantName
      ? [
          {
            id: p.variantId || `${p.productId}-v1`,
            skuCode: p.skuCode || p.productCode || `SP0${idx + 1}`,
            name: p.variantName,
            price: p.price || 199000,
            stock: 30,
            imageUrl: p.imageUrl || undefined,
          },
        ]
      : [];

  const sizes =
    variants.length > 0
      ? variants.map((v) => v.name)
      : ["Freesize"];

  const basePrice = variants[0]?.price ?? (p.price || 199000);
  const totalStock = variants.length > 0
    ? variants.reduce((sum, v) => sum + (v.stock ?? 0), 0)
    : 30;

  return {
    id: p.id || p.productId,
    code: p.productCode || p.skuCode || `SP0${idx + 1}`,
    displayCode: `Mã ${idx + 1}`,
    displayIndex: idx + 1,
    name: p.productName || `Sản phẩm #${idx + 1}`,
    price: basePrice,
    originalPrice: p.price
      ? Math.round(p.price * 1.35)
      : Math.round(basePrice * 1.35),
    discountPercent: 35,
    stock: totalStock,
    soldCount: 88,
    imageUrl: p.imageUrl || undefined,
    isPinned: Boolean(p.isFeatured),
    variants,
    sizes,
  };
}

function generateOrderCode(prefix = "ORD"): string {
  return `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
}

function generateGuestViewerId(): string {
  return `guest-${Math.random().toString(36).substring(2, 9)}`;
}

function removeDiacritics(str: string): string {
  if (!str) return "";
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

function extractCommentQuantity(text: string): number {
  const multMatch = text.match(/[x×*]\s*(\d+)/i);
  if (multMatch) return Math.max(1, parseInt(multMatch[1], 10));
  const viMatch = text.match(
    /(\d+)\s*(?:cái|cai|chiếc|chiec|sp|sản phẩm|san pham|bộ|bo|item|hộp|hop)/i
  );
  if (viMatch) return Math.max(1, parseInt(viMatch[1], 10));
  return 1;
}

function getLiveCartStorageKey(
  livestreamId?: string,
  user?: CustomerAuthUser | null,
  guestId?: string
): string {
  const userScope = user?.id
    ? `usr_${user.id}`
    : user?.email
    ? `usr_${user.email.split("@")[0].replace(/[^a-zA-Z0-9_-]/g, "_")}`
    : `guest_${guestId || "buyer"}`;

  return livestreamId
    ? `customer_live_personal_cart_${livestreamId}_${userScope}`
    : `customer_live_personal_cart_${userScope}`;
}

function sanitizeCartItems(
  items: CustomerCartItem[],
  productsList: CustomerLiveProductItem[]
): CustomerCartItem[] {
  return items.map((item) => {
    const p = productsList.find((prod) => prod.id === item.productId || prod.code === item.code);
    if (p) {
      const opts = parseProductOptions(p);
      if (item.selectedColor && item.selectedSize && !opts.isCombinationAvailable(item.selectedColor, item.selectedSize)) {
        const availSize = opts.sizes.find((s) => opts.isCombinationAvailable(item.selectedColor, s));
        if (availSize) {
          return {
            ...item,
            selectedSize: availSize,
            variantLabel: `${item.selectedColor} • Size ${availSize}`,
            id: `${item.productId}-${item.selectedColor}-${availSize}`,
          };
        }
      }
    }
    return item;
  });
}

function loadCartFromStorage(
  key: string,
  productsList: CustomerLiveProductItem[],
  fallbackLegacyKey?: string
): CustomerCartItem[] {
  if (typeof window === "undefined" || !key) return [];
  try {
    let stored = localStorage.getItem(key);
    if (!stored && fallbackLegacyKey) {
      const legacy = localStorage.getItem(fallbackLegacyKey);
      if (legacy) {
        stored = legacy;
        try {
          localStorage.setItem(key, legacy);
          localStorage.removeItem(fallbackLegacyKey);
        } catch {
          // ignore
        }
      }
    }
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return sanitizeCartItems(parsed, productsList);
    }
  } catch {
    // ignore
  }
  return [];
}

function isSameCartOption(a?: string | null, b?: string | null): boolean {
  return (a || "none").trim().toLowerCase() === (b || "none").trim().toLowerCase();
}

function mergeServerCartToLocal(
  prev: CustomerCartItem[],
  serverOrder: CartOrder & { heldUntil?: string | null },
  products: CustomerLiveProductItem[]
): CustomerCartItem[] {
  const updated = [...prev];
  let hasChange = false;

  for (const sItem of serverOrder.items) {
    const prod = products.find(
      (p) =>
        p.variants?.some((v) => v.id === sItem.skuId) ||
        p.id === sItem.skuId ||
        p.code === sItem.skuCode
    );
    if (!prod) continue;

    const variant = prod.variants?.find((v) => v.id === sItem.skuId);
    const parsedOpts = variant
      ? parseProductOptions({ ...prod, variants: [variant] })
      : null;
    const rawParts = (sItem.variantName || variant?.name || "")
      .split(/·|•/)
      .map((s) => s.trim())
      .filter(Boolean);
    const selectedColor = parsedOpts?.colors[0]?.name || rawParts[0] || null;
    const selectedSize = parsedOpts?.sizes[0] || rawParts[1] || null;
    const maxStock = variant?.stock ?? prod.stock;
    const unitPrice =
      Number(sItem.unitPrice ?? (sItem as { price?: number | string }).price) ||
      variant?.price ||
      prod.price;

    const existingIdx = updated.findIndex(
      (i) =>
        i.serverItemId === sItem.id ||
        (sItem.skuId && i.skuId === sItem.skuId) ||
        (i.productId === prod.id &&
          isSameCartOption(i.selectedColor, selectedColor) &&
          isSameCartOption(i.selectedSize, selectedSize))
    );

    if (existingIdx === -1) {
      hasChange = true;
      updated.push({
        id: `${prod.id}-${selectedColor || "none"}-${selectedSize || "none"}`,
        productId: prod.id,
        skuId: sItem.skuId,
        serverItemId: sItem.id,
        serverSyncedQty: sItem.quantity,
        code: prod.code,
        displayCode: prod.displayCode,
        name: prod.name,
        price: unitPrice,
        originalPrice: prod.originalPrice,
        imageUrl: variant?.imageUrl || sItem.imageUrl || prod.imageUrl,
        selectedColor,
        selectedSize,
        selectedVariantName:
          sItem.variantName ||
          variant?.name ||
          (selectedColor && selectedSize
            ? `${selectedColor} · ${selectedSize}`
            : selectedColor || selectedSize || "Tiêu chuẩn"),
        quantity: Math.min(maxStock, sItem.quantity),
        maxStock,
        heldUntil:
          serverOrder.heldUntil ||
          new Date(Date.now() + 2 * 60 * 1000).toISOString(),
      });
    } else {
      const existing = updated[existingIdx];
      const prevSyncedQty = existing.serverSyncedQty ?? 0;
      const localOnlyQty = Math.max(0, existing.quantity - prevSyncedQty);
      const nextQty = Math.min(maxStock, localOnlyQty + sItem.quantity);
      if (
        existing.quantity !== nextQty ||
        existing.serverSyncedQty !== sItem.quantity ||
        existing.serverItemId !== sItem.id ||
        existing.skuId !== sItem.skuId
      ) {
        hasChange = true;
        updated[existingIdx] = {
          ...existing,
          skuId: sItem.skuId,
          serverItemId: sItem.id,
          serverSyncedQty: sItem.quantity,
          price: unitPrice,
          quantity: nextQty,
        };
      }
    }
  }

  return hasChange ? updated : prev;
}

interface CustomerLiveViewProps {
  livestreamId?: string;
  playbackUrl?: string | null;
  initialProducts?: CustomerLiveProductItem[];
}

export function CustomerLiveView({
  livestreamId,
  playbackUrl,
  initialProducts = INITIAL_DEMO_PRODUCTS,
}: CustomerLiveViewProps) {
  const cleanLivestreamId = livestreamId ? livestreamId.trim().replace(/\/+$/, "") : undefined;
  const [activeLivestreamId, setActiveLivestreamId] = useState<string>(
    cleanLivestreamId || "LIVE-2025-08"
  );
  const [activePlaybackUrl, setActivePlaybackUrl] = useState<string | null>(
    playbackUrl || null
  );
  const [sessionTitle, setSessionTitle] = useState<string>(
    "Đại tiệc Flash Sale BST Linen Hè 2025 - Giảm sốc đến 50%"
  );
  const [shopName, setShopName] = useState<string>(
    "Shop Livestream"
  );
  const [sessionStatus, setSessionStatus] = useState<string>("live");
  const [sessionReplayUrl, setSessionReplayUrl] = useState<string | null>(null);
  const [isRealLiveSession, setIsRealLiveSession] = useState<boolean>(false);

  // Realtime Viewer Tracking via services/realtime (Redis Sliding Window)
  const isCustomerLive = sessionStatus === "live" || sessionStatus === "LIVE";
  const { viewerCount: liveViewerCount, isConnected: isViewerCountConnected } = useLivestreamViewers(
    activeLivestreamId,
    isCustomerLive
  );
  // Realtime Live Hearts / Thả tim via services/realtime (Redis Atomic INCRBY Batching)
  const { likesCount: liveLikesCount, sendLike } = useLivestreamLikes(
    activeLivestreamId,
    isCustomerLive
  );
  const [products, setProducts] =
    useState<CustomerLiveProductItem[]>(initialProducts);

  const [chatInput, setChatInput] = useState("");
  const chatInputRef = useRef<HTMLInputElement>(null);
  const chatSectionRef = useRef<HTMLDivElement>(null);
  const [highlightFlash, setHighlightFlash] = useState(false);
  const [selectedProduct, setSelectedProduct] =
    useState<CustomerLiveProductItem | null>(null);
  const [detailModalColor, setDetailModalColor] = useState<string | null>(null);
  const [detailModalSize, setDetailModalSize] = useState<string | null>(null);
  const [clarifyNotice, setClarifyNotice] = useState<string | null>(null);
  const [detailModalQuantity, setDetailModalQuantity] = useState<number>(1);
  const [isOuterCartOpen, setIsOuterCartOpen] = useState(false);
  const [mobileViewTab, setMobileViewTab] = useState<"products" | "chat">("products");

  // In-Live Quick Order Modal State (TikTok Shop Style)
  const [checkoutProduct, setCheckoutProduct] =
    useState<CustomerLiveProductItem | null>(null);
  const [orderQuantity, setOrderQuantity] = useState(1);
  const [checkoutSelectedColor, setCheckoutSelectedColor] = useState<string | null>(null);
  const [checkoutSelectedSize, setCheckoutSelectedSize] = useState<string | null>(null);
  const [selectedVariant, setSelectedVariant] =
    useState<CustomerLiveProductVariant | null>(null);
  const [selectedSize, setSelectedSize] = useState<string>("M");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"COD" | "QR">("COD");
  const [sendChatNotification, setSendChatNotification] = useState(true);
  const [orderSuccessInfo, setOrderSuccessInfo] = useState<{
    orderCode: string;
    productName: string;
    productSize: string;
    quantity?: number;
    totalAmount?: number;
  } | null>(null);

  // User Authentication & Guest Identity State (Shopee / TikTok Shop rule: Login required to comment/order)
  // Khởi tạo an toàn trên SSR để tránh lỗi Hydration Mismatch
  const [guestViewerId, setGuestViewerId] = useState<string>("guest-buyer");
  const [currentUser, setCurrentUser] = useState<CustomerAuthUser | null>(null);

  // Đọc danh tính và tài khoản từ localStorage sau khi component đã gắn trên trình duyệt
  useEffect(() => {
    try {
      let guestId = localStorage.getItem("liveorder_guest_viewer_id");
      if (!guestId) {
        guestId = generateGuestViewerId();
        localStorage.setItem("liveorder_guest_viewer_id", guestId);
      }
      queueMicrotask(() => {
        setGuestViewerId(guestId);
      });
    } catch {
      // Ignore
    }

    try {
      const rawToken = localStorage.getItem("access_token");
      if (rawToken?.startsWith("livestream_token_")) {
        localStorage.removeItem("access_token");
        localStorage.removeItem("auth_user");
      }

      const stored = localStorage.getItem("auth_user");
      const token = layTokenKhach();
      if (stored && token) {
        const parsed = JSON.parse(stored);
        if (parsed?.full_name && parsed?.email) {
          const user: CustomerAuthUser = {
            id: String(parsed.id || parsed.userId || parsed.sub || ""),
            full_name: parsed.full_name,
            email: parsed.email,
            avatar: parsed.avatar,
            role: parsed.role,
          };
          queueMicrotask(() => {
            setCurrentUser(user);
            if (!customerName) {
              setCustomerName(parsed.full_name);
            }
          });
        }
      }
    } catch {
      // Ignore parse error
    }
  }, [customerName]);

  const currentViewerUserId = useMemo(() => {
    if (currentUser?.id) return String(currentUser.id);
    if (currentUser?.email) {
      const sanitizedEmailPrefix = currentUser.email.split("@")[0].replace(/[^a-zA-Z0-9_-]/g, "_");
      return `usr-${sanitizedEmailPrefix}`;
    }
    return String(guestViewerId);
  }, [currentUser, guestViewerId]);

  const currentViewerUsername = useMemo(() => {
    return currentUser?.full_name || customerName || "Khách hàng";
  }, [currentUser?.full_name, customerName]);

  const [isAuthDialogOpen, setIsAuthDialogOpen] = useState(false);
  const [isPlayerFullscreen, setIsPlayerFullscreen] = useState(false);

  // Strict TikTok Shop / Shopee Live rule: require real authenticated JWT session
  // for commenting, adding to personal cart, opening cart, or placing orders.
  const ensureCustomerAuth = useCallback(() => {
    if (currentUser && layTokenKhach()) {
      return true;
    }
    setIsAuthDialogOpen(true);
    return false;
  }, [currentUser]);

  const daGan = useDaGan();
  const dungSoDiaChi = daGan && Boolean(currentUser) && Boolean(layTokenKhach());
  const [manThanhToan, setManThanhToan] = useState<{ lines: LiveCheckoutLine[]; tuGio?: string[] } | null>(null);
  const livestreamThat = isRealLiveSession && isValidUuid(activeLivestreamId) ? activeLivestreamId : null;
  const moManThanhToan = (lines: LiveCheckoutLine[], tuGio?: string[]) => {
    setCheckoutProduct(null);
    setIsPersonalCartOpen(false);
    setManThanhToan({ lines, tuGio });
  };

  useEffect(() => {
    const handleStorageChange = () => {
      try {
        const rawToken = localStorage.getItem("access_token");
        if (rawToken?.startsWith("livestream_token_")) {
          localStorage.removeItem("access_token");
          localStorage.removeItem("auth_user");
        }

        const stored = localStorage.getItem("auth_user");
        const token = layTokenKhach();
        if (stored && token) {
          const parsed = JSON.parse(stored);
          if (parsed?.full_name && parsed?.email) {
            setCurrentUser({
              id: String(parsed.id || parsed.userId || parsed.sub || ""),
              full_name: parsed.full_name,
              email: parsed.email,
              avatar: parsed.avatar,
              role: parsed.role,
            });
            if (!customerName) {
              setCustomerName(parsed.full_name);
            }
            return;
          }
        }
        setCurrentUser(null);
      } catch {
        setCurrentUser(null);
      }
    };

    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, [customerName]);

  // Recent comments sent by this browser tab to reliably match AI order detection events
  const recentSentCommentsRef = useRef<{ text: string; time: number }[]>([]);

  // Personal Shopping Cart State (Cô lập giỏ hàng cá nhân theo từng phiên livestream và từng tài khoản)
  const legacyCartStorageKey = livestreamId
    ? `customer_live_personal_cart_${livestreamId}`
    : "customer_live_personal_cart";

  const cartStorageKey = useMemo(() => {
    return getLiveCartStorageKey(livestreamId, currentUser, guestViewerId);
  }, [livestreamId, currentUser, guestViewerId]);

  // Khởi tạo giỏ hàng an toàn trên SSR (mặc định rỗng) và nạp qua useEffect sau khi mount
  const [personalCart, setPersonalCart] = useState<CustomerCartItem[]>([]);
  const loadedCartKeyRef = useRef<string>("");
  const isCartHydratedRef = useRef(false);

  const [isPersonalCartOpen, setIsPersonalCartOpen] = useState(false);
  const [isCartCheckoutOpen, setIsCartCheckoutOpen] = useState(false);
  const [checkoutCartItems, setCheckoutCartItems] = useState<CustomerCartItem[]>([]);
  const [cartToastMessage, setCartToastMessage] = useState<string | null>(null);
  const processedOrderEventsRef = useRef<Set<string>>(new Set());

  const handleOpenPersonalCart = useCallback(() => {
    if (!ensureCustomerAuth()) return;
    setIsPersonalCartOpen(true);
  }, [ensureCustomerAuth]);

  // Tự động tải lại giỏ hàng khi tài khoản hoặc phiên livestream thay đổi
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (loadedCartKeyRef.current === cartStorageKey) {
      setPersonalCart((prev) => sanitizeCartItems(prev, products));
      return;
    }
    const items = loadCartFromStorage(cartStorageKey, products, legacyCartStorageKey);
    loadedCartKeyRef.current = cartStorageKey;
    setPersonalCart(items);
  }, [cartStorageKey, products, legacyCartStorageKey]);

  // Tự động lưu giỏ hàng vào localStorage theo đúng cartStorageKey hiện tại
  useEffect(() => {
    if (!isCartHydratedRef.current) {
      isCartHydratedRef.current = true;
      return;
    }
    // Ngăn chặn ghi đè: Chỉ lưu nếu dữ liệu trong RAM thuộc về key đang hoạt động
    if (loadedCartKeyRef.current !== cartStorageKey) {
      return;
    }
    try {
      localStorage.setItem(cartStorageKey, JSON.stringify(personalCart));
    } catch {
      // ignore
    }
  }, [personalCart, cartStorageKey]);

  useEffect(() => {
    if (!cartToastMessage) return;
    const timer = setTimeout(() => setCartToastMessage(null), 3200);
    return () => clearTimeout(timer);
  }, [cartToastMessage]);

  // Tự động khôi phục / đồng bộ giỏ hàng từ Backend (đơn nháp đang mở) khi vào xem live hoặc kết nối lại
  useEffect(() => {
    if (!activeLivestreamId || !isValidUuid(activeLivestreamId)) return;
    const token = layTokenKhach();
    if (!currentUser || !token || products.length === 0) return;

    let isMounted = true;
    fetch(`${COMMERCE_API_BASE_URL}/api/me/cart?livestreamId=${activeLivestreamId}`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!isMounted || !data?.cart?.items || !Array.isArray(data.cart.items)) return;
        const serverOrder = data.cart;
        if (serverOrder.items.length === 0) return;

        setPersonalCart((prev) => mergeServerCartToLocal(prev, serverOrder, products));
      })
      .catch(() => {
        // Non-blocking fallback
      });

    return () => {
      isMounted = false;
    };
  }, [activeLivestreamId, currentUser, products]);

  // AI Detected Order Popup State & Countdown Timer
  const [aiOrderModalData, setAiOrderModalData] = useState<{
    orderId: string;
    orderCode: string;
    confirmToken: string;
    productCode: string;
    productName: string;
    variantName?: string;
    color?: string;
    size?: string;
    quantity: number;
    price: number;
    totalAmount: number;
    holdExpiresAt: string;
    customerName?: string;
    customerPhone?: string;
    customerAddress?: string;
  } | null>(null);
  const [aiCountdownSeconds, setAiCountdownSeconds] = useState(120);

  useEffect(() => {
    if (!aiOrderModalData) return;
    queueMicrotask(() => {
      if (aiOrderModalData.holdExpiresAt) {
        const diff = Math.floor(
          (new Date(aiOrderModalData.holdExpiresAt).getTime() - Date.now()) / 1000
        );
        setAiCountdownSeconds(diff > 0 ? diff : 120);
      } else {
        setAiCountdownSeconds(120);
      }
    });

    const timer = setInterval(() => {
      setAiCountdownSeconds((prev) => {
        if (prev <= -15) {
          setAiOrderModalData(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [aiOrderModalData]);

  // Draggable state for Products Tab floating hold card
  const [tabHoldCardOffset, setTabHoldCardOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const isDraggingTabHoldRef = useRef(false);
  const dragStartTabHoldRef = useRef<{ clientX: number; clientY: number; startOffsetX: number; startOffsetY: number }>({
    clientX: 0,
    clientY: 0,
    startOffsetX: 0,
    startOffsetY: 0,
  });
  const tabHoldCardElRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aiOrderModalData) {
      queueMicrotask(() => {
        setTabHoldCardOffset({ x: 0, y: 0 });
      });
    }
  }, [aiOrderModalData]);

  const handleTabHoldCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) {
      return;
    }
    isDraggingTabHoldRef.current = true;
    dragStartTabHoldRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startOffsetX: tabHoldCardOffset.x,
      startOffsetY: tabHoldCardOffset.y,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleTabHoldCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingTabHoldRef.current) return;
    const dx = e.clientX - dragStartTabHoldRef.current.clientX;
    const dy = e.clientY - dragStartTabHoldRef.current.clientY;

    let nextX = dragStartTabHoldRef.current.startOffsetX + dx;
    let nextY = dragStartTabHoldRef.current.startOffsetY + dy;

    if (tabHoldCardElRef.current) {
      const cardRect = tabHoldCardElRef.current.getBoundingClientRect();
      const curLeft = cardRect.left - tabHoldCardOffset.x;
      const curTop = cardRect.top - tabHoldCardOffset.y;

      const minX = 8 - curLeft;
      const maxX = (typeof window !== "undefined" ? window.innerWidth : 400) - 8 - (curLeft + cardRect.width);
      const minY = 60 - curTop;
      const maxY = (typeof window !== "undefined" ? window.innerHeight : 800) - 70 - (curTop + cardRect.height);

      nextX = Math.max(minX, Math.min(maxX, nextX));
      nextY = Math.max(minY, Math.min(maxY, nextY));
    }

    setTabHoldCardOffset({ x: nextX, y: nextY });
  };

  const handleTabHoldCardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingTabHoldRef.current) {
      isDraggingTabHoldRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleAddToCart = useCallback((
    product: CustomerLiveProductItem,
    preferredVariantLabelOrOptions?:
      | string
      | {
          quantity?: number;
          variantLabel?: string;
          color?: string;
          size?: string;
          replaceQuantity?: boolean;
          serverCumulativeQty?: number;
          toastQuantity?: number;
        },
    quantityParam = 1
  ) => {
    let quantity = quantityParam;
    let targetVariantLabel: string | undefined = undefined;
    let targetColor: string | null = null;
    let targetSize: string | null = null;
    let replaceQuantity = false;
    let serverCumulativeQty: number | undefined = undefined;
    let toastQuantity: number | undefined = undefined;

    if (typeof preferredVariantLabelOrOptions === "string") {
      targetVariantLabel = preferredVariantLabelOrOptions;
    } else if (preferredVariantLabelOrOptions) {
      if (
        preferredVariantLabelOrOptions.quantity &&
        preferredVariantLabelOrOptions.quantity > 0
      ) {
        quantity = preferredVariantLabelOrOptions.quantity;
      }
      targetVariantLabel = preferredVariantLabelOrOptions.variantLabel;
      targetColor = preferredVariantLabelOrOptions.color || null;
      targetSize = preferredVariantLabelOrOptions.size || null;
      replaceQuantity = Boolean(preferredVariantLabelOrOptions.replaceQuantity);
      serverCumulativeQty = preferredVariantLabelOrOptions.serverCumulativeQty;
      toastQuantity = preferredVariantLabelOrOptions.toastQuantity;
    }

    const opts = parseProductOptions(product);
    let chosenColor = opts.colors[0]?.name || null;
    let chosenSize = opts.sizes[0] || null;

    if (targetColor) {
      const lowerCol = targetColor.toLowerCase().trim();
      const matchedColor = opts.colors.find(
        (c) =>
          c.name.toLowerCase() === lowerCol ||
          c.name.toLowerCase().includes(lowerCol) ||
          lowerCol.includes(c.name.toLowerCase())
      );
      chosenColor = matchedColor ? matchedColor.name : targetColor;
    }

    if (targetSize) {
      const cleanSize = targetSize.replace(/^size\s+/i, "").trim().toLowerCase();
      const matchedSize = opts.sizes.find(
        (s) =>
          s.toLowerCase() === cleanSize ||
          s.toLowerCase() === targetSize.toLowerCase().trim()
      );
      chosenSize = matchedSize || targetSize;
    }

    if (targetVariantLabel) {
      const directVariant = (product.variants || []).find(
        (v) =>
          v.name.toLowerCase().trim() === targetVariantLabel?.toLowerCase().trim() ||
          v.skuCode.toLowerCase().trim() === targetVariantLabel?.toLowerCase().trim()
      );
      if (directVariant) {
        const parsed = parseProductOptions({ ...product, variants: [directVariant] });
        if (parsed.colors[0]?.name && !targetColor) chosenColor = parsed.colors[0].name;
        if (parsed.sizes[0] && !targetSize) chosenSize = parsed.sizes[0];
      } else {
        const lower = targetVariantLabel.toLowerCase();
        if (!targetColor) {
          const matchedColor = opts.colors.find((c) =>
            lower.includes(c.name.toLowerCase())
          );
          if (matchedColor) chosenColor = matchedColor.name;
        }
        if (!targetSize) {
          const matchedSize = opts.sizes.find((s) => matchOptionToken(lower, s));
          if (matchedSize) chosenSize = matchedSize;
        }
      }
    }

    // Đảm bảo tổ hợp (chosenColor, chosenSize) bắt buộc phải khả dụng trong kho
    if (opts.sizes.length === 0) {
      chosenSize = null;
    } else if (chosenColor && chosenSize && !opts.isCombinationAvailable(chosenColor, chosenSize)) {
      const firstAvail = opts.sizes.find((s) =>
        opts.isCombinationAvailable(chosenColor, s)
      );
      if (firstAvail) chosenSize = firstAvail;
    }

    const matchedVariant = opts.findVariant(chosenColor, chosenSize);
    const itemStock = (matchedVariant?.stock ?? product.stock) || 99;
    const itemPrice = matchedVariant?.price || product.price;
    const itemImage = matchedVariant?.imageUrl || product.imageUrl;
    const itemId = `${product.id}-${chosenColor || "none"}-${chosenSize || "none"}`;
    const variantName =
      matchedVariant?.name ||
      (chosenColor && chosenSize
        ? `${chosenColor} · ${chosenSize}`
        : chosenColor || chosenSize || "Tiêu chuẩn");

    const pIdx = products.findIndex((p) => p.id === product.id);
    const itemDisplayCode = pIdx >= 0 ? `Mã ${pIdx + 1}` : product.code;

    setPersonalCart((prev) => {
      const idx = prev.findIndex(
        (i) =>
          i.id === itemId ||
          (matchedVariant?.id && i.skuId && i.skuId === matchedVariant.id) ||
          (i.productId === product.id &&
            isSameCartOption(i.selectedColor, chosenColor) &&
            isSameCartOption(i.selectedSize, chosenSize)) ||
          (i.name.toLowerCase().trim() === product.name.toLowerCase().trim() &&
            isSameCartOption(i.selectedColor, chosenColor) &&
            isSameCartOption(i.selectedSize, chosenSize))
      );
      if (idx > -1) {
        const next = [...prev];
        const existing = next[idx];
        const prevSyncedQty = existing.serverSyncedQty ?? 0;
        let newQty: number;
        let nextSyncedQty = prevSyncedQty;

        if (serverCumulativeQty !== undefined) {
          const localOnlyQty = Math.max(0, existing.quantity - prevSyncedQty);
          newQty = Math.min(itemStock, localOnlyQty + serverCumulativeQty);
          nextSyncedQty = serverCumulativeQty;
        } else if (replaceQuantity) {
          newQty = Math.min(itemStock, quantity);
        } else {
          newQty = Math.min(itemStock, existing.quantity + quantity);
        }

        next[idx] = {
          ...existing,
          id: itemId,
          productId: product.id,
          skuId: matchedVariant?.id || existing.skuId,
          code: product.code,
          displayCode: itemDisplayCode || existing.displayCode,
          price: itemPrice,
          imageUrl: itemImage || existing.imageUrl,
          selectedColor: chosenColor,
          selectedSize: chosenSize,
          selectedVariantName: variantName,
          maxStock: itemStock,
          serverSyncedQty: nextSyncedQty,
          quantity: newQty,
          heldUntil: new Date(Date.now() + 2 * 60 * 1000).toISOString(),
        };
        return next;
      }
      return [
        ...prev,
        {
          id: itemId,
          productId: product.id,
          skuId: matchedVariant?.id,
          serverSyncedQty: serverCumulativeQty ?? 0,
          code: product.code,
          displayCode: itemDisplayCode,
          name: product.name,
          price: itemPrice,
          originalPrice: product.originalPrice,
          imageUrl: itemImage,
          selectedColor: chosenColor,
          selectedSize: chosenSize,
          selectedVariantName: variantName,
          quantity: Math.min(
            itemStock,
            serverCumulativeQty !== undefined ? serverCumulativeQty : quantity
          ),
          maxStock: itemStock,
          heldUntil: new Date(Date.now() + 2 * 60 * 1000).toISOString(),
        },
      ];
    });

    const variantText = [chosenColor, chosenSize ? `Size ${chosenSize}` : null]
      .filter(Boolean)
      .join(" • ");
    const displayToastQty = toastQuantity ?? quantity;
    setCartToastMessage(
      `Đã thêm ${product.name} (${variantText || itemDisplayCode}) - SL: ${displayToastQty} cái vào giỏ hàng cá nhân!`
    );
  }, [products, setPersonalCart, setCartToastMessage]);

  const handleCustomerAddToCart = useCallback(
    (
      product: CustomerLiveProductItem,
      preferredVariantLabelOrOptions?: Parameters<typeof handleAddToCart>[1],
      quantityParam = 1
    ) => {
      if (!ensureCustomerAuth()) return;
      handleAddToCart(product, preferredVariantLabelOrOptions, quantityParam);
    },
    [ensureCustomerAuth, handleAddToCart]
  );

  // Lắng nghe sự kiện AI chốt đơn được broadcast từ backend SQS/IVS Chat
  useEffect(() => {
    const handleOrderDetected = (e: Event) => {
      const customEvt = e as CustomEvent<Record<string, string>>;
      const attr = customEvt.detail;
      if (!attr) return;

      const now = Date.now();
      const customerNameLower = (attr.customerName || "").toLowerCase().trim();
      const viewerNameLower = (currentViewerUsername || "").toLowerCase().trim();
      const currentNameLower = (customerName || "").toLowerCase().trim();

      // Kiểm tra bình luận gần đây khớp đúng mã hoặc STT sản phẩm (không match bừa theo thời gian <60s)
      const hasMatchingRecentCommentForProduct = recentSentCommentsRef.current.some((c) => {
        if (now - c.time > 120000) return false;
        const text = c.text;
        const normText = removeDiacritics(text).toLowerCase();
        const code = (attr.displayCode || attr.productCode || "").toLowerCase();
        const normCode = removeDiacritics(code).toLowerCase();
        const idx = attr.displayIndex;
        return (
          (code && text.includes(code)) ||
          (normCode && normText.includes(normCode)) ||
          (idx &&
            (text.includes(`mã ${idx}`) ||
              normText.includes(`ma ${idx}`) ||
              text.includes(`sp0${idx}`) ||
              text.includes(`sp${idx}`)))
        );
      });

      const eventTargetId = attr.rawCustomerId || attr.userId;
      const eventCustomerId = attr.customerId;
      const myId = currentUser?.id
        ? String(currentUser.id)
        : currentViewerUserId && currentViewerUserId !== "guest-buyer"
        ? String(currentViewerUserId)
        : undefined;

      const isMySentComment = isCommentSentInThisTab(attr.commentId);

      let isCurrent = false;

      if (myId) {
        // 1. TÀI KHOẢN ĐÃ ĐĂNG NHẬP:
        // Tuyệt đối không nhận đơn của tài khoản khác.
        // Chỉ nhận khi targetId/customerId khớp chính xác ID của mình HOẶC chính tab này vừa gửi commentId đó.
        if (eventTargetId && eventTargetId !== "guest-buyer") {
          isCurrent = String(eventTargetId) === myId || isMySentComment;
        } else if (
          eventCustomerId &&
          eventCustomerId !== "guest-buyer" &&
          eventCustomerId !== "c0000000-0000-0000-0000-000000000001"
        ) {
          isCurrent = String(eventCustomerId) === myId || isMySentComment;
        } else {
          isCurrent = isMySentComment;
        }
      } else {
        // 2. KHÁCH VÃNG LAI (CHƯA ĐĂNG NHẬP):
        // Tuyệt đối không cướp đơn của tài khoản đăng nhập (có numeric user ID).
        const isRegisteredOrder = Boolean(
          eventTargetId &&
          eventTargetId !== "guest-buyer" &&
          eventTargetId !== "c0000000-0000-0000-0000-000000000001"
        );

        if (!isRegisteredOrder) {
          if (isMySentComment) {
            isCurrent = true;
          } else {
            const guestName = viewerNameLower || currentNameLower;
            const customerNorm = removeDiacritics(customerNameLower);
            const viewerNorm = removeDiacritics(guestName);
            const isNameExact =
              Boolean(customerNameLower) &&
              !["khách", "bạn", "khách chốt đơn", "khách hàng"].includes(customerNameLower) &&
              (customerNameLower === guestName || (Boolean(customerNorm && viewerNorm) && customerNorm === viewerNorm));

            if (isNameExact && hasMatchingRecentCommentForProduct) {
              isCurrent = true;
            }
          }
        }
      }

      if (isCurrent) {
        // Bỏ qua sự kiện từ modal thêm giỏ hàng vì đã gọi handleAddToCart trực tiếp
        if (attr.orderId?.startsWith("ord-edit-")) {
          return;
        }

        // Chặn trùng lặp sự kiện AI chốt đơn theo từng bình luận
        const buyerId = attr.rawCustomerId || attr.customerId || currentUser?.id || "buyer";
        const prodId = attr.productId || attr.productCode || attr.displayIndex || "";
        const commentSignature = `order-sig:${buyerId}:${prodId}:${attr.commentId || ""}`;

        const isDuplicate = attr.commentId
          ? processedOrderEventsRef.current.has(`comment-${attr.commentId}`)
          : attr.orderId
          ? processedOrderEventsRef.current.has(`order-${attr.orderId}`)
          : processedOrderEventsRef.current.has(commentSignature);

        if (isDuplicate) {
          return;
        }

        const orderKey = attr.commentId
          ? `comment-${attr.commentId}`
          : attr.orderId
          ? `order-${attr.orderId}`
          : `evt-${Date.now()}-${attr.productCode || ""}-${attr.quantity || 1}`;

        processedOrderEventsRef.current.add(orderKey);
        if (attr.commentId) processedOrderEventsRef.current.add(`comment-${attr.commentId}`);
        processedOrderEventsRef.current.add(commentSignature);

        setTimeout(() => {
          processedOrderEventsRef.current.delete(orderKey);
          if (attr.commentId) processedOrderEventsRef.current.delete(`comment-${attr.commentId}`);
          processedOrderEventsRef.current.delete(commentSignature);
        }, 15_000);

        // Play pleasant chime so user notices stock hold immediately
        playOrderSuccessChime();

        // Tìm sản phẩm trong danh sách
        let found: CustomerLiveProductItem | undefined = undefined;

        // 1. Khớp theo displayIndex ("1", "2") hoặc displayCode ("Mã 1", "Mã 2")
        if (attr.displayIndex) {
          const idx = parseInt(attr.displayIndex, 10);
          if (!isNaN(idx) && idx >= 1 && idx <= products.length) {
            found = products.find((p) => p.displayIndex === idx) || products[idx - 1];
          }
        }

        if (!found && attr.displayCode) {
          const cleanDisp = attr.displayCode.toLowerCase().trim();
          found = products.find(
            (p) =>
              Boolean(p.displayCode) &&
              (p.displayCode!.toLowerCase().trim() === cleanDisp ||
                cleanDisp.includes(p.displayCode!.toLowerCase().trim()))
          );
        }

        // 2. Khớp trực tiếp mã kho code hoặc id
        if (!found && attr.productCode) {
          found = products.find(
            (p) =>
              p.code.toUpperCase() === attr.productCode.toUpperCase() ||
              p.id === attr.productCode
          );
        }

        // 3. Trích xuất số thứ tự từ productCode (VD: "SP01" -> 1, "Mã 2" -> 2)
        if (!found && attr.productCode) {
          const numMatch = attr.productCode.match(/(?:sp|mã\s*(?:số)?|số|#)?\s*0*(\d+)/i);
          if (numMatch) {
            const idx = parseInt(numMatch[1], 10);
            if (idx >= 1 && idx <= products.length) {
              found = products.find((p) => p.displayIndex === idx) || products[idx - 1];
            }
          }
        }

        // 4. Khớp theo tên sản phẩm
        if (!found && attr.productName) {
          found = products.find(
            (p) =>
              p.name.toLowerCase().includes(attr.productName.toLowerCase()) ||
              attr.productName.toLowerCase().includes(p.name.toLowerCase())
          );
        }

        // 5. Khớp theo biến thể SKU con
        if (!found && (attr.productCode || attr.variantName)) {
          found = products.find((p) =>
            p.variants?.some(
              (v) =>
                (attr.productCode && v.skuCode.toUpperCase() === attr.productCode.toUpperCase()) ||
                (attr.variantName && v.name.toLowerCase().includes(attr.variantName.toLowerCase()))
            )
          );
        }

        // 6. Tự động phục hồi đối tượng sản phẩm nếu không có trong products hiện thời
        if (!found && (attr.productCode || attr.displayCode || attr.productName)) {
          const fallbackDisplayIndex = attr.displayIndex
            ? parseInt(attr.displayIndex, 10)
            : 1;
          const fallbackDisplayCode =
            attr.displayCode ||
            (fallbackDisplayIndex ? `Mã ${fallbackDisplayIndex}` : attr.productCode || "Sản phẩm");
          const fallbackPrice = Number(attr.price) || 199000;

          found = {
            id: attr.productId || attr.productCode || `prod-ai-${Date.now()}`,
            code: attr.productCode || fallbackDisplayCode,
            displayCode: fallbackDisplayCode,
            displayIndex: fallbackDisplayIndex || 1,
            name: attr.productName || `Sản phẩm (${fallbackDisplayCode})`,
            price: fallbackPrice,
            stock: 99,
            soldCount: 1,
            sizes: attr.size ? [attr.size] : ["Tiêu chuẩn"],
            variants: [
              {
                id: `var-${Date.now()}`,
                skuCode: attr.productCode || fallbackDisplayCode,
                name:
                  attr.variantName ||
                  (attr.color && attr.size
                    ? `${attr.color} · ${attr.size}`
                    : attr.color || attr.size || "Tiêu chuẩn"),
                price: fallbackPrice,
                stock: 99,
              },
            ],
          };
        }

        const quantity = Number(attr.quantity) || 1;
        const deltaQuantity =
          attr.deltaQuantity !== undefined ? Number(attr.deltaQuantity) || quantity : undefined;

        if (found) {
          handleAddToCart(
            found,
            {
              variantLabel: attr.variantName,
              color: attr.color,
              size: attr.size,
              quantity: deltaQuantity ?? quantity,
              serverCumulativeQty: deltaQuantity !== undefined ? quantity : undefined,
              toastQuantity: deltaQuantity ?? quantity,
            },
            deltaQuantity ?? quantity
          );
        }

        if (
          isRealLiveSession &&
          isValidUuid(activeLivestreamId) &&
          currentUser &&
          layTokenKhach()
        ) {
          void cartApi
            .get(activeLivestreamId)
            .then((serverCart) => {
              if (!serverCart?.items?.length) return;
              setPersonalCart((prev) => mergeServerCartToLocal(prev, serverCart, products));
            })
            .catch(() => undefined);
        }

        // Lưu thông tin AI chốt đơn & giữ tồn kho (KHÔNG tự động mở popup để tránh che video livestream)
        setAiOrderModalData({
          orderId: attr.orderId || "",
          orderCode: attr.orderCode || "",
          confirmToken: attr.confirmToken || "",
          productCode: attr.productCode || found?.code || "",
          productName: attr.productName || found?.name || "Sản phẩm livestream",
          variantName: attr.variantName,
          color: attr.color,
          size: attr.size,
          quantity: quantity,
          price: Number(attr.price) || found?.price || 0,
          totalAmount:
            Number(attr.totalAmount) ||
            (Number(attr.price) || found?.price || 0) * quantity,
          holdExpiresAt:
            attr.holdExpiresAt ||
            new Date(Date.now() + 2 * 60 * 1000).toISOString(),
          customerName: attr.customerName,
          customerPhone: attr.customerPhone || attr.phone,
          customerAddress: attr.customerAddress || attr.address,
        });

        // Tự động điền sẵn thông tin người nhận nếu bình luận/tài khoản có sẵn
        if (attr.customerName && !customerName) {
          setCustomerName(attr.customerName);
        }
        if ((attr.customerPhone || attr.phone) && !customerPhone) {
          setCustomerPhone(attr.customerPhone || attr.phone);
        }
        if ((attr.customerAddress || attr.address) && !customerAddress) {
          setCustomerAddress(attr.customerAddress || attr.address);
        }
      }
    };

    window.addEventListener("liveorder:order_detected", handleOrderDetected);
    return () => {
      window.removeEventListener("liveorder:order_detected", handleOrderDetected);
    };
  }, [
    currentUser,
    customerName,
    currentViewerUsername,
    currentViewerUserId,
    products,
    handleAddToCart,
    customerAddress,
    customerPhone,
    activeLivestreamId,
    isRealLiveSession,
  ]);

  // Giữ nguyên aiOrderModalData đang đếm ngược khi người dùng gõ lại bình luận thiếu/sai cú pháp
  // (tương đồng với CustomerLiveChat: chỉ ẩn khi hết giờ giữ kho hoặc người dùng bấm đóng).

  const handleSignOut = () => {
    try {
      const currentRole = localStorage.getItem("user_role");
      localStorage.removeItem("auth_user");
      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");
      localStorage.removeItem("user_role");
      if (currentRole === "customer") {
        localStorage.removeItem("admin_access_token");
        localStorage.removeItem("admin_refresh_token");
        localStorage.removeItem("admin_user");
      }
      window.dispatchEvent(new Event("storage"));
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setCustomerName("");
    setCustomerPhone("");
    setCustomerAddress("");
    setCustomerNote("");
    setIsPersonalCartOpen(false);
    setCheckoutProduct(null);
    setManThanhToan(null);

    const guestKey = getLiveCartStorageKey(livestreamId, null, guestViewerId);
    loadedCartKeyRef.current = guestKey;
    setPersonalCart([]);
  };

  const handleLoginSuccess = (user: CustomerAuthUser) => {
    setCurrentUser(user);
    setCustomerName(user.full_name);

    // Load user's saved cart cleanly after authentication
    const userKey = getLiveCartStorageKey(livestreamId, user, guestViewerId);
    const userItems = loadCartFromStorage(userKey, products, legacyCartStorageKey);

    loadedCartKeyRef.current = userKey;
    setPersonalCart(userItems);
    try {
      localStorage.setItem(userKey, JSON.stringify(userItems));
    } catch {
      // ignore
    }
  };

  const handleOpenDetailModal = (
    product: CustomerLiveProductItem,
    notice?: string,
    defaultQty = 1,
    initialColor?: string | null,
    initialSize?: string | null,
    variantLabel?: string | null
  ) => {
    setSelectedProduct(product);
    setClarifyNotice(notice || null);
    setDetailModalQuantity(defaultQty > 0 ? defaultQty : 1);
    const opts = parseProductOptions(product);

    let chosenColor: string | null = null;
    let chosenSize: string | null = null;

    // 1. Tìm màu sắc từ initialColor (khớp tuyệt đối hoặc mờ/chứa chuỗi)
    const rawColor = (initialColor || "").trim().toLowerCase();
    if (rawColor) {
      const found = opts.colors.find(
        (c) =>
          c.name.toLowerCase() === rawColor ||
          c.name.toLowerCase().includes(rawColor) ||
          rawColor.includes(c.name.toLowerCase())
      );
      if (found) {
        chosenColor = found.name;
      }
    }

    // 2. Nếu chưa có màu, trích xuất từ variantLabel (VD: "Hồng pastel · M")
    if (!chosenColor && variantLabel) {
      const lowerLabel = variantLabel.toLowerCase();
      const found = opts.colors.find(
        (c) =>
          lowerLabel.includes(c.name.toLowerCase()) ||
          c.name.toLowerCase().includes(lowerLabel)
      );
      if (found) {
        chosenColor = found.name;
      }
    }

    // 3. Fallback màu đầu tiên nếu chưa chọn
    if (!chosenColor) {
      chosenColor = opts.colors[0]?.name || null;
    }

    // 4. Tìm size từ initialSize
    const rawSize = (initialSize || "").replace(/^size\s+/i, "").trim().toLowerCase();
    if (rawSize) {
      const found = opts.sizes.find(
        (s) =>
          s.toLowerCase() === rawSize ||
          s.toLowerCase().includes(rawSize) ||
          rawSize.includes(s.toLowerCase())
      );
      if (found) {
        chosenSize = found;
      }
    }

    // 5. Nếu chưa có size, trích xuất từ variantLabel
    if (!chosenSize && variantLabel) {
      const directVariant = (product.variants || []).find(
        (v) =>
          v.name.toLowerCase().trim() === variantLabel?.toLowerCase().trim() ||
          v.skuCode.toLowerCase().trim() === variantLabel?.toLowerCase().trim()
      );
      if (directVariant) {
        const parsed = parseProductOptions({ ...product, variants: [directVariant] });
        if (parsed.sizes[0]) chosenSize = parsed.sizes[0];
      } else {
        const lowerLabel = variantLabel.toLowerCase();
        const found = opts.sizes.find((s) => matchOptionToken(lowerLabel, s));
        if (found) {
          chosenSize = found;
        }
      }
    }

    // 6. Fallback size đầu tiên nếu chưa chọn
    if (!chosenSize) {
      chosenSize = opts.sizes[0] || null;
    }

    // 7. Đảm bảo tổ hợp (chosenColor, chosenSize) có sẵn hàng
    if (chosenColor && chosenSize && !opts.isCombinationAvailable(chosenColor, chosenSize)) {
      const availSize = opts.sizes.find((s) => opts.isCombinationAvailable(chosenColor, s));
      if (availSize) {
        chosenSize = availSize;
      } else {
        const availColor = opts.colors.find((c) => opts.isCombinationAvailable(c.name, chosenSize));
        if (availColor) {
          chosenColor = availColor.name;
        }
      }
    }

    setDetailModalColor(chosenColor);
    setDetailModalSize(chosenSize);
  };

  const handleOpenCheckout = (
    product: CustomerLiveProductItem,
    preferredVariantLabelOrOptions?:
      | string
      | {
          quantity?: number;
          variantLabel?: string;
          color?: string;
          size?: string;
          customerName?: string;
          customerPhone?: string;
          customerAddress?: string;
          customerNote?: string;
        }
  ) => {
    if (!ensureCustomerAuth()) return;
    setCheckoutProduct(product);

    let targetQuantity: number = 1;
    let targetVariantLabel: string | undefined = undefined;
    let targetColor: string | null = null;
    let targetSize: string | null = null;

    if (typeof preferredVariantLabelOrOptions === "string") {
      targetVariantLabel = preferredVariantLabelOrOptions;
    } else if (preferredVariantLabelOrOptions) {
      if (
        preferredVariantLabelOrOptions.quantity &&
        preferredVariantLabelOrOptions.quantity > 0
      ) {
        targetQuantity = preferredVariantLabelOrOptions.quantity;
      }
      targetVariantLabel = preferredVariantLabelOrOptions.variantLabel;
      targetColor = preferredVariantLabelOrOptions.color || null;
      targetSize = preferredVariantLabelOrOptions.size || null;

      if (preferredVariantLabelOrOptions.customerName && !customerName) {
        setCustomerName(preferredVariantLabelOrOptions.customerName);
      }
      if (preferredVariantLabelOrOptions.customerPhone && !customerPhone) {
        setCustomerPhone(preferredVariantLabelOrOptions.customerPhone);
      }
      if (preferredVariantLabelOrOptions.customerAddress && !customerAddress) {
        setCustomerAddress(preferredVariantLabelOrOptions.customerAddress);
      }
      if (preferredVariantLabelOrOptions.customerNote && !customerNote) {
        setCustomerNote(preferredVariantLabelOrOptions.customerNote);
      }
    }

    // Nếu không truyền tùy chọn riêng, tự động kiểm tra xem có dữ liệu AI giữ kho cho sản phẩm này không
    if (aiOrderModalData) {
      const isProductMatch =
        aiOrderModalData.productCode.toUpperCase() === product.code.toUpperCase() ||
        aiOrderModalData.productName.toLowerCase().includes(product.name.toLowerCase()) ||
        product.name.toLowerCase().includes(aiOrderModalData.productName.toLowerCase());

      if (isProductMatch) {
        if (!preferredVariantLabelOrOptions || typeof preferredVariantLabelOrOptions === "string") {
          if (aiOrderModalData.quantity > 0) {
            targetQuantity = aiOrderModalData.quantity;
          }
        }
        if (!targetColor && aiOrderModalData.color) {
          targetColor = aiOrderModalData.color;
        }
        if (!targetSize && aiOrderModalData.size) {
          targetSize = aiOrderModalData.size;
        }
        if (!targetVariantLabel && aiOrderModalData.variantName) {
          targetVariantLabel = aiOrderModalData.variantName;
        }
        if (aiOrderModalData.customerName && !customerName) {
          setCustomerName(aiOrderModalData.customerName);
        }
        if (aiOrderModalData.customerPhone && !customerPhone) {
          setCustomerPhone(aiOrderModalData.customerPhone);
        }
        if (aiOrderModalData.customerAddress && !customerAddress) {
          setCustomerAddress(aiOrderModalData.customerAddress);
        }
      }
    }

    setOrderQuantity(targetQuantity);

    const opts = parseProductOptions(product);
    let chosenColor = opts.colors[0]?.name || null;
    let chosenSize = opts.sizes[0] || null;

    // 1. Khớp màu sắc chính xác hoặc mờ
    if (targetColor) {
      const lowerCol = targetColor.toLowerCase().trim();
      const matchedColor = opts.colors.find(
        (c) =>
          c.name.toLowerCase() === lowerCol ||
          c.name.toLowerCase().includes(lowerCol) ||
          lowerCol.includes(c.name.toLowerCase())
      );
      if (matchedColor) chosenColor = matchedColor.name;
    }

    // 2. Khớp size chính xác
    if (targetSize) {
      const cleanSize = targetSize.replace(/^size\s+/i, "").trim().toLowerCase();
      const matchedSize = opts.sizes.find(
        (s) =>
          s.toLowerCase() === cleanSize ||
          s.toLowerCase() === targetSize.toLowerCase().trim()
      );
      if (matchedSize) chosenSize = matchedSize;
    }

    // 3. Fallback từ variantLabel (ví dụ "Trắng · M" hoặc "Size L")
    if (targetVariantLabel) {
      const directVariant = (product.variants || []).find(
        (v) =>
          v.name.toLowerCase().trim() === targetVariantLabel?.toLowerCase().trim() ||
          v.skuCode.toLowerCase().trim() === targetVariantLabel?.toLowerCase().trim()
      );
      if (directVariant) {
        const parsed = parseProductOptions({ ...product, variants: [directVariant] });
        if (parsed.colors[0]?.name && !targetColor) chosenColor = parsed.colors[0].name;
        if (parsed.sizes[0] && !targetSize) chosenSize = parsed.sizes[0];
      } else {
        const lower = targetVariantLabel.toLowerCase();
        if (!targetColor) {
          const matchedColor = opts.colors.find((c) =>
            lower.includes(c.name.toLowerCase())
          );
          if (matchedColor) chosenColor = matchedColor.name;
        }
        if (!targetSize) {
          const matchedSize = opts.sizes.find((s) => matchOptionToken(lower, s));
          if (matchedSize) chosenSize = matchedSize;
        }
      }
    }

    // Nếu sự kết hợp màu & size không khả dụng, chọn size đầu tiên khả dụng với màu đó
    if (chosenColor && chosenSize && !opts.isCombinationAvailable(chosenColor, chosenSize)) {
      if (targetSize && !targetColor) {
        // Ưu tiên size người dùng đã chọn: tìm màu có sẵn size này
        const colorWithThisSize = opts.colors.find((c) =>
          opts.isCombinationAvailable(c.name, chosenSize)
        );
        if (colorWithThisSize) {
          chosenColor = colorWithThisSize.name;
        } else {
          const firstAvail = opts.sizes.find((s) =>
            opts.isCombinationAvailable(chosenColor, s)
          );
          if (firstAvail) chosenSize = firstAvail;
        }
      } else {
        const firstAvail = opts.sizes.find((s) =>
          opts.isCombinationAvailable(chosenColor, s)
        );
        if (firstAvail) chosenSize = firstAvail;
      }
    }

    setCheckoutSelectedColor(chosenColor);
    setCheckoutSelectedSize(chosenSize);

    const matchedVariant = opts.findVariant(chosenColor, chosenSize);
    setSelectedVariant(matchedVariant || null);
    setSelectedSize(
      matchedVariant?.name ||
        (chosenColor && chosenSize
          ? `${chosenColor} · ${chosenSize}`
          : chosenSize || "Tiêu chuẩn")
    );
    setOrderSuccessInfo(null);
  };

  const handleUpdateCartQuantity = (itemId: string, newQuantity: number) => {
    if (newQuantity <= 0) {
      handleRemoveCartItem(itemId);
      return;
    }
    const target = personalCart.find((item) => item.id === itemId);
    const clampedQty = target ? Math.min(target.maxStock, newQuantity) : newQuantity;

    setPersonalCart((prev) =>
      prev.map((item) =>
        item.id === itemId
          ? { ...item, quantity: Math.min(item.maxStock, newQuantity) }
          : item
      )
    );

    if (target?.serverItemId && livestreamThat && layTokenKhach()) {
      void cartApi
        .setQuantity(target.serverItemId, clampedQty)
        .then((updatedCart) => {
          if (updatedCart?.items?.length) {
            setPersonalCart((prev) =>
              prev.map((item) =>
                item.id === itemId
                  ? { ...item, serverSyncedQty: clampedQty }
                  : item
              )
            );
          }
        })
        .catch(() => undefined);
    }
  };

  const handleRemoveCartItem = (itemId: string) => {
    const target = personalCart.find((item) => item.id === itemId);
    setPersonalCart((prev) => prev.filter((item) => item.id !== itemId));
    if (target?.serverItemId && livestreamThat && layTokenKhach()) {
      void cartApi.remove(target.serverItemId).catch(() => undefined);
    }
  };

  const handleClearCart = () => {
    const serverIds = personalCart
      .map((item) => item.serverItemId)
      .filter((id): id is string => Boolean(id));
    setPersonalCart([]);
    if (serverIds.length > 0 && livestreamThat && layTokenKhach()) {
      for (const serverId of serverIds) {
        void cartApi.remove(serverId).catch(() => undefined);
      }
    }
  };

  const handleConfirmCartCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (checkoutCartItems.length === 0) return;
    if (!customerName.trim() || !customerPhone.trim() || !customerAddress.trim())
      return;

    const totalQty = checkoutCartItems.reduce((sum, item) => sum + item.quantity, 0);

    const itemsSummary = checkoutCartItems
      .map(
        (i) =>
          `${i.displayCode || i.name} (${[i.selectedColor, i.selectedSize ? `Size ${i.selectedSize}` : null]
            .filter(Boolean)
            .join(" ")}) x${i.quantity}`
      )
      .join(", ");

    const baoChat = () => {
      if (!sendChatNotification) return;
      sendMessage?.(
        `🎉 ${customerName} vừa chốt thành công đơn hàng gộp ${totalQty} món từ giỏ hàng livestream!`
      );
    };
    const checkedOutIds = new Set(checkoutCartItems.map((i) => i.id));
    const donDaDat = () => {
      // Chỉ xoá các mặt hàng ĐÃ ĐƯỢC CHỌN thanh toán
      setPersonalCart((prev) => prev.filter((i) => !checkedOutIds.has(i.id)));
      setCheckoutCartItems([]);
      setIsCartCheckoutOpen(false);
    };

    const simulatedOrderCode = generateOrderCode("ORD-CART");
    baoChat();

    const totalAmount = checkoutCartItems.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

    setOrderSuccessInfo({
      orderCode: simulatedOrderCode,
      productName: `Đơn hàng gộp ${totalQty} sản phẩm (${itemsSummary})`,
      productSize: "Gộp đơn livestream",
      quantity: totalQty,
      totalAmount: totalAmount,
    });

    donDaDat();
  };

  const handleConfirmQuickOrder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutProduct) return;
    if (!customerName.trim() || !customerPhone.trim() || !customerAddress.trim())
      return;

    const variantTokens: string[] = [];
    if (checkoutSelectedColor) variantTokens.push(checkoutSelectedColor);
    if (checkoutSelectedSize) variantTokens.push(`Size ${checkoutSelectedSize}`);
    const variantLabel = variantTokens.length > 0
      ? variantTokens.join(" • ")
      : selectedVariant?.name || selectedSize;

    const opts = parseProductOptions(checkoutProduct);
    const activeCheckoutVariant =
      opts.findVariant(checkoutSelectedColor, checkoutSelectedSize) || selectedVariant;

    const pIdx = products.findIndex((p) => p.id === checkoutProduct.id);
    const displayLabel = pIdx >= 0 ? `Mã ${pIdx + 1}` : checkoutProduct.code;
    const baoChat = () => {
      if (!sendChatNotification) return;
      sendMessage?.(
        `🎉 ${customerName} vừa đặt mua thành công ${checkoutProduct.name} (${displayLabel} - ${variantLabel} x${orderQuantity})!`
      );
    };

    const simulatedOrderCode = generateOrderCode("ORD");
    baoChat();

    setOrderSuccessInfo({
      orderCode: simulatedOrderCode,
      productName: checkoutProduct.name,
      productSize: variantLabel,
      quantity: orderQuantity,
      totalAmount: (activeCheckoutVariant?.price || checkoutProduct.price) * orderQuantity,
    });
  };

  // Sync props if changed
  useEffect(() => {
    if (playbackUrl) {
      queueMicrotask(() => {
        setActivePlaybackUrl(playbackUrl);
      });
    }
  }, [playbackUrl]);

  // Load real livestream session from backend if UUID or if currently LIVE
  useEffect(() => {
    let isCancelled = false;

    async function loadStreamSession() {
      try {
        // 1. If explicit UUID livestreamId provided: fetch its detail
        if (livestreamId && isValidUuid(livestreamId)) {
          const detail = await getLivestreamDetail(livestreamId);
          if (isCancelled) return;

          setActiveLivestreamId(detail.id);
          if (detail.shopName) {
            setShopName(detail.shopName);
          }
          // Ưu tiên playbackUrl được truyền trực tiếp (từ query param hoặc tham số)
          if (playbackUrl) {
            setActivePlaybackUrl(playbackUrl);
            setSessionStatus("live");
          } else if (detail.playbackUrl) {
            setActivePlaybackUrl(detail.playbackUrl);
          }
          if (detail.title) {
            setSessionTitle(detail.title);
          }
          if (!playbackUrl && detail.status) {
            setSessionStatus(detail.status);
          }
          if (detail.replayUrl) {
            setSessionReplayUrl(detail.replayUrl);
          }
          setIsRealLiveSession(true);

          if (detail.products && detail.products.length > 0) {
            const mapped = detail.products.map(mapBackendProductToLiveItem);
            setProducts(mapped);
          }
          return;
        }

        // 2. If no explicit livestreamId passed, check if any session is currently LIVE in backend
        if (!livestreamId) {
          const liveList = await getLivestreams({
            status: "live",
            limit: 1,
          }).catch(() => null);
          if (isCancelled) return;

          if (
            liveList &&
            liveList.rawItems &&
            liveList.rawItems.length > 0
          ) {
            const currentLive = liveList.rawItems[0];
            setActiveLivestreamId(currentLive.id);
            if (currentLive.shopName) {
              setShopName(currentLive.shopName);
            }
            if (currentLive.playbackUrl) {
              setActivePlaybackUrl(currentLive.playbackUrl);
            }
            if (currentLive.title) {
              setSessionTitle(currentLive.title);
            }
            setIsRealLiveSession(true);

            // Fetch detail for products if available
            try {
              const liveDetail = await getLivestreamDetail(currentLive.id);
              if (liveDetail.shopName) {
                setShopName(liveDetail.shopName);
              }
              if (
                !isCancelled &&
                liveDetail.products &&
                liveDetail.products.length > 0
              ) {
                const mapped = liveDetail.products.map(mapBackendProductToLiveItem);
                setProducts(mapped);
              }
            } catch {
              // Ignore product fetch fallback to demo
            }
          }
        }
      } catch (err) {
        console.warn(
          "[CustomerLiveView] Could not load backend livestream session:",
          err
        );
      }
    }

    loadStreamSession();

    return () => {
      isCancelled = true;
    };
  }, [livestreamId, playbackUrl]);

  // Đồng bộ trạng thái ghim/bỏ ghim sản phẩm thời gian thực từ Studio/Backend
  useEffect(() => {
    if (!livestreamId || !isValidUuid(livestreamId)) return;

    const syncInterval = setInterval(async () => {
      try {
        const detail = await getLivestreamDetail(livestreamId);
        if (detail.shopName) {
          setShopName((prev) => (prev !== detail.shopName ? detail.shopName! : prev));
        }
        if (detail.products && detail.products.length > 0) {
          setProducts((prev) => {
            const mapped = detail.products.map(mapBackendProductToLiveItem);

            const prevPinnedId = prev.find((x) => x.isPinned)?.id;
            const newPinnedId = mapped.find((x) => x.isPinned)?.id;

            if (prevPinnedId !== newPinnedId || prev.length !== mapped.length) {
              console.info(
                "[CustomerLiveView] Đã đồng bộ sản phẩm ghim mới từ Studio:",
                newPinnedId ?? "Không có sản phẩm ghim"
              );
              return mapped;
            }
            return prev;
          });
        }
      } catch {
        // Bỏ qua lỗi ngầm khi polling
      }
    }, 3500);

    return () => clearInterval(syncInterval);
  }, [livestreamId]);

  const heroProduct =
    products.find((p) => p.isPinned) || null;

  // Hook IVS Chat for Customer / Viewer (role: VIEWER)
  const { chatMessages, sendMessage, connectionState } = useIvsChat({
    livestreamId: activeLivestreamId,
    userId: currentViewerUserId,
    username: currentViewerUsername,
    role: "VIEWER",
    autoConnect: true,
  });

  const availableCodes = useMemo(
    () => products.map((_, idx) => `Mã ${idx + 1}`),
    [products],
  );

  const handleCustomerSendMessage = useCallback(
    async (content: string) => {
      if (!ensureCustomerAuth()) return;

      recentSentCommentsRef.current.push({
        text: content.trim().toLowerCase(),
        time: Date.now(),
      });
      if (recentSentCommentsRef.current.length > 10) {
        recentSentCommentsRef.current.shift();
      }
      // Gửi bình luận lên Backend Commerce -> SQS -> AI Worker để xử lý theo đúng luồng hệ thống.
      // Tuyệt đối không tự ý chốt đơn lạc quan ở Client khi chưa có kết quả xác nhận tồn kho từ Server/AI Worker.
      await sendMessage(content);
    },
    [ensureCustomerAuth, sendMessage]
  );

  // #9 Smooth scroll & highlight input when syntax selected
  const handleSelectSyntax = (syntax: string) => {
    setChatInput(syntax);
    if (!ensureCustomerAuth()) return;
    chatInputRef.current?.focus();
    setHighlightFlash(true);
    setTimeout(() => setHighlightFlash(false), 800);

    // Smooth scroll down to chat on mobile
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      chatSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  };

  return (
    <div className="h-screen h-[100dvh] flex flex-col overflow-hidden bg-background text-on-surface antialiased relative">
      {/* 1. TOP NAVIGATION BAR */}
      <CustomerLiveHeader
        shopName={shopName}
        isVerified={true}
        cartCount={daGan ? personalCart.reduce((sum, item) => sum + item.quantity, 0) : 0}
        onOpenCart={handleOpenPersonalCart}
        currentUser={daGan ? currentUser : null}
        onRequestLogin={() => setIsAuthDialogOpen(true)}
        onSignOut={handleSignOut}
      />

      {/* 2. MAIN VIEWPORT (SPLIT LAYOUT ON DESKTOP, NATURAL STACK ON MOBILE) */}
      <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* LEFT & CENTER: VIDEO CANVAS + PINNED & LIVE PRODUCTS */}
        <section
          className={`w-full lg:flex-1 min-h-0 min-w-0 bg-background lg:border-r border-outline-variant/30 flex flex-col ${
            mobileViewTab === "products"
              ? "flex-1 overflow-y-auto custom-scrollbar pb-16"
              : "flex-none lg:flex-1 lg:overflow-y-auto lg:custom-scrollbar"
          }`}
        >
          {/* Video Player with Floating Pinned Product Card & Fullscreen Cart/Chat */}
          <CustomerLivePlayer
            title={sessionTitle}
            playbackUrl={activePlaybackUrl}
            viewerCount={
              isRealLiveSession
                ? isViewerCountConnected
                  ? liveViewerCount
                  : Math.max(1, liveViewerCount)
                : liveViewerCount > 1
                ? liveViewerCount
                : 2845
            }
            likesCount={liveLikesCount}
            onSendLike={sendLike}
            hostName={shopName}
            hostSubtitle={sessionTitle}
            pinnedProduct={heroProduct || undefined}
            onBuyPinnedProduct={(syntax) => handleSelectSyntax(syntax)}
            onViewPinnedProductDetails={(p) => setSelectedProduct(p)}
            onQuickOrder={handleOpenCheckout}
            onAddToCart={handleCustomerAddToCart}
            isRealLiveSession={isRealLiveSession}
            sessionStatus={sessionStatus}
            replayUrl={sessionReplayUrl}
            products={products}
            chatMessages={chatMessages}
            onSendMessage={handleCustomerSendMessage}
            availableCodes={availableCodes}
            currentUser={daGan ? currentUser : null}
            onRequestLogin={() => setIsAuthDialogOpen(true)}
            onFullscreenChange={setIsPlayerFullscreen}
            aiHoldOrder={aiOrderModalData}
            aiCountdownSeconds={aiCountdownSeconds}
            onCloseAiHoldOrder={() => setAiOrderModalData(null)}
            onOpenCartFromHold={() => {
              setAiOrderModalData(null);
              handleOpenPersonalCart();
            }}
            onOpenCheckoutFromHold={() => {
              if (!aiOrderModalData) return;
              const targetCode = aiOrderModalData.productCode;
              const found =
                products.find((p) => p.code.toUpperCase() === targetCode.toUpperCase()) ||
                products.find((p) => p.name.toLowerCase().includes(aiOrderModalData.productName.toLowerCase())) ||
                products[0];

              if (found) {
                handleOpenCheckout(found, {
                  quantity: aiOrderModalData.quantity,
                  variantLabel: aiOrderModalData.variantName,
                  color: aiOrderModalData.color,
                  size: aiOrderModalData.size,
                  customerName: aiOrderModalData.customerName,
                  customerPhone: aiOrderModalData.customerPhone,
                  customerAddress: aiOrderModalData.customerAddress,
                });
              } else {
                setIsPersonalCartOpen(true);
              }
            }}
          />

          {/* Mobile Tab Switcher between Products and Chat (Screens < 1024px) */}
          <div className="lg:hidden flex items-center bg-surface-container-lowest border-y border-outline-variant/40 text-[11px] sm:text-xs shrink-0 sticky top-0 z-20 shadow-xs">
            <button
              type="button"
              onClick={() => setMobileViewTab("products")}
              className={`flex-1 py-2 sm:py-2.5 text-center font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition cursor-pointer ${
                mobileViewTab === "products"
                  ? "text-primary border-b-2 border-primary bg-primary/5"
                  : "text-outline hover:text-on-surface"
              }`}
            >
              <ShoppingBag className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span>Sản phẩm ({products.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileViewTab("chat")}
              className={`flex-1 py-2 sm:py-2.5 text-center font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition cursor-pointer ${
                mobileViewTab === "chat"
                  ? "text-primary border-b-2 border-primary bg-primary/5"
                  : "text-outline hover:text-on-surface"
              }`}
            >
              <MessageSquare className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span>Bình luận & Chốt đơn</span>
              {chatMessages && chatMessages.length > 0 && (
                <span className="text-[9px] sm:text-[10px] bg-primary/10 text-primary px-1.5 py-0.2 rounded-full font-bold">
                  {chatMessages.length}
                </span>
              )}
            </button>
          </div>

          {/* Pinned & Catalog Products: visible on desktop, or on mobile when mobileViewTab === "products" */}
          <div className={mobileViewTab === "products" ? "block" : "hidden lg:block"}>
            <CustomerLiveProducts
              products={products}
              pinnedProduct={heroProduct || undefined}
              onSelectSyntax={handleSelectSyntax}
              onViewProductDetails={handleOpenDetailModal}
              onQuickOrder={handleOpenCheckout}
              onAddToCart={handleCustomerAddToCart}
              onOpenCart={() => setIsOuterCartOpen(true)}
            />
          </div>
        </section>

        {/* RIGHT AREA: REALTIME LIVE CHAT & AI INTENT DETECTION: visible on desktop, or on mobile when mobileViewTab === "chat" */}
        <div
          ref={chatSectionRef}
          className={`w-full lg:w-[380px] xl:w-[420px] lg:h-full flex-col border-t lg:border-t-0 border-outline-variant/30 bg-surface-container-lowest min-h-0 overflow-hidden ${
            mobileViewTab === "chat" ? "flex flex-1" : "hidden lg:flex"
          }`}
        >
          <CustomerLiveChat
            messages={chatMessages}
            products={products}
            onSendMessage={handleCustomerSendMessage}
            inputText={chatInput}
            onInputChange={setChatInput}
            inputRef={chatInputRef}
            highlightFlash={highlightFlash}
            availableCodes={availableCodes}
            currentCustomerName={currentUser?.full_name || "Khách hàng"}
            currentUser={currentUser}
            onRequestLogin={() => setIsAuthDialogOpen(true)}
            onOpenOrderModal={(code, order) => {
              let prod = products.find((p) => p.code.toUpperCase() === code.toUpperCase());
              if (!prod) {
                const numMatch = code.match(/(?:mã\s*|#)?(\d+)/i);
                if (numMatch) {
                  const idx = parseInt(numMatch[1], 10);
                  if (idx >= 1 && idx <= products.length) {
                    prod = products[idx - 1];
                  }
                }
              }
              const targetProduct = prod || (heroProduct ?? undefined);
              if (targetProduct) {
                handleOpenCheckout(targetProduct, {
                  quantity: order?.quantity || aiOrderModalData?.quantity,
                  variantLabel: order?.variantName || aiOrderModalData?.variantName,
                  color: order?.color || aiOrderModalData?.color,
                  size: order?.size || aiOrderModalData?.size,
                  customerName: order?.customerName || aiOrderModalData?.customerName,
                  customerPhone: order?.customerPhone || aiOrderModalData?.customerPhone,
                  customerAddress: order?.customerAddress || aiOrderModalData?.customerAddress,
                });
              }
            }}
            onEditVariant={(code, order) => {
              let prod = products.find(
                (p) => p.code.toUpperCase() === code.toUpperCase() || p.id === code
              );
              if (!prod) {
                const numMatch = code.match(/(?:sp|mã\s*(?:số)?|số|#)?\s*0*(\d+)/i);
                if (numMatch) {
                  const idx = parseInt(numMatch[1], 10);
                  if (idx >= 1 && idx <= products.length) {
                    prod = products[idx - 1];
                  }
                }
              }
              const targetProduct = prod || (heroProduct ?? products[0]);
              if (targetProduct) {
                handleOpenDetailModal(
                  targetProduct,
                  `Thay đổi Màu sắc, Size hoặc Số lượng cho ${targetProduct.name}:`,
                  order.quantity || 1,
                  order.color,
                  order.size,
                  order.variantName
                );
              }
            }}
          />
        </div>
      </main>

      {/* #3 MOBILE STICKY PRODUCT BAR (chỉ hiển thị khi đang duyệt tab sản phẩm trên mobile) */}
      {heroProduct && mobileViewTab === "products" && (
        <MobileStickyProductBar
          product={heroProduct}
          onBuyNow={() => handleSelectSyntax(`Chốt ${heroProduct.displayCode || heroProduct.code} x1`)}
          onViewDetails={() => handleOpenDetailModal(heroProduct)}
          onAddToCart={() => handleCustomerAddToCart(heroProduct)}
        />
      )}

      {/* 3. PRODUCT DETAIL DIALOG */}
      <Dialog
        open={Boolean(selectedProduct)}
        footer={null}
        onClose={() => {
          setSelectedProduct(null);
          setClarifyNotice(null);
          setDetailModalQuantity(1);
          setDetailModalColor(null);
          setDetailModalSize(null);
        }}
        title={selectedProduct?.name ?? "Chi tiết sản phẩm"}
      >
        {selectedProduct && (() => {
          const detailOptions = parseProductOptions(selectedProduct);
          const activeDetailVariant = detailOptions.findVariant(detailModalColor, detailModalSize);
          const detailDisplayImage =
            (detailModalColor &&
              detailOptions.colors.find((c) => c.name === detailModalColor)?.imageUrl) ||
            activeDetailVariant?.imageUrl ||
            selectedProduct.imageUrl;

          const variantTokens: string[] = [];
          if (detailModalColor) variantTokens.push(detailModalColor);
          if (detailModalSize) variantTokens.push(`Size ${detailModalSize}`);
          const activeVariantLabel = variantTokens.length > 0 ? variantTokens.join(" • ") : null;

          const pIdx = products.findIndex((p) => p.id === selectedProduct.id);
          const displayCode = pIdx >= 0 ? `Mã ${pIdx + 1}` : (selectedProduct.displayCode || "Mã 1");
          const isDetailVariantUnavailable = Boolean(
            (detailModalColor && detailModalSize && !activeDetailVariant) ||
            (activeDetailVariant?.stock !== undefined && activeDetailVariant.stock <= 0)
          );

          return (
            <div className="space-y-4 pt-1">
              {clarifyNotice && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-950 text-xs flex items-center gap-2.5 shadow-2xs animate-in fade-in duration-200">
                  <Sparkles className="w-4 h-4 text-amber-600 flex-none animate-pulse" />
                  <span className="font-semibold leading-snug">{clarifyNotice}</span>
                </div>
              )}

              {/* Thông tin sản phẩm */}
              <div className="flex gap-4 items-start">
                <div className="w-24 h-24 rounded-lg overflow-hidden bg-surface-container-low flex-none border border-outline-variant/40 transition-all duration-300">
                  {detailDisplayImage ? (
                    <img
                      src={detailDisplayImage}
                      alt={selectedProduct.name}
                      className="w-full h-full object-cover transition-opacity duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-outline">
                      <ShoppingBag className="w-8 h-8" />
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <span className="bg-primary/10 text-primary font-mono font-bold text-xs px-2.5 py-0.5 rounded-md inline-block">
                    {displayCode}
                  </span>
                  <div className="flex items-baseline gap-2 mt-1.5">
                    <span className="text-lg font-bold text-primary">
                      {formatMoney(activeDetailVariant?.price || selectedProduct.price)}
                    </span>
                    {selectedProduct.originalPrice && selectedProduct.originalPrice > (activeDetailVariant?.price || selectedProduct.price) && (
                      <span className="text-xs text-outline line-through">
                        {formatMoney(selectedProduct.originalPrice)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-outline mt-0.5">
                    Kho còn:{" "}
                    {detailModalColor && detailModalSize && !activeDetailVariant ? (
                      <strong className="text-rose-600 font-bold">Hết hàng</strong>
                    ) : (
                      <>
                        <strong className="text-on-surface">
                          {activeDetailVariant?.stock ?? selectedProduct.stock}
                        </strong>{" "}
                        sản phẩm
                      </>
                    )}
                  </p>

                  {/* Lựa chọn Biến thể: Màu sắc & Size */}
                  <div className="mt-3 space-y-2">
                    {detailOptions.colors.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-bold text-on-surface min-w-[45px]">Màu:</span>
                        {detailOptions.colors.map((c) => {
                          const isSelected = detailModalColor === c.name;
                          const isColorAvailable = detailOptions.isCombinationAvailable(c.name, detailModalSize);
                          return (
                            <button
                              key={c.name}
                              type="button"
                              onClick={() => {
                                const nextColor = isSelected ? null : c.name;
                                setDetailModalColor(nextColor);
                                if (
                                  nextColor &&
                                  detailModalSize &&
                                  !detailOptions.isCombinationAvailable(nextColor, detailModalSize)
                                ) {
                                  setDetailModalSize(null);
                                }
                              }}
                              className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${
                                !isColorAvailable
                                  ? "opacity-40 bg-surface-container/50 border-dashed text-outline line-through"
                                  : isSelected
                                  ? "bg-primary text-white border-primary shadow-xs scale-105 font-bold"
                                  : "bg-surface-container text-on-surface-variant border-outline-variant/60 hover:border-primary/50"
                              }`}
                            >
                              {c.imageUrl && (
                                <img
                                  src={c.imageUrl}
                                  alt={c.name}
                                  className="w-4 h-4 rounded-full object-cover border border-white/50 flex-none"
                                />
                              )}
                              <span>{c.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {detailOptions.sizes.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-bold text-on-surface min-w-[45px]">Size:</span>
                        {detailOptions.sizes.map((s) => {
                          const isSelected = detailModalSize === s;
                          const isAvailable = detailOptions.isCombinationAvailable(detailModalColor, s);
                          return (
                            <button
                              key={s}
                              type="button"
                              disabled={!isAvailable}
                              onClick={() => {
                                if (!isAvailable) return;
                                setDetailModalSize((prev) => (prev === s ? null : s));
                              }}
                              className={`px-2.5 py-1 text-xs font-mono font-bold rounded-lg border transition-all ${
                                !isAvailable
                                  ? "opacity-35 bg-surface-container/50 border-dashed text-outline line-through cursor-not-allowed"
                                  : isSelected
                                  ? "bg-primary text-white border-primary shadow-xs scale-105 cursor-pointer"
                                  : "bg-surface-container text-on-surface-variant border-outline-variant/60 hover:border-primary/50 cursor-pointer"
                              }`}
                            >
                              {s}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Stepper Chọn Số Lượng */}
              <div className="flex items-center justify-between py-2.5 px-3 bg-surface-container-low rounded-xl border border-outline-variant/30 mt-3">
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-on-surface">Số lượng muốn chốt:</span>
                  <span className="text-[10.5px] text-outline">Giữ kho 2 phút sau khi thêm</span>
                </div>
                <div className="flex items-center border border-outline-variant/60 rounded-lg overflow-hidden bg-surface-container-lowest shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setDetailModalQuantity((q) => Math.max(1, q - 1))}
                    disabled={detailModalQuantity <= 1}
                    className="w-8 h-8 flex items-center justify-center hover:bg-surface-container text-on-surface disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    aria-label="Giảm số lượng"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-10 text-center font-bold text-xs font-mono text-on-surface select-none">
                    {detailModalQuantity}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setDetailModalQuantity((q) =>
                        Math.min(activeDetailVariant?.stock ?? selectedProduct.stock ?? 99, q + 1)
                      )
                    }
                    disabled={
                      detailModalQuantity >=
                      (activeDetailVariant?.stock ?? selectedProduct.stock ?? 99)
                    }
                    className="w-8 h-8 flex items-center justify-center hover:bg-surface-container text-on-surface disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    aria-label="Tăng số lượng"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Nút Hành Động Chuẩn E-Commerce & Playwright E2E */}
              <div className="flex flex-col gap-2 pt-3 border-t border-outline-variant/30">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!ensureCustomerAuth()) return;
                      const pref = activeVariantLabel || undefined;
                      handleAddToCart(
                        selectedProduct,
                        {
                          variantLabel: pref,
                          color: detailModalColor || undefined,
                          size: detailModalSize || undefined,
                          quantity: detailModalQuantity,
                        },
                        detailModalQuantity
                      );
                      if (typeof window !== "undefined") {
                        window.dispatchEvent(
                          new CustomEvent("liveorder:order_detected", {
                            detail: {
                              orderId: `ord-edit-${Date.now()}`,
                              orderCode: displayCode || selectedProduct.code,
                              productCode: displayCode || selectedProduct.code,
                              productName: selectedProduct.name,
                              variantName: pref || undefined,
                              color: detailModalColor || "",
                              size: detailModalSize || "",
                              quantity: String(detailModalQuantity),
                              price: String(activeDetailVariant?.price || selectedProduct.price),
                              totalAmount: String(
                                (activeDetailVariant?.price || selectedProduct.price) * detailModalQuantity
                              ),
                              customerName: currentUser?.full_name || customerName || "Khách hàng",
                              customerId: currentUser?.id,
                              holdExpiresAt: new Date(Date.now() + 2 * 60 * 1000).toISOString(),
                            },
                          })
                        );
                      }
                      setSelectedProduct(null);
                      setClarifyNotice(null);
                      setDetailModalQuantity(1);
                      setDetailModalColor(null);
                      setDetailModalSize(null);
                    }}
                    disabled={isDetailVariantUnavailable}
                    className={`flex-1 py-2.5 px-3 rounded-xl border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary font-bold text-xs flex items-center justify-center gap-1.5 transition-all active:scale-98 ${
                      isDetailVariantUnavailable ? "opacity-40 cursor-not-allowed" : "cursor-pointer"
                    }`}
                  >
                    <ShoppingCart className="w-4 h-4" />
                    <span>{clarifyNotice ? "Cập nhật & Thêm vào giỏ" : "Thêm vào giỏ"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isDetailVariantUnavailable}
                    onClick={() => {
                      const pref = activeVariantLabel || undefined;
                      const qty = detailModalQuantity;
                      const targetProd = selectedProduct;
                      const col = detailModalColor || undefined;
                      const sz = detailModalSize || undefined;
                      setSelectedProduct(null);
                      setClarifyNotice(null);
                      setDetailModalQuantity(1);
                      setDetailModalColor(null);
                      setDetailModalSize(null);
                      handleOpenCheckout(targetProd, {
                        variantLabel: pref,
                        color: col,
                        size: sz,
                        quantity: qty,
                      });
                    }}
                    className={`flex-1 py-2.5 px-3 rounded-xl bg-primary hover:bg-primary-container text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-98 ${
                      isDetailVariantUnavailable ? "opacity-40 cursor-not-allowed" : "cursor-pointer"
                    }`}
                  >
                    <Zap className="w-4 h-4 fill-amber-300 text-amber-300" />
                    <span>Đặt hàng ngay</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectSyntax(`${selectedProduct.code} x1`);
                      setSelectedProduct(null);
                      setDetailModalColor(null);
                      setDetailModalSize(null);
                    }}
                    className="text-xs text-primary font-bold hover:underline py-1 px-1 flex items-center gap-1 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Chốt ngay {selectedProduct.code}</span>
                  </button>

                  <Button
                    disabled
                    variant="secondary"
                    className="text-xs py-1 h-auto"
                  >
                    Đặt hàng — sắp có
                  </Button>
                </div>
              </div>
            </div>
          );
        })()}
      </Dialog>

      {/* 4. IN-LIVE QUICK ORDER DIALOG (POPUP ĐẶT HÀNG TRỰC TIẾP TRONG LIVESTREAM - TIKTOK SHOP STYLE) */}
      <Dialog
        open={Boolean(checkoutProduct) || Boolean(orderSuccessInfo)}
        onClose={() => {
          setCheckoutProduct(null);
          setOrderSuccessInfo(null);
        }}
        title={orderSuccessInfo ? "Đặt hàng thành công" : "Chọn biến thể & Đặt hàng nhanh"}
        footer={null}
      >
        <div className="pt-1 w-full">
          {orderSuccessInfo ? (
            /* Success State */
            <div className="text-center py-4 space-y-4">
              <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h4 className="text-base font-bold text-on-surface">
                  Đặt hàng thành công!
                </h4>
                <p className="text-xs text-outline mt-1">
                  Mã đơn hàng:{" "}
                  <span className="font-mono font-bold text-primary">
                    #{orderSuccessInfo.orderCode}
                  </span>
                </p>
              </div>

              <div className="bg-surface-container-low rounded-xl p-3 text-left space-y-2 text-xs border border-outline-variant/40">
                <div className="flex justify-between items-center pb-2 border-b border-outline-variant/30">
                  <span className="text-outline flex-none">Sản phẩm:</span>
                  <span className="font-semibold text-on-surface text-right break-words min-w-0">
                    {orderSuccessInfo.productName}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-outline">Phân loại đã chọn:</span>
                  <span className="font-bold text-primary">
                    {orderSuccessInfo.productSize}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-outline">Số lượng:</span>
                  <span className="font-bold text-on-surface">
                    x{orderSuccessInfo.quantity ?? orderQuantity}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-outline">Người nhận:</span>
                  <span className="font-medium text-on-surface">
                    {customerName} ({customerPhone})
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-outline flex-none">Giao tới:</span>
                  {/* Địa chỉ phải đọc được trọn vẹn, không cắt ba chấm. */}
                  <span className="font-medium text-on-surface text-right break-words min-w-0">
                    {customerAddress}
                  </span>
                </div>
                {orderSuccessInfo.totalAmount !== undefined && (
                  <div className="flex justify-between items-center pt-2 border-t border-outline-variant/30 text-sm font-bold">
                    <span>Tổng thanh toán:</span>
                    <span className="text-primary font-extrabold">
                      {formatMoney(orderSuccessInfo.totalAmount)}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-center gap-1.5 text-[11px] text-emerald-700 font-medium bg-emerald-50 py-1.5 px-3 rounded-lg border border-emerald-200">
                <ShieldCheck className="w-3.5 h-3.5 flex-none" />
                <span>Đơn hàng đã được ghi nhận và gửi thông báo tới Shop!</span>
              </div>

              {currentUser?.email && (
                <div className="flex items-center justify-center gap-1.5 text-[11px] text-blue-800 font-medium bg-blue-50/80 py-1.5 px-3 rounded-lg border border-blue-200">
                  <Mail className="w-3.5 h-3.5 flex-none text-blue-600" />
                  <span>Thông tin chi tiết đã được gửi tới Gmail: <strong className="font-mono text-primary">{currentUser.email}</strong></span>
                </div>
              )}

              <div className="pt-2">
                <Button
                  className="w-full"
                  onClick={() => {
                    setCheckoutProduct(null);
                    setOrderSuccessInfo(null);
                  }}
                >
                  Hoàn tất & Tiếp tục xem Live
                </Button>
              </div>
            </div>
          ) : checkoutProduct ? (() => {
            const checkoutOptions = parseProductOptions(checkoutProduct);
            const activeCheckoutVariant =
              checkoutOptions.findVariant(checkoutSelectedColor, checkoutSelectedSize) || selectedVariant;

            const checkoutDisplayImage =
              (checkoutSelectedColor &&
                checkoutOptions.colors.find((c) => c.name === checkoutSelectedColor)?.imageUrl) ||
              activeCheckoutVariant?.imageUrl ||
              checkoutProduct.imageUrl;

            const variantTokens: string[] = [];
            if (checkoutSelectedColor) variantTokens.push(checkoutSelectedColor);
            if (checkoutSelectedSize) variantTokens.push(`Size ${checkoutSelectedSize}`);
            const displayVariantLabel = variantTokens.length > 0 ? variantTokens.join(" • ") : "Tiêu chuẩn";

            return (
              <form onSubmit={handleConfirmQuickOrder} className="w-full space-y-3.5 p-0.5">
                {aiOrderModalData && (
                  <div className="p-3 rounded-xl bg-gradient-to-r from-amber-500/15 via-primary/10 to-emerald-500/15 border border-amber-400/40 flex items-center justify-between text-xs shadow-xs animate-in fade-in duration-200">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center flex-none font-bold shadow-xs">
                        <Sparkles className="w-4 h-4 animate-pulse" />
                      </div>
                      <div className="min-w-0">
                        <span className="font-bold text-on-surface block text-xs truncate">
                          AI đã giữ tồn kho thành công! • Mã đơn: <span className="font-mono text-primary font-extrabold">{aiOrderModalData.orderCode || "DRAFT"}</span>
                        </span>
                        <span className="text-[11px] text-outline block">
                          Điền thông tin bên dưới để hoàn tất giao hàng tận nơi.
                        </span>
                      </div>
                    </div>
                    <div className="text-right flex-none pl-2">
                      <div className="font-mono font-extrabold text-rose-600 text-xs flex items-center gap-1 justify-end">
                        <Clock className="w-3.5 h-3.5 text-rose-500 animate-pulse" />
                        <span>
                          {Math.floor(aiCountdownSeconds / 60)}:{String(aiCountdownSeconds % 60).padStart(2, "0")}
                        </span>
                      </div>
                      <span className="text-[10px] text-emerald-700 font-semibold block">Đã khóa tồn kho</span>
                    </div>
                  </div>
                )}
                  {/* Header: Product Preview Card with dynamic color image */}
                  <div className="flex gap-3 items-center bg-surface-container-low p-2.5 rounded-xl border border-outline-variant/40">
                    <div className="w-16 h-16 rounded-lg overflow-hidden bg-white flex-none border border-outline-variant/30 transition-all duration-300">
                      {checkoutDisplayImage ? (
                        <img
                          src={checkoutDisplayImage}
                          alt={checkoutProduct.name}
                          className="w-full h-full object-cover transition-opacity duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-primary/10 text-primary">
                          <ShoppingBag className="w-6 h-6" />
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="bg-amber-100 text-amber-800 text-[10px] font-mono font-bold px-1.5 py-0.2 rounded">
                          {products.findIndex((p) => p.id === checkoutProduct.id) >= 0 ? products.findIndex((p) => p.id === checkoutProduct.id) + 1 : checkoutProduct.code}
                        </span>
                        {checkoutProduct.discountPercent && (
                          <span className="bg-rose-100 text-rose-700 text-[10px] font-bold px-1.5 py-0.2 rounded">
                            -{checkoutProduct.discountPercent}%
                          </span>
                        )}
                      </div>
                      <h5 className="text-xs font-bold text-on-surface truncate mt-0.5">
                        {checkoutProduct.name}
                      </h5>
                      <div className="flex items-baseline gap-2 mt-0.5">
                        <span className="text-sm font-extrabold text-primary">
                          {formatMoney(activeCheckoutVariant?.price || checkoutProduct.price)}
                        </span>
                        <span className="text-[11px] text-outline">
                          Kho: {activeCheckoutVariant?.stock ?? checkoutProduct.stock} cái
                        </span>
                      </div>
                      <div className="text-[11px] text-on-surface-variant font-medium mt-0.5">
                        Đã chọn: <span className="font-bold text-primary">{displayVariantLabel}</span>
                      </div>
                    </div>

                    {/* Quantity Counter */}
                    <div className="flex items-center border border-outline-variant/60 rounded-lg bg-surface-container-lowest overflow-hidden flex-none">
                      <button
                        type="button"
                        onClick={() => setOrderQuantity((q) => Math.max(1, q - 1))}
                        disabled={orderQuantity <= 1}
                        className="w-7 h-7 flex items-center justify-center hover:bg-surface-container disabled:opacity-30 transition-colors cursor-pointer"
                        aria-label="Giảm số lượng"
                      >
                        <Minus className="w-3 h-3 text-on-surface" />
                      </button>
                      <span className="w-7 text-center text-xs font-bold text-on-surface">
                        {orderQuantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setOrderQuantity((q) =>
                            Math.min(
                              (activeCheckoutVariant?.stock ?? checkoutProduct.stock) || 99,
                              q + 1
                            )
                          )
                        }
                        className="w-7 h-7 flex items-center justify-center hover:bg-surface-container transition-colors cursor-pointer"
                        aria-label="Tăng số lượng"
                      >
                        <Plus className="w-3 h-3 text-on-surface" />
                      </button>
                    </div>
                  </div>

                  {/* TIKTOK SHOP STYLE: CHỌN RIÊNG MÀU SẮC VÀ SIZE */}
                  <div className="space-y-3 p-3 bg-surface-container-lowest rounded-xl border border-outline-variant/30">
                    {/* Nhóm 1: Chọn Màu sắc (kèm thumbnail) */}
                    {checkoutOptions.colors.length > 0 && (
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-semibold text-on-surface flex items-center gap-1">
                            <span>Màu sắc</span>
                            <span className="text-rose-500">*</span>
                          </label>
                          <span className="text-[11px] text-primary font-bold bg-primary/10 px-2 py-0.5 rounded-md">
                            {checkoutSelectedColor || "Chưa chọn"}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {checkoutOptions.colors.map((c) => {
                            const isSelected = checkoutSelectedColor === c.name;
                            return (
                              <button
                                key={c.name}
                                type="button"
                                onClick={() => {
                                  setCheckoutSelectedColor(c.name);
                                  // Check whether current size is available with the new color
                                  let nextSize = checkoutSelectedSize;
                                  if (
                                    checkoutSelectedSize &&
                                    !checkoutOptions.isCombinationAvailable(c.name, checkoutSelectedSize)
                                  ) {
                                    // Find first available size for this color
                                    const firstAvail = checkoutOptions.sizes.find((s) =>
                                      checkoutOptions.isCombinationAvailable(c.name, s)
                                    );
                                    nextSize = firstAvail || null;
                                    setCheckoutSelectedSize(nextSize);
                                  }
                                  const variant = checkoutOptions.findVariant(c.name, nextSize);
                                  setSelectedVariant(variant || null);
                                }}
                                className={`min-h-8 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer border flex items-center gap-2 ${
                                  isSelected
                                    ? "bg-primary text-white border-primary shadow-xs ring-2 ring-primary/25 font-extrabold scale-105"
                                    : "bg-surface-container-low text-on-surface border-outline-variant/60 hover:border-primary/50 hover:bg-surface-container"
                                }`}
                              >
                                {c.imageUrl && (
                                  <img
                                    src={c.imageUrl}
                                    alt={c.name}
                                    className="w-4 h-4 rounded-full object-cover border border-white/50 flex-none"
                                  />
                                )}
                                <span>{c.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Group 2: Size selection (disabled if color+size pair is out of stock) */}
                    {checkoutOptions.sizes.length > 0 && (
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-semibold text-on-surface flex items-center gap-1">
                            <span>Kích thước (Size)</span>
                            <span className="text-rose-500">*</span>
                          </label>
                          <span className="text-[11px] text-primary font-bold bg-primary/10 px-2 py-0.5 rounded-md">
                            {checkoutSelectedSize ? `Size ${checkoutSelectedSize}` : "Chưa chọn"}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {checkoutOptions.sizes.map((s) => {
                            const isSelected = checkoutSelectedSize === s;
                            const isAvailable = checkoutOptions.isCombinationAvailable(
                              checkoutSelectedColor,
                              s
                            );

                            return (
                              <button
                                key={s}
                                type="button"
                                disabled={!isAvailable}
                                onClick={() => {
                                  if (!isAvailable) return;
                                  setCheckoutSelectedSize(s);
                                  const variant = checkoutOptions.findVariant(checkoutSelectedColor, s);
                                  setSelectedVariant(variant || null);
                                }}
                                className={`min-h-8 min-w-10 px-3 rounded-lg text-xs font-mono font-bold transition-all border flex items-center justify-center gap-1 ${
                                  !isAvailable
                                    ? "opacity-35 bg-surface-container/50 border-dashed text-outline line-through cursor-not-allowed"
                                    : isSelected
                                    ? "bg-primary text-white border-primary shadow-xs ring-2 ring-primary/25 font-extrabold scale-105 cursor-pointer"
                                    : "bg-surface-container-low text-on-surface border-outline-variant/60 hover:border-primary/50 hover:bg-surface-container cursor-pointer"
                                }`}
                                title={!isAvailable ? `Màu này đã hết size ${s}` : `Chọn size ${s}`}
                              >
                                {s}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {dungSoDiaChi ? (
                    // Đã đăng nhập: không hỏi địa chỉ ở đây. "Mua ngay" mở màn
                    // Thanh toán kiểu TikTok Shop (sổ địa chỉ, vận chuyển, cách
                    // trả, đặt hàng thật).
                    <div className="flex items-center justify-end gap-2.5 pt-2.5 border-t border-outline-variant/30">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          handleAddToCart(checkoutProduct, displayVariantLabel, orderQuantity);
                          setCheckoutProduct(null);
                        }}
                        className="px-3 py-2 text-xs font-bold rounded-lg flex items-center gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>Thêm vào giỏ</span>
                      </Button>
                      <Button
                        type="button"
                        data-testid="mua-ngay-thanh-toan"
                        onClick={() =>
                          moManThanhToan([{
                            skuId: activeCheckoutVariant?.id,
                            skuCode: activeCheckoutVariant?.skuCode,
                            name: checkoutProduct.name,
                            variantLabel: displayVariantLabel,
                            quantity: orderQuantity,
                            price: activeCheckoutVariant?.price || checkoutProduct.price,
                            imageUrl: activeCheckoutVariant?.imageUrl || checkoutProduct.imageUrl || null,
                          }])
                        }
                        className="flex-1 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-extrabold text-xs py-2 px-4 rounded-lg whitespace-nowrap flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-98"
                      >
                        <Zap className="w-4 h-4 fill-slate-950 text-slate-950" />
                        <span>Mua ngay • {formatMoney((activeCheckoutVariant?.price || checkoutProduct.price) * orderQuantity)}</span>
                      </Button>
                    </div>
                  ) : (
                  <>
                  {/* Recipient Details Fields */}
                  <div className="space-y-2.5">
                    <div>
                      <label
                        htmlFor="quick-order-name"
                        className="block text-xs font-semibold text-on-surface mb-1"
                      >
                        Họ và tên người nhận <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="quick-order-name"
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="VD: Nguyễn Văn A"
                        className="dialog-input"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="quick-order-phone"
                        className="block text-xs font-semibold text-on-surface mb-1"
                      >
                        Số điện thoại <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="quick-order-phone"
                        type="tel"
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="VD: 0912 345 678"
                        className="dialog-input"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="quick-order-address"
                        className="block text-xs font-semibold text-on-surface mb-1"
                      >
                        Địa chỉ nhận hàng <span className="text-rose-500">*</span>
                      </label>
                      <input
                        id="quick-order-address"
                        type="text"
                        required
                        value={customerAddress}
                        onChange={(e) => setCustomerAddress(e.target.value)}
                        placeholder="Số nhà, tên đường, phường/xã, quận/huyện..."
                        className="dialog-input"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="quick-order-note"
                        className="block text-xs font-semibold text-on-surface mb-1"
                      >
                        Ghi chú đơn hàng (nếu có)
                      </label>
                      <input
                        id="quick-order-note"
                        type="text"
                        value={customerNote}
                        onChange={(e) => setCustomerNote(e.target.value)}
                        placeholder="VD: Giao giờ hành chính, gọi trước khi giao..."
                        className="dialog-input"
                      />
                    </div>
                  </div>

                  {/* Payment Option */}
                  <div>
                    <span className="block text-xs font-semibold text-on-surface mb-1.5">
                      Hình thức thanh toán
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <label
                        className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition-all text-xs ${
                          paymentMethod === "COD"
                            ? "border-primary bg-primary/5 text-primary font-bold shadow-xs"
                            : "border-outline-variant/50 hover:bg-surface-container-low text-on-surface"
                        }`}
                      >
                        <input
                          type="radio"
                          name="quick-payment"
                          value="COD"
                          checked={paymentMethod === "COD"}
                          onChange={() => setPaymentMethod("COD")}
                          className="sr-only"
                        />
                        <Truck className="w-4 h-4 text-primary" />
                        <span>COD (Nhận hàng)</span>
                      </label>

                      <label
                        className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition-all text-xs ${
                          paymentMethod === "QR"
                            ? "border-primary bg-primary/5 text-primary font-bold shadow-xs"
                            : "border-outline-variant/50 hover:bg-surface-container-low text-on-surface"
                        }`}
                      >
                        <input
                          type="radio"
                          name="quick-payment"
                          value="QR"
                          checked={paymentMethod === "QR"}
                          onChange={() => setPaymentMethod("QR")}
                          className="sr-only"
                        />
                        <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
                        <span>Chuyển khoản QR</span>
                      </label>
                    </div>
                  </div>

                  {/* Social Chat Sync Checkbox */}
                  <label className="flex items-start gap-2.5 p-2.5 bg-amber-500/10 border border-amber-500/25 rounded-xl text-xs text-amber-950 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={sendChatNotification}
                      onChange={(e) => setSendChatNotification(e.target.checked)}
                      className="mt-0.5 w-4 h-4 min-w-4 min-h-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500 shrink-0 flex-none cursor-pointer"
                    />
                    <span className="leading-snug text-xs">
                      Bắn thông báo chốt đơn <strong>{products.findIndex((p) => p.id === checkoutProduct.id) >= 0 ? `Mã ${products.findIndex((p) => p.id === checkoutProduct.id) + 1}` : checkoutProduct.code} ({displayVariantLabel}) x{orderQuantity}</strong> lên livestream để nhận quà Flash Sale
                    </span>
                  </label>

                  {/* Footer Buttons */}
                  <div className="flex items-center justify-end gap-2.5 pt-2.5 border-t border-outline-variant/30">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        handleAddToCart(
                          checkoutProduct,
                          displayVariantLabel,
                          orderQuantity
                        );
                        setCheckoutProduct(null);
                      }}
                      className="px-3 py-2 text-xs font-bold rounded-lg flex items-center gap-1.5 border-primary/40 text-primary hover:bg-primary/10"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      <span>Thêm vào giỏ</span>
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setCheckoutProduct(null)}
                      className="px-3.5 py-2 text-xs font-semibold rounded-lg"
                    >
                      Hủy
                    </Button>
                    <Button
                      type="submit"
                      className="flex-1 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-extrabold text-xs py-2 px-4 rounded-lg whitespace-nowrap flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-98"
                    >
                      <Check className="w-4 h-4 text-slate-950 stroke-[3] flex-none" />
                      <span>
                        Xác nhận đặt hàng • {formatMoney((activeCheckoutVariant?.price || checkoutProduct.price) * orderQuantity)}
                      </span>
                    </Button>
                  </div>
                  </>
                  )}
                </form>
              );
            })() : null}
          </div>
        </Dialog>

      {/* 5. LIVE CATALOG CART DIALOG (DANH MỤC SẢN PHẨM TRÊN LIVE) */}
      <Dialog
        open={isOuterCartOpen}
        onClose={() => setIsOuterCartOpen(false)}
        title={`Túi đồ Livestream - Danh mục khuyến mãi (${products.length} món)`}
      >
        <div className="space-y-3 pt-1 max-h-[70vh] overflow-y-auto pr-1 custom-scrollbar">
          <p className="text-xs text-outline">
            Tất cả sản phẩm đang được mở bán trong buổi live với giá khuyến mãi độc quyền:
          </p>
          <div className="space-y-2">
            {products.map((p, idx) => (
              <div
                key={p.id || idx}
                className="flex items-center gap-3 p-2.5 rounded-xl border border-outline-variant/40 bg-surface-container-low hover:bg-surface-container transition-colors"
              >
                <div className="relative w-14 h-14 rounded-lg overflow-hidden bg-white flex-none border border-outline-variant/30">
                  {p.imageUrl ? (
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-outline">
                      <ShoppingBag className="w-6 h-6" />
                    </div>
                  )}
                  {p.discountPercent && (
                    <span className="absolute bottom-0 inset-x-0 bg-rose-600 text-white text-[8px] font-extrabold text-center py-0.2">
                      -{p.discountPercent}%
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <span className="bg-amber-100 text-amber-900 font-mono font-bold text-[10px] px-1.5 py-0.2 rounded">
                      Mã {idx + 1}
                    </span>
                    {p.isPinned && (
                      <span className="bg-rose-600 text-white text-[9px] font-bold px-1.5 py-0.2 rounded">
                        Đang ghim
                      </span>
                    )}
                  </div>
                  <h5
                    onClick={() => {
                      setSelectedProduct(p);
                      setIsOuterCartOpen(false);
                    }}
                    className="text-xs font-bold text-on-surface truncate cursor-pointer hover:text-primary transition-colors"
                    title={p.name}
                  >
                    {p.name}
                  </h5>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-xs font-extrabold text-primary">
                      {formatMoney(p.price)}
                    </span>
                    {p.originalPrice && p.originalPrice > p.price && (
                      <span className="text-[10px] text-outline line-through">
                        {formatMoney(p.originalPrice)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1.5 flex-none">
                  <button
                    type="button"
                    onClick={() => {
                      handleCustomerAddToCart(p);
                    }}
                    className="p-1.5 rounded-lg border border-primary/30 bg-primary/10 hover:bg-primary/20 text-primary transition-colors cursor-pointer"
                    title={`Thêm ${p.name} vào giỏ hàng`}
                    aria-label={`Thêm vào giỏ ${p.name}`}
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenCheckout(p);
                      setIsOuterCartOpen(false);
                    }}
                    className="bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-bold text-xs px-3 py-1.5 rounded-lg flex items-center gap-1.5 shadow-xs transition-all active:scale-95 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5 fill-slate-950 text-slate-950" />
                    <span>Mua ngay</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectSyntax(`Chốt Mã ${idx + 1} x1`);
                      setIsOuterCartOpen(false);
                    }}
                    className="bg-surface-container hover:bg-primary hover:text-white text-primary text-xs font-bold px-2.5 py-1.5 rounded-lg transition-colors border border-outline-variant/60 flex items-center gap-1 cursor-pointer"
                    title={`Gửi cú pháp Chốt Mã ${idx + 1} x1`}
                  >
                    <Zap className="w-3 h-3" />
                    <span>Chốt</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Dialog>

      {/* 5. PERSONAL SHOPPING CART DIALOG (GIỎ HÀNG CÁ NHÂN GỘP ĐƠN) */}
      <CustomerPersonalCartDialog
        open={isPersonalCartOpen}
        onClose={() => setIsPersonalCartOpen(false)}
        items={personalCart}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={handleClearCart}
        onProceedToCheckout={(selectedItems) => {
          // Đã đăng nhập: thẳng vào màn Thanh toán kiểu TikTok Shop với các
          // món đã chọn (từng món tìm ra SKU của phiên); không tìm được SKU
          // thì rơi về form cũ.
          if (dungSoDiaChi) {
            const lines = selectedItems.map((item): LiveCheckoutLine | null => {
              const sp = products.find((p) => p.id === item.productId);
              const bienThe = sp
                ? parseProductOptions(sp).findVariant(item.selectedColor ?? null, item.selectedSize ?? null)
                : undefined;
              if (!bienThe) return null;
              return {
                skuId: item.skuId || bienThe.id,
                skuCode: bienThe.skuCode,
                serverItemId: item.serverItemId,
                serverSyncedQty: item.serverSyncedQty,
                name: item.name,
                variantLabel:
                  [item.selectedColor, item.selectedSize ? `Size ${item.selectedSize}` : null]
                    .filter(Boolean)
                    .join(" • ") || null,
                quantity: item.quantity,
                price: item.price,
                imageUrl: item.imageUrl ?? null,
              };
            });
            if (lines.every((l): l is LiveCheckoutLine => l !== null)) {
              moManThanhToan(lines, selectedItems.map((i) => i.id));
              return;
            }
          }
          setCheckoutCartItems(selectedItems);
          setIsPersonalCartOpen(false);
          setIsCartCheckoutOpen(true);
        }}
        onExploreCatalog={() => setIsOuterCartOpen(true)}
      />

      {/* Màn Thanh toán kiểu TikTok Shop (đơn thật) cho khách đã đăng nhập */}
      <LiveCheckoutDialog
        open={Boolean(manThanhToan)}
        livestreamId={livestreamThat}
        shopName={shopName}
        lines={manThanhToan?.lines ?? []}
        onClose={() => setManThanhToan(null)}
        onPlaced={(kq) => {
          if (kq.thongBaoChat) {
            const ten = currentUser?.full_name || "Khách";
            const tomTat = kq.order.items
              .map((it) => `${it.productName ?? it.skuCode} x${it.quantity}`)
              .join(", ");
            sendMessage?.(`🎉 ${ten} vừa đặt mua thành công ${tomTat}!`);
          }
          if (manThanhToan?.tuGio?.length) {
            const daMua = new Set(manThanhToan.tuGio);
            setPersonalCart((prev) => prev.filter((i) => !daMua.has(i.id)));
          }
        }}
      />

      {/* 6. MULTI-ITEM CART CHECKOUT DIALOG */}
      <Dialog
        open={isCartCheckoutOpen}
        onClose={() => {
          setIsCartCheckoutOpen(false);
          setCheckoutCartItems([]);
        }}
        title={`Thanh toán giỏ hàng (${checkoutCartItems.reduce((s, i) => s + i.quantity, 0)} món)`}
        size="lg"
        footer={null}
      >
        <div className="space-y-4 pt-1 max-h-[75vh] overflow-y-auto pr-1 custom-scrollbar">
          {/* Summary of items in cart */}
          <div className="space-y-2 p-3 bg-surface-container-low rounded-xl border border-outline-variant/40">
            <h4 className="text-xs font-bold text-on-surface flex items-center justify-between">
              <span>Danh sách các món được thanh toán ({checkoutCartItems.length} sản phẩm):</span>
              <span className="text-primary font-mono">
                {formatMoney(checkoutCartItems.reduce((s, i) => s + i.price * i.quantity, 0))}
              </span>
            </h4>
            <div className="space-y-1.5 max-h-36 overflow-y-auto custom-scrollbar">
              {checkoutCartItems.map((i) => (
                <div
                  key={i.id}
                  className="flex items-center justify-between text-xs py-1 border-b border-outline-variant/20 last:border-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-amber-700 bg-amber-100 px-1 py-0.2 rounded text-[10px]">
                      {i.displayCode || (i.code.startsWith("Mã") ? i.code : `Mã SP`)}
                    </span>
                    <span className="text-on-surface truncate font-medium">
                      {i.name}{" "}
                      <span className="text-outline text-[11px]">
                        ({[i.selectedColor, i.selectedSize ? `Size ${i.selectedSize}` : null]
                          .filter(Boolean)
                          .join(" ")})
                      </span>
                    </span>
                  </div>
                  <span className="font-mono font-bold text-on-surface whitespace-nowrap pl-2">
                    x{i.quantity} • {formatMoney(i.price * i.quantity)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Checkout Form */}
          <form onSubmit={handleConfirmCartCheckout} className="space-y-3.5">
            <div className="space-y-2.5">
              <div>
                <label
                  htmlFor="cart-order-name"
                  className="block text-xs font-semibold text-on-surface mb-1"
                >
                  Họ và tên người nhận <span className="text-rose-500">*</span>
                </label>
                <input
                  id="cart-order-name"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="VD: Nguyễn Văn A"
                  className="dialog-input"
                />
              </div>

              <div>
                <label
                  htmlFor="cart-order-phone"
                  className="block text-xs font-semibold text-on-surface mb-1"
                >
                  Số điện thoại nhận hàng <span className="text-rose-500">*</span>
                </label>
                <input
                  id="cart-order-phone"
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="VD: 0912 345 678"
                  className="dialog-input"
                />
              </div>

              <div>
                <label
                  htmlFor="cart-order-address"
                  className="block text-xs font-semibold text-on-surface mb-1"
                >
                  Địa chỉ giao hàng <span className="text-rose-500">*</span>
                </label>
                <input
                  id="cart-order-address"
                  type="text"
                  required
                  value={customerAddress}
                  onChange={(e) => setCustomerAddress(e.target.value)}
                  placeholder="Số nhà, tên đường, phường/xã, quận/huyện, tỉnh/TP"
                  className="dialog-input"
                />
              </div>

              <div>
                <label
                  htmlFor="cart-order-note"
                  className="block text-xs font-semibold text-on-surface mb-1"
                >
                  Ghi chú đơn hàng (nếu có)
                </label>
                <input
                  id="cart-order-note"
                  type="text"
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="VD: Giao giờ hành chính, gọi trước khi giao..."
                  className="dialog-input"
                />
              </div>
            </div>

            {/* Payment Method */}
            <div>
              <span className="block text-xs font-semibold text-on-surface mb-1.5">
                Hình thức thanh toán
              </span>
              <div className="grid grid-cols-2 gap-2">
                <label
                  className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition-all text-xs ${
                    paymentMethod === "COD"
                      ? "border-primary bg-primary/5 text-primary font-bold shadow-xs"
                      : "border-outline-variant/50 hover:bg-surface-container-low text-on-surface"
                  }`}
                >
                  <input
                    type="radio"
                    name="cart-payment"
                    value="COD"
                    checked={paymentMethod === "COD"}
                    onChange={() => setPaymentMethod("COD")}
                    className="sr-only"
                  />
                  <Truck className="w-4 h-4 text-primary" />
                  <span>COD (Nhận hàng)</span>
                </label>

                <label
                  className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition-all text-xs ${
                    paymentMethod === "QR"
                      ? "border-primary bg-primary/5 text-primary font-bold shadow-xs"
                      : "border-outline-variant/50 hover:bg-surface-container-low text-on-surface"
                  }`}
                >
                  <input
                    type="radio"
                    name="cart-payment"
                    value="QR"
                    checked={paymentMethod === "QR"}
                    onChange={() => setPaymentMethod("QR")}
                    className="sr-only"
                  />
                  <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
                  <span>Chuyển khoản QR</span>
                </label>
              </div>
            </div>

            {/* Social Live Chat Sync Checkbox */}
            <label className="flex items-start gap-2.5 p-2.5 bg-amber-500/10 border border-amber-500/25 rounded-xl text-xs text-amber-950 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={sendChatNotification}
                onChange={(e) => setSendChatNotification(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500 shrink-0 cursor-pointer"
              />
              <span className="leading-snug text-xs">
                Bắn thông báo chốt đơn gộp <strong>{personalCart.reduce((s, i) => s + i.quantity, 0)} món</strong> lên livestream để nhận quà Flash Sale
              </span>
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-2.5 border-t border-outline-variant/30">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setIsCartCheckoutOpen(false)}
                className="px-4 py-2 text-xs font-semibold rounded-lg"
              >
                Quay lại giỏ
              </Button>
              <Button
                type="submit"
                className="flex-1 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-extrabold text-xs py-2 px-4 rounded-lg flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-98"
              >
                <Check className="w-4 h-4 text-slate-950 stroke-[3] flex-none" />
                <span>
                  Xác nhận đặt ({checkoutCartItems.reduce((s, i) => s + i.quantity, 0)} món) •{" "}
                  {formatMoney(checkoutCartItems.reduce((s, i) => s + i.price * i.quantity, 0))}
                </span>
              </Button>
            </div>
          </form>
        </div>
      </Dialog>

      {/* 7. CUSTOMER ACCOUNT AUTHENTICATION DIALOG */}
      <CustomerLiveAuthDialog
        open={isAuthDialogOpen}
        onClose={() => setIsAuthDialogOpen(false)}
        onLoginSuccess={handleLoginSuccess}
      />

      {/* 8. TOAST NOTIFICATION WHEN ADDING ITEM TO CART */}
      {cartToastMessage && (
        <div className="fixed top-16 right-4 z-50 bg-slate-900/95 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-xl border border-amber-400/40 flex items-center gap-2.5 backdrop-blur-md animate-in fade-in slide-in-from-top-3 duration-200">
          <div className="w-6 h-6 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center flex-none">
            <Check className="w-3.5 h-3.5 stroke-[3]" />
          </div>
          <span className="truncate max-w-xs">{cartToastMessage}</span>
          <button
            type="button"
            onClick={() => {
              setCartToastMessage(null);
              handleOpenPersonalCart();
            }}
            className="text-amber-400 font-bold hover:underline ml-1 text-[11px] whitespace-nowrap cursor-pointer"
          >
            Xem giỏ
          </button>
        </div>
      )}

      {/* 9. LIGHT-THEMED FLOATING HOLD CARD FOR PRODUCTS TAB (Matching web theme, Draggable) */}
      {!isPlayerFullscreen && mobileViewTab !== "chat" && aiOrderModalData && !checkoutProduct && !orderSuccessInfo && (
        <div
          ref={tabHoldCardElRef}
          onPointerDown={handleTabHoldCardPointerDown}
          onPointerMove={handleTabHoldCardPointerMove}
          onPointerUp={handleTabHoldCardPointerUp}
          onPointerCancel={handleTabHoldCardPointerUp}
          role="status"
          aria-live="polite"
          style={{
            transform: `translate3d(${tabHoldCardOffset.x}px, ${tabHoldCardOffset.y}px, 0)`,
            touchAction: "none",
          }}
          className={[
            "fixed bottom-20 left-3 sm:bottom-6 sm:left-6 z-40 lg:hidden rounded-xl sm:rounded-2xl p-2 sm:p-2.5 shadow-xl backdrop-blur-md flex flex-col gap-1.5 sm:gap-2 animate-in fade-in slide-in-from-bottom-3 duration-200 bg-white border border-primary/25 border-l-4 border-l-primary shadow-primary/10 text-on-surface cursor-grab active:cursor-grabbing select-none transition-shadow w-[275px] xs:w-[295px] sm:w-[340px] max-w-[calc(100vw-20px)]",
            aiCountdownSeconds <= 0 && "border-l-rose-500 border-rose-200",
          ].join(" ")}
        >
          {/* Subtle drag handle pill at top */}
          <div className="flex items-center justify-center -mt-0.5 -mb-0.5 opacity-40 hover:opacity-80 transition-opacity">
            <div className="w-8 h-1 rounded-full bg-slate-300" />
          </div>
          {aiCountdownSeconds > 0 ? (
            <>
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center flex-none font-bold shadow-xs border border-primary/20">
                    <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5 animate-pulse" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="font-bold text-[11px] sm:text-xs text-on-surface truncate max-w-[150px] xs:max-w-[170px] sm:max-w-[210px]">
                        AI giữ kho: {aiOrderModalData.quantity}x {aiOrderModalData.productName}
                      </span>
                      <span className="text-[9px] font-mono font-bold text-primary bg-primary/10 px-1 py-0.2 rounded border border-primary/20 shrink-0">
                        #{aiOrderModalData.orderCode || "DRAFT"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-on-surface-variant mt-0.2">
                      {aiOrderModalData.variantName && (
                        <span className="truncate text-primary font-semibold max-w-[70px] xs:max-w-[90px]">
                          {aiOrderModalData.variantName}
                        </span>
                      )}
                      <span className="text-outline-variant">•</span>
                      <span className="font-mono text-rose-600 font-extrabold flex items-center gap-0.5 shrink-0">
                        <Clock className="w-2.5 h-2.5 text-rose-500 animate-pulse" />
                        Giữ kho: {Math.floor(aiCountdownSeconds / 60)}:
                        {String(aiCountdownSeconds % 60).padStart(2, "0")}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setAiOrderModalData(null)}
                  aria-label="Đóng thông báo giữ kho"
                  className="p-1 rounded-md text-outline hover:text-on-surface hover:bg-surface-container transition-colors flex-none cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5 pt-1 border-t border-outline-variant/30">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setAiOrderModalData(null);
                    handleOpenPersonalCart();
                  }}
                  className="flex-1 py-1 px-2 text-[10px] sm:text-[11px] font-semibold bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg border border-outline-variant/60 h-7 sm:h-7.5 flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <ShoppingCart className="w-3 h-3" />
                  <span>Xem giỏ</span>
                </Button>

                <Button
                  type="button"
                  onClick={() => {
                    const targetCode = aiOrderModalData.productCode;
                    const found =
                      products.find(
                        (p) => p.code.toUpperCase() === targetCode.toUpperCase()
                      ) ||
                      products.find((p) =>
                        p.name.toLowerCase().includes(aiOrderModalData.productName.toLowerCase())
                      ) ||
                      products[0];

                    if (found) {
                      handleOpenCheckout(found, {
                        quantity: aiOrderModalData.quantity,
                        variantLabel: aiOrderModalData.variantName,
                        color: aiOrderModalData.color,
                        size: aiOrderModalData.size,
                        customerName: aiOrderModalData.customerName,
                        customerPhone: aiOrderModalData.customerPhone,
                        customerAddress: aiOrderModalData.customerAddress,
                      });
                    } else {
                      setIsPersonalCartOpen(true);
                    }
                  }}
                  className="flex-1 py-1 px-2 text-[10px] sm:text-[11px] font-extrabold bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 rounded-lg h-7 sm:h-7.5 flex items-center justify-center gap-1 shadow-md active:scale-95 cursor-pointer transition-all whitespace-nowrap"
                >
                  <Check className="w-3 h-3 stroke-[3]" />
                  <span>Chốt đơn ngay</span>
                </Button>
              </div>
            </>
          ) : (
            <>
              {/* Expired state in Products Tab */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-rose-50 text-rose-500 flex items-center justify-center flex-none font-bold border border-rose-200">
                    <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-rose-500" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span className="font-bold text-[11px] sm:text-xs text-rose-600 truncate max-w-[170px] sm:max-w-[210px]">
                        Hết 2p giữ kho: {aiOrderModalData.productName}
                      </span>
                    </div>
                    <p className="text-[9.5px] sm:text-[10px] text-on-surface-variant mt-0.2 truncate">
                      Tồn kho đã hoàn lại. Bạn có thể nhấn Chốt lại.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setAiOrderModalData(null)}
                  aria-label="Đóng thông báo"
                  className="p-1 rounded-md text-outline hover:text-on-surface hover:bg-surface-container transition-colors flex-none cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5 pt-1 border-t border-outline-variant/30">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setAiOrderModalData(null);
                    handleOpenPersonalCart();
                  }}
                  className="flex-1 py-1 px-2 text-[10px] sm:text-[11px] font-semibold bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg border border-outline-variant/60 h-7 sm:h-7.5 flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                >
                  <ShoppingCart className="w-3 h-3" />
                  <span>Xem giỏ</span>
                </Button>

                <Button
                  type="button"
                  onClick={() => {
                    const targetCode = aiOrderModalData.productCode;
                    const found =
                      products.find(
                        (p) => p.code.toUpperCase() === targetCode.toUpperCase()
                      ) ||
                      products.find((p) =>
                        p.name.toLowerCase().includes(aiOrderModalData.productName.toLowerCase())
                      ) ||
                      products[0];

                    if (found) {
                      handleOpenCheckout(found, {
                        quantity: aiOrderModalData.quantity,
                        variantLabel: aiOrderModalData.variantName,
                        color: aiOrderModalData.color,
                        size: aiOrderModalData.size,
                        customerName: aiOrderModalData.customerName,
                        customerPhone: aiOrderModalData.customerPhone,
                        customerAddress: aiOrderModalData.customerAddress,
                      });
                    }
                  }}
                  className="flex-1 py-1 px-2 text-[10px] sm:text-[11px] font-extrabold bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-400 hover:to-amber-400 text-white rounded-lg h-7 sm:h-7.5 flex items-center justify-center gap-1 shadow-md active:scale-95 cursor-pointer transition-all whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3 stroke-[2.5]" />
                  <span>Chốt lại ngay</span>
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
