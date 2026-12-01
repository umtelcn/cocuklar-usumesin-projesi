import { etkinAnahtarlar, type DmAyarlar, type DmKanal } from "@/lib/dmStorage";

/**
 * Instagram Graph API (Instagram Login, `IGAA…` token) ve ManyChat API
 * üzerinden mesaj / görsel / yorum cevabı gönderimi.
 */
const IG_API = "https://graph.instagram.com/v21.0";
const MANYCHAT_API = "https://api.manychat.com/fb/sending/sendContent";

/** Instagram'ın "24 saatlik mesaj penceresi dışında" hatası mı? */
function pencereDisiMi(detay: string): boolean {
  return /2534022|outside of allowed window|outside the allowed window/i.test(detay);
}

export type GonderimSecenegi = {
  /**
   * Mesajı bir yönetici (insan) gönderiyor: 24 saatlik pencere kapanmışsa
   * Instagram'ın HUMAN_AGENT etiketiyle (7 güne kadar) yeniden denenir.
   * Meta uygulamasında "Human Agent" izni yoksa bu deneme de reddedilir.
   * Asistanın otomatik cevaplarında KULLANILMAZ.
   */
  yoneticiGonderimi?: boolean;
};

async function igPost(
  token: string,
  yol: string,
  govde: Record<string, unknown>,
  secenek: GonderimSecenegi = {}
): Promise<{ message_id?: string; id?: string }> {
  const istek = (g: Record<string, unknown>) =>
    fetch(`${IG_API}${yol}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(g),
      signal: AbortSignal.timeout(20_000),
    });
  let yanit = await istek(govde);
  if (!yanit.ok) {
    let detay = await yanit.text().catch(() => "");
    if (secenek.yoneticiGonderimi && pencereDisiMi(detay)) {
      yanit = await istek({ ...govde, messaging_type: "MESSAGE_TAG", tag: "HUMAN_AGENT" });
      if (yanit.ok) return ((await yanit.json().catch(() => null)) ?? {}) as { message_id?: string; id?: string };
      detay = await yanit.text().catch(() => "");
    }
    if (pencereDisiMi(detay)) {
      throw new Error(
        "Instagram bu kişiye şu an mesaj göndermeye izin vermiyor: kişi son 24 saat içinde (yönetici gönderimlerinde 7 gün) size yazmamış. Kişi yeniden yazdığında gönderebilirsiniz."
      );
    }
    throw new Error(`Instagram gönderim hatası (${yanit.status}): ${detay.slice(0, 300)}`);
  }
  return ((await yanit.json().catch(() => null)) ?? {}) as { message_id?: string; id?: string };
}

/** Instagram tek mesajda en fazla 1000 karakter kabul eder; güvenli pay bırakılır. */
const MESAJ_SINIRI = 900;

/**
 * Uzun cevabı, Instagram sınırına sığacak parçalara böler. Önce paragraf,
 * sonra satır, sonra cümle sınırından keser; cümle ortasından bölmez.
 */
export function mesajiBol(metin: string, sinir = MESAJ_SINIRI): string[] {
  const temiz = metin.trim();
  if (temiz.length <= sinir) return temiz ? [temiz] : [];
  const parcalar: string[] = [];
  let kalan = temiz;
  while (kalan.length > sinir) {
    const pencere = kalan.slice(0, sinir + 1);
    const aday = [pencere.lastIndexOf("\n\n"), pencere.lastIndexOf("\n"), Math.max(pencere.lastIndexOf(". "), pencere.lastIndexOf("! "), pencere.lastIndexOf("? ")) + 1, pencere.lastIndexOf(" ")]
      .find((i) => i > sinir * 0.4);
    const kes = aday && aday > 0 ? aday : sinir;
    parcalar.push(kalan.slice(0, kes).trim());
    kalan = kalan.slice(kes).trim();
  }
  if (kalan) parcalar.push(kalan);
  return parcalar.filter(Boolean);
}

export type ManyChatMesaji = { type: "text"; text: string } | { type: "image"; url: string };

/** ManyChat Dynamic Block (v2) yanıtı. */
export function manychatBlogu(mesajlar: ManyChatMesaji[]) {
  return { version: "v2", content: { type: "instagram", messages: mesajlar } };
}

/**
 * ManyChat `subscriber_id`'yi sayı olarak bekler. Güvenli tam sayı aralığındaysa
 * sayı, değilse (hassasiyet kaybı olmasın diye) metin olarak gönderilir.
 */
function aboneKimligi(aboneId: string): number | string {
  const sayi = Number(aboneId);
  return /^\d+$/.test(aboneId) && Number.isSafeInteger(sayi) ? sayi : aboneId;
}

async function manychatGonder(apiKey: string, aboneId: string, mesajlar: ManyChatMesaji[]) {
  const yanit = await fetch(MANYCHAT_API, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      subscriber_id: aboneKimligi(aboneId),
      data: manychatBlogu(mesajlar),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const ham = await yanit.text().catch(() => "");
  let veri: { status?: string; message?: string } | null = null;
  try {
    veri = ham ? JSON.parse(ham) : null;
  } catch {
    // JSON olmayan yanıt: ham metin hata mesajına yazılır.
  }
  if (!yanit.ok || veri?.status === "error") {
    // Tam yanıt (message + details) panelde görünsün diye olduğu gibi yazılır.
    const detay = veri ? JSON.stringify(veri) : ham || "boş yanıt";
    throw new Error(`ManyChat gönderim hatası (${yanit.status}): ${detay.slice(0, 1500)}`);
  }
}

/** Kişinin kanalına göre metin mesajı gönderir; Instagram'da mesaj kimliğini döndürür. */
export async function metinGonder(
  ayar: DmAyarlar,
  kanal: DmKanal,
  aliciId: string,
  metin: string,
  secenek: GonderimSecenegi = {}
): Promise<string | undefined> {
  const anahtar = etkinAnahtarlar(ayar);
  if (kanal === "manychat") {
    if (!anahtar.manychat) throw new Error("ManyChat API anahtarı tanımlı değil.");
    await manychatGonder(anahtar.manychat, aliciId, mesajiBol(metin).map((text) => ({ type: "text" as const, text })));
    return undefined;
  }
  if (!anahtar.instagram) throw new Error("Instagram erişim anahtarı tanımlı değil.");
  // Uzun cevaplar sırayla, ayrı mesajlar olarak gider.
  let mid: string | undefined;
  for (const parca of mesajiBol(metin)) {
    const veri = await igPost(anahtar.instagram, "/me/messages", { recipient: { id: aliciId }, message: { text: parca } }, secenek);
    mid = veri.message_id;
  }
  return mid;
}

/** Herkese açık URL'deki görseli DM olarak gönderir. */
export async function gorselGonder(
  ayar: DmAyarlar,
  kanal: DmKanal,
  aliciId: string,
  url: string,
  secenek: GonderimSecenegi = {}
): Promise<string | undefined> {
  const anahtar = etkinAnahtarlar(ayar);
  if (kanal === "manychat") {
    if (!anahtar.manychat) throw new Error("ManyChat API anahtarı tanımlı değil.");
    await manychatGonder(anahtar.manychat, aliciId, [{ type: "image", url }]);
    return undefined;
  }
  if (!anahtar.instagram) throw new Error("Instagram erişim anahtarı tanımlı değil.");
  const veri = await igPost(
    anahtar.instagram,
    "/me/messages",
    { recipient: { id: aliciId }, message: { attachment: { type: "image", payload: { url } } } },
    secenek
  );
  return veri.message_id;
}

/** Instagram yorumuna herkese açık cevap yazar. */
export async function yorumaCevapVer(ayar: DmAyarlar, yorumId: string, metin: string): Promise<string | undefined> {
  const { instagram } = etkinAnahtarlar(ayar);
  if (!instagram) throw new Error("Instagram erişim anahtarı tanımlı değil.");
  const veri = await igPost(instagram, `/${encodeURIComponent(yorumId)}/replies`, { message: metin });
  return veri.id;
}
