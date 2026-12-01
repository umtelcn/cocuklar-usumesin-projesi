import { after, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { ayarlariOku, etkinAnahtarlar, kisiIdTemizle } from "@/lib/dmStorage";
import { gelenIsle, type GelenOlay, type IslemSonucu } from "@/lib/dmBeyin";
import { manychatBlogu, metinGonder } from "@/lib/dmGonderim";

export const maxDuration = 180;

/**
 * ManyChat "External Request" ucu — "Add Full Subscriber Data" ile tek tıkla çalışır.
 *
 *   POST https://www.cocuklarusumesindestek.com/api/manychat?secret=<gizli anahtar>
 *   Body: "Add Full Subscriber Data" (id, ig_username, name, last_input_text, custom_fields…)
 *
 * - `secret` URL'den (`?secret=` / `?token=`), gövdeden (`secret` / `token`) veya
 *   `X-Dm-Token` başlığından okunur.
 * - Tür: gövdede veya URL'de `type` (`dm` | `story_reply` | `story_mention` | `comment`).
 * - Cevap ~8 sn içinde üretilirse doğrudan Dynamic Block v2 olarak döner.
 *   Yetişmezse ve ManyChat API anahtarı kayıtlıysa boş blok dönülür, cevap hazır
 *   olunca `/fb/sending/sendContent` ile gönderilir (ManyChat ~10 sn bekler).
 * - `?mod=gecikmeli` (API anahtarı gerekir): hemen boş blok, cevap ayarlardaki gecikmeyle API'den.
 * - `?yanit=json`: `{ durum, cevap }` döner (Custom Field eşlemesi için `$.cevap`).
 */

/** ManyChat'in ~10 sn zaman aşımından önce senkron cevap için beklenen süre. */
const SENKRON_SURE_MS = 8000;

type Govde = Record<string, unknown>;

function esit(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const nesneMi = (d: unknown): d is Govde => !!d && typeof d === "object" && !Array.isArray(d);

function deger(d: unknown): string {
  if (typeof d === "string") return d.trim();
  if (typeof d === "number" && Number.isFinite(d)) return String(d);
  return "";
}

/**
 * `custom_fields` hem `{ ad: değer }` nesnesi hem de `[{ name, value }]` dizisi
 * olarak gelebilir; küçük harfli anahtarlarla düz nesneye çevrilir.
 */
function ozelAlanlar(ham: unknown): Govde {
  const sonuc: Govde = {};
  if (Array.isArray(ham)) {
    for (const a of ham) {
      if (nesneMi(a) && typeof a.name === "string") sonuc[a.name.toLowerCase()] = a.value;
    }
  } else if (nesneMi(ham)) {
    for (const [k, v] of Object.entries(ham)) sonuc[k.toLowerCase()] = v;
  }
  return sonuc;
}

/** Gövdedeki, iç içe abone nesnesindeki ve custom_fields içindeki ilk dolu alan. */
function alanBul(kaynaklar: Govde[], ...adlar: string[]): string {
  for (const kaynak of kaynaklar) {
    for (const ad of adlar) {
      const d = deger(kaynak[ad]);
      if (d) return d;
    }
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

  let govde: Govde = {};
  try {
    const ham: unknown = await req.json();
    if (nesneMi(ham)) govde = ham;
  } catch {
    // Gövdesiz / bozuk JSON: secret URL'de olabilir, aşağıda kontrol edilir.
  }

  const ayar = await ayarlariOku();
  const anahtar = etkinAnahtarlar(ayar);

  // Kabul edilen gizli anahtarlar: panelde üretilen ManyChat anahtarı ve Instagram verify token'ı.
  const gecerliler = [anahtar.manychatGizli, ayar.instagram_verify_token || process.env.INSTAGRAM_VERIFY_TOKEN || ""].filter(
    (a) => a.length >= 8
  );
  const gelenSecret =
    url.searchParams.get("secret") ||
    url.searchParams.get("token") ||
    deger(govde.secret) ||
    deger(govde.token) ||
    req.headers.get("x-dm-token") ||
    "";
  if (!gelenSecret || !gecerliler.some((g) => esit(gelenSecret, g))) {
    return NextResponse.json({ error: "Yetkisiz istek." }, { status: 401 });
  }

  // "Full Subscriber Data" bazen düz, bazen `subscriber` / `contact` / `data` altında gelir.
  const icNesne = [govde.subscriber, govde.contact, govde.data, govde.user].find(nesneMi) ?? {};
  const ozel = ozelAlanlar(govde.custom_fields ?? icNesne.custom_fields);
  const kaynaklar = [govde, icNesne];

  const kisi = kisiIdTemizle(alanBul(kaynaklar, "subscriber_id", "id", "user_id", "contact_id"));
  if (!kisi) return NextResponse.json({ error: "subscriber_id / id eksik." }, { status: 400 });

  const metin = (
    alanBul(kaynaklar, "last_input_text", "text", "message", "mesaj", "last_text_input") ||
    alanBul([ozel], "last_input_text", "last_message", "son_mesaj", "message", "mesaj", "ai_input", "text")
  ).slice(0, 2000);
  const tur = turBelirle(alanBul(kaynaklar, "type", "tur", "event") || url.searchParams.get("type") || "");

  const tamAd = [alanBul(kaynaklar, "first_name"), alanBul(kaynaklar, "last_name")].filter(Boolean).join(" ");
  const olay: GelenOlay = {
    kanal: "manychat",
    kisi_id: kisi,
    username: alanBul(kaynaklar, "ig_username", "username", "instagram_username").replace(/^@+/, "") || undefined,
    ad_soyad: alanBul(kaynaklar, "name", "full_name") || tamAd || undefined,
    metin: metin || (tur === "hikaye_paylasimi" ? "[Bizi hikayesinde etiketledi]" : "❤️"),
    tur,
    yorum_id: alanBul(kaynaklar, "comment_id") || undefined,
  };

  const jsonYanit = url.searchParams.get("yanit") === "json";
  const yanitla = (durum: string, cevap: string) =>
    NextResponse.json(
      jsonYanit ? { durum, cevap } : manychatBlogu(cevap ? [{ type: "text", text: cevap }] : [])
    );

  // Gecikmeli mod: hemen dön, cevabı ayarlardaki gecikmeyle API üzerinden gönder.
  if (url.searchParams.get("mod") === "gecikmeli" && anahtar.manychat) {
    after(() => gelenIsle(olay, { gonder: true }).catch((err) => console.error("ManyChat olayı işlenemedi:", err)));
    return yanitla("kuyrukta", "");
  }

  // Senkron deneme: cevap ManyChat'in zaman aşımından önce hazırsa doğrudan Dynamic Block.
  const islem = gelenIsle(olay, { gonder: false });
  const zamanAsimi = Symbol("zaman-asimi");
  const ilk = await Promise.race([
    islem,
    new Promise<typeof zamanAsimi>((r) => setTimeout(() => r(zamanAsimi), SENKRON_SURE_MS)),
  ]);

  if (ilk !== zamanAsimi) {
    const sonuc = ilk as IslemSonucu;
    return yanitla(sonuc.durum, sonuc.durum === "cevaplandi" ? sonuc.cevap : "");
  }

  if (anahtar.manychat) {
    // Yetişmedi: boş blok dön, cevap hazır olunca sendContent ile gönder.
    after(async () => {
      try {
        const sonuc = await islem;
        if (sonuc.durum === "cevaplandi") await metinGonder(ayar, "manychat", kisi, sonuc.cevap);
      } catch (err) {
        console.error("ManyChat asenkron cevabı gönderilemedi:", err);
      }
    });
    return yanitla("kuyrukta", "");
  }

  // API anahtarı yok: beklemekten başka yol yok (ManyChat zaman aşımına uğrayabilir).
  const sonuc = await islem;
  return yanitla(sonuc.durum, sonuc.durum === "cevaplandi" ? sonuc.cevap : "");
}
