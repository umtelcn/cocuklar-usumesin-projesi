import { after, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { ayarlariOku, etkinAnahtarlar, kisiIdTemizle } from "@/lib/dmStorage";
import { gelenIsle, type GelenOlay } from "@/lib/dmBeyin";
import { manychatBlogu } from "@/lib/dmGonderim";

export const maxDuration = 180;

/**
 * ManyChat "External Request" ucu. ManyChat'te istek gövdesi örneği:
 *
 *   POST https://www.cocuklarusumesindestek.com/api/manychat?token=<gizli anahtar>
 *   {
 *     "subscriber_id": "{{user_id}}",
 *     "username": "{{ig_username}}",
 *     "name": "{{full_name}}",
 *     "text": "{{last_input_text}}",
 *     "type": "dm"            // "dm" | "story_reply" | "story_mention" | "comment"
 *   }
 *
 * - ManyChat API anahtarı tanımlıysa: hemen boş yanıt döner, cevap gecikmeyle
 *   ManyChat API (sendContent) üzerinden gönderilir.
 * - Tanımlı değilse: cevap anında Dynamic Block (v2) olarak döner
 *   (ManyChat ~10 sn bekler; gecikme uygulanmaz).
 * - `?yanit=json` ile `{ durum, cevap }` döner (Custom Field eşlemesi için).
 */

function esit(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function alan(govde: Record<string, unknown>, ...adlar: string[]): string {
  for (const ad of adlar) {
    const d = govde[ad];
    if (typeof d === "string" && d.trim()) return d.trim();
    if (typeof d === "number") return String(d);
  }
  return "";
}

function turBelirle(ham: string): GelenOlay["tur"] {
  const t = ham.toLowerCase();
  if (t.includes("comment") || t === "yorum") return "yorum";
  if (t.includes("mention") || t === "hikaye_paylasimi") return "hikaye_paylasimi";
  if (t.includes("story") || t === "hikaye_yaniti") return "hikaye_yaniti";
  return "dm";
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const ayar = await ayarlariOku();
  const anahtar = etkinAnahtarlar(ayar);

  const gelenToken = url.searchParams.get("token") || req.headers.get("x-dm-token") || "";
  if (!anahtar.manychatGizli || !gelenToken || !esit(gelenToken, anahtar.manychatGizli)) {
    return NextResponse.json({ error: "Yetkisiz istek." }, { status: 401 });
  }

  let govde: Record<string, unknown>;
  try {
    const ham: unknown = await req.json();
    if (!ham || typeof ham !== "object" || Array.isArray(ham)) throw new Error();
    govde = ham as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Geçersiz JSON." }, { status: 400 });
  }

  const kisi = kisiIdTemizle(alan(govde, "subscriber_id", "user_id", "id"));
  const tur = turBelirle(alan(govde, "type", "tur", "event"));
  const metin = alan(govde, "text", "last_input_text", "message", "mesaj").slice(0, 2000);
  if (!kisi) return NextResponse.json({ error: "subscriber_id eksik." }, { status: 400 });

  const olay: GelenOlay = {
    kanal: "manychat",
    kisi_id: kisi,
    username: alan(govde, "username", "ig_username").replace(/^@+/, "") || undefined,
    ad_soyad: alan(govde, "name", "full_name", "first_name") || undefined,
    metin: metin || (tur === "hikaye_paylasimi" ? "[Bizi hikayesinde etiketledi]" : "❤️"),
    tur,
    yorum_id: alan(govde, "comment_id") || undefined,
  };
  const jsonYanit = url.searchParams.get("yanit") === "json";

  if (anahtar.manychat) {
    after(() =>
      gelenIsle(olay, { gonder: true }).catch((err) => console.error("ManyChat olayı işlenemedi:", err))
    );
    return NextResponse.json(jsonYanit ? { durum: "kuyrukta", cevap: "" } : manychatBlogu([]));
  }

  const sonuc = await gelenIsle(olay, { gonder: false });
  const cevap = sonuc.durum === "cevaplandi" ? sonuc.cevap : "";
  if (jsonYanit) return NextResponse.json({ durum: sonuc.durum, cevap });
  return NextResponse.json(manychatBlogu(cevap ? [{ type: "text", text: cevap }] : []));
}
