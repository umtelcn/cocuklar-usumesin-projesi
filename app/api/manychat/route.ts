import { after, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { ayarlariOku, etkinAnahtarlar, kisiIdTemizle } from "@/lib/dmStorage";
import { gelenIsle, type GelenOlay, type IslemSonucu } from "@/lib/dmBeyin";
import { manychatBlogu } from "@/lib/dmGonderim";

export const maxDuration = 180;

/**
 * ManyChat "External Request" ucu — "Add Full Subscriber Data" ile tek tıkla çalışır.
 *
 *   POST https://www.cocuklarusumesindestek.com/api/manychat?secret=<gizli anahtar>
 *   Body: "Add Full Subscriber Data" (id, ig_username, name, last_input_text, custom_fields…)
 *
 * - `secret` URL'den (`?secret=` / `?token=`), gövdeden (`secret` / `token`) veya
 *   `X-Dm-Token` başlığından okunur.
 * - Kanal: Facebook Messenger akışlarında URL'ye `&kanal=facebook` ekleyin (eklenmezse abone
 *   verisindeki Instagram alanlarının boş olmasından anlaşılır).
 * - Tür: gövdede veya URL'de `type` (`dm` | `story_reply` | `story_mention` | `comment`).
 * - ManyChat API anahtarı kayıtlıysa (önerilen, "Actions → External Request" için ŞART):
 *   cevap her zaman `/fb/sending/sendContent` ile Instagram DM'ine gönderilir ve
 *   `{ status: "success", durum, cevap }` döner (8 sn'de bitmediyse `durum: "kuyrukta"`).
 * - Anahtar yoksa: cevap Dynamic Block v2 olarak döner ("Dynamic Content" bloğu için).
 *   `?yanit=json` ile `{ durum, cevap }` döner.
 */

/** ManyChat'in ~10 sn zaman aşımından önce senkron cevap için beklenen süre. */
const SENKRON_SURE_MS = 8000;

type Govde = Record<string, unknown>;

/** Mesajın tamamı tek bir Instagram/Facebook medya adresi mi? */
const EK_ADRESI = /^https:\/\/[^\s]*(?:fbsbx\.com|cdninstagram\.com|fbcdn\.net|ig_messaging_cdn)[^\s]*$/i;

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
  // ManyChat, takipçinin gönderdiği fotoğraf / ses / dekontu metin yerine dosya adresi olarak iletir.
  // Bunlar "ek" olarak işlenir: dekontsa asistan teşekkür eder, değilse yöneticiye bırakılır.
  const ekAdresi = EK_ADRESI.test(metin) ? metin : "";
  // Kanal: `?kanal=facebook` / `?kanal=instagram` ile açıkça belirtilebilir. Belirtilmediyse
  // "Full Subscriber Data" içindeki Instagram alanlarına bakılır: bu alanlar gövdede var ama
  // boşsa abone bir Facebook Messenger abonesidir.
  const kanalParam = (url.searchParams.get("kanal") || alanBul(kaynaklar, "kanal", "channel")).toLowerCase();
  const igAlaniVar = kaynaklar.some((k) => "ig_username" in k || "ig_id" in k);
  const facebook = /^(facebook|fb|messenger)$/.test(kanalParam)
    ? true
    : /^(instagram|ig)$/.test(kanalParam)
      ? false
      : igAlaniVar && !alanBul(kaynaklar, "ig_username", "ig_id");
  const olay: GelenOlay = {
    kanal: facebook ? "manychat_fb" : "manychat",
    kisi_id: kisi,
    username: alanBul(kaynaklar, "ig_username", "username", "instagram_username").replace(/^@+/, "") || undefined,
    ad_soyad: alanBul(kaynaklar, "name", "full_name") || tamAd || undefined,
    metin: ekAdresi ? "[Görsel / ek gönderildi]" : metin || (tur === "hikaye_paylasimi" ? "[Bizi hikayesinde etiketledi]" : "❤️"),
    tur: ekAdresi ? "ek" : tur,
    gorsel_url: ekAdresi || undefined,
    yorum_id: alanBul(kaynaklar, "comment_id") || undefined,
  };

  const jsonYanit = url.searchParams.get("yanit") === "json";
  // Dynamic Block'ta her parça (teşekkür, alıcı adı, IBAN) ayrı mesajdır.
  const yanitla = (durum: string, parcalar: string[]) =>
    NextResponse.json(
      jsonYanit
        ? { durum, cevap: parcalar.join("\n\n") }
        : manychatBlogu(parcalar.map((text) => ({ type: "text" as const, text })), facebook)
    );

  // "Actions → External Request" HTTP yanıtındaki Dynamic Block'u kullanıcıya göstermez.
  // Bu yüzden ManyChat API anahtarı varsa cevap HER ZAMAN /fb/sending/sendContent ile
  // gönderilir (ayarlardaki gecikme dahil). ManyChat ~10 sn beklediği için sonuç o sürede
  // hazır değilse işlem arka planda (after) tamamlanır ve "kuyrukta" dönülür.
  if (anahtar.manychat) {
    const islem = gelenIsle(olay, { gonder: true }).catch((err): IslemSonucu => {
      console.error("ManyChat olayı işlenemedi:", err);
      return { durum: "hata", not: err instanceof Error ? err.message : "Bilinmeyen hata" };
    });
    after(() => islem);
    const zamanAsimi = Symbol("zaman-asimi");
    const ilk = await Promise.race([
      islem,
      new Promise<typeof zamanAsimi>((r) => setTimeout(() => r(zamanAsimi), SENKRON_SURE_MS)),
    ]);
    const sonuc: IslemSonucu | null = ilk === zamanAsimi ? null : (ilk as IslemSonucu);
    return NextResponse.json({
      status: "success",
      durum: sonuc?.durum ?? "kuyrukta",
      cevap: sonuc?.durum === "cevaplandi" ? sonuc.cevap : "",
      ...(sonuc && "not" in sonuc && sonuc.not ? { not: sonuc.not } : {}),
    });
  }

  // API anahtarı yok: cevap yalnızca Dynamic Block olarak dönebilir. Bu, ManyChat'te
  // "External Request" ile değil "Dynamic Content" bloğuyla kullanıldığında görünür.
  const sonuc = await gelenIsle(olay, { gonder: false });
  return yanitla(sonuc.durum, sonuc.durum === "cevaplandi" ? sonuc.parcalar : []);
}
