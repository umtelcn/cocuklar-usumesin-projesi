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

/**
 * ManyChat Dynamic Block (v2). Instagram abonelerinde `content.type: "instagram"`
 * gerekir; Facebook Messenger abonelerinde `type` alanı gönderilmez.
 */
export function manychatBlogu(mesajlar: ManyChatMesaji[], facebook = false) {
  return { version: "v2", content: facebook ? { messages: mesajlar } : { type: "instagram", messages: mesajlar } };
}

/**
 * ManyChat `subscriber_id`'yi sayı olarak bekler. Güvenli tam sayı aralığındaysa
 * sayı, değilse (hassasiyet kaybı olmasın diye) metin olarak gönderilir.
 */
function aboneKimligi(aboneId: string): number | string {
  const sayi = Number(aboneId);
  return /^\d+$/.test(aboneId) && Number.isSafeInteger(sayi) ? sayi : aboneId;
}

async function manychatIstegi(apiKey: string, aboneId: string, mesajlar: ManyChatMesaji[], facebook: boolean) {
  const yanit = await fetch(MANYCHAT_API, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ subscriber_id: aboneKimligi(aboneId), data: manychatBlogu(mesajlar, facebook) }),
    signal: AbortSignal.timeout(20_000),
  });
  const ham = await yanit.text().catch(() => "");
  let veri: { status?: string; message?: string } | null = null;
  try {
    veri = ham ? JSON.parse(ham) : null;
  } catch {
    // JSON olmayan yanıt: ham metin hata mesajına yazılır.
  }
  const tamam = yanit.ok && veri?.status !== "error";
  // Tam yanıt (message + details) panelde görünsün diye olduğu gibi tutulur.
  return { tamam, durum: yanit.status, detay: (veri ? JSON.stringify(veri) : ham || "boş yanıt").slice(0, 1500) };
}

/**
 * ManyChat üzerinden gönderir. Önce kişinin kanalına uygun biçim denenir
 * (Instagram: `type: "instagram"`, Messenger: `type` yok). ManyChat biçimi
 * reddederse (400) diğer biçimle bir kez daha denenir; böylece kanal yanlış
 * kaydedilmiş olsa bile mesaj ulaşır.
 */
async function manychatGonder(apiKey: string, aboneId: string, mesajlar: ManyChatMesaji[], facebook = false) {
  if (mesajlar.length === 0) return;
  const ilk = await manychatIstegi(apiKey, aboneId, mesajlar, facebook);
  if (ilk.tamam) return;
  if (ilk.durum === 400) {
    const ikinci = await manychatIstegi(apiKey, aboneId, mesajlar, !facebook);
    if (ikinci.tamam) return;
  }
  throw new Error(`ManyChat gönderim hatası (${ilk.durum}): ${ilk.detay}`);
}

/** Kişi ManyChat üzerinden mi geliyor (Instagram ya da Messenger abonesi)? */
const manychatMi = (kanal: DmKanal) => kanal === "manychat" || kanal === "manychat_fb";

/** Kişinin kanalına göre metin mesajı gönderir; Instagram'da mesaj kimliğini döndürür. */
export async function metinGonder(
  ayar: DmAyarlar,
  kanal: DmKanal,
  aliciId: string,
  metin: string,
  secenek: GonderimSecenegi = {}
): Promise<string | undefined> {
  const anahtar = etkinAnahtarlar(ayar);
  if (manychatMi(kanal)) {
    if (!anahtar.manychat) throw new Error("ManyChat API anahtarı tanımlı değil.");
    await manychatGonder(
      anahtar.manychat,
      aliciId,
      mesajiBol(metin).map((text) => ({ type: "text" as const, text })),
      kanal === "manychat_fb"
    );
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

/** Birden çok mesajın gönderimi yarıda kaldı: o ana kadar gidenlerin kimlikleri saklanır. */
export class KismiGonderimHatasi extends Error {
  /** Başarıyla gönderilen parçaların mesaj kimlikleri (gönderim sırasıyla). */
  readonly gonderilenler: (string | undefined)[];

  constructor(message: string, gonderilenler: (string | undefined)[]) {
    super(message);
    this.gonderilenler = gonderilenler;
  }
}

/** ManyChat tek istekte en fazla 10 mesaj kabul eder. */
const MANYCHAT_MESAJ_SINIRI = 10;

/**
 * Metinleri SIRAYLA, her biri ayrı mesaj olacak şekilde gönderir (ör. teşekkür,
 * alıcı adı, IBAN: takipçi her birini ayrı ayrı basılı tutup kopyalayabilsin).
 * ManyChat'te tek istekle (sıra garanti), Instagram'da ardışık isteklerle gider.
 * Dönen dizi, her metin için (Instagram'da) son mesaj kimliğini içerir.
 * Metinler boş olmamalıdır.
 */
export async function metinlerGonder(
  ayar: DmAyarlar,
  kanal: DmKanal,
  aliciId: string,
  metinler: string[],
  secenek: GonderimSecenegi = {}
): Promise<(string | undefined)[]> {
  const anahtar = etkinAnahtarlar(ayar);
  if (manychatMi(kanal)) {
    if (!anahtar.manychat) throw new Error("ManyChat API anahtarı tanımlı değil.");
    const mesajlar = metinler.flatMap((m) => mesajiBol(m)).map((text) => ({ type: "text" as const, text }));
    for (let i = 0; i < mesajlar.length; i += MANYCHAT_MESAJ_SINIRI) {
      try {
        await manychatGonder(anahtar.manychat, aliciId, mesajlar.slice(i, i + MANYCHAT_MESAJ_SINIRI), kanal === "manychat_fb");
      } catch (err) {
        if (i === 0) throw err;
        throw new KismiGonderimHatasi(err instanceof Error ? err.message : "Gönderim yarıda kaldı.", []);
      }
    }
    return metinler.map(() => undefined);
  }
  const kimlikler: (string | undefined)[] = [];
  for (const metin of metinler) {
    try {
      kimlikler.push(await metinGonder(ayar, kanal, aliciId, metin, secenek));
    } catch (err) {
      if (kimlikler.length === 0) throw err;
      throw new KismiGonderimHatasi(err instanceof Error ? err.message : "Gönderim yarıda kaldı.", kimlikler);
    }
  }
  return kimlikler;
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
  if (manychatMi(kanal)) {
    if (!anahtar.manychat) throw new Error("ManyChat API anahtarı tanımlı değil.");
    await manychatGonder(anahtar.manychat, aliciId, [{ type: "image", url }], kanal === "manychat_fb");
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
