import {
  ayarlariOku,
  BAGIS_LINKI,
  canliSiteVerisi,
  etkinAnahtarlar,
  hafizaOku,
  hafizayaEkle,
  IBAN,
  IBAN_ALICI,
  INSANA_DEVRET,
  kampanyalariDegistir,
  kampanyalariOku,
  kisiGetir,
  kisiGuncelle,
  mesajEkle,
  mesajGuncelle,
  mesajlariOku,
  PROMPTA_GIDEN_HAFIZA,
  VARSAYILAN_MODEL,
  type DmAyarlar,
  type DmHafiza,
  type DmKampanya,
  type DmKanal,
  type DmKisi,
  type DmMesaj,
  type HafizaKaynak,
  type KisiKategori,
  type MesajTur,
} from "@/lib/dmStorage";
import { KismiGonderimHatasi, metinlerGonder, yorumaCevapVer } from "@/lib/dmGonderim";
import { paylasilanAileler, sadelestir, yardimBaglamiHazirla, type YardimBaglami } from "@/lib/dmYardimEslestirme";

/**
 * DM & Yorum Asistanının merkezi beyni: Meta Webhook, ManyChat ve panel
 * test sohbeti aynı karar mantığını kullanır.
 */

export type SohbetMesaji = { role: "user" | "assistant"; content: string };

/** AI'ya bağlam olarak verilen son mesaj sayısı. */
const BAGLAM_MESAJ_SAYISI = 15;

const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms));
const duz = (t: string) => t.replace(/\s+/g, " ").trim();
/** `parca`, `butun` ile aynı mı ya da (uzun cevap bölünerek gönderildiyse) onun bir parçası mı? */
const metinIcerir = (butun: string, parca: string) => duz(parca).length >= 8 ? duz(butun).includes(duz(parca)) : duz(butun) === duz(parca);

/* ------------------------------------------------------------------ */
/* İşaret (kalp / emoji / "ben" / "+") algılama                        */
/* ------------------------------------------------------------------ */

// Yalnızca açık destek işaretleri. "yardım" (yardım isteyen olabilir) ve dua
// ifadeleri ("amin", "maşallah") bilerek yok: bunlara IBAN göndermek yanlış olur.
const ISARET_KELIMELERI = new Set([
  "ben", "bende", "ben de", "benden", "destek", "destekçiyim", "varım", "ben varım",
  "+", "++", "+1", "katılıyorum", "ben katılıyorum", "ben yardım ederim", "ben destek olurum",
]);

/** Yalnızca emoji / kalp veya kısa bir destek işaretinden oluşan mesaj mı? */
export function isaretMi(metin: string): boolean {
  const sade = metin.trim();
  if (!sade) return false;
  // Harf veya rakam içermeyen kısa mesaj: emoji, kalp, "+" vb.
  if (sade.length <= 24 && !/[\p{L}\p{N}]/u.test(sade.replace(/\+1/g, ""))) return true;
  const kelime = sade
    .toLocaleLowerCase("tr")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}!.,]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  return ISARET_KELIMELERI.has(kelime);
}

/* ------------------------------------------------------------------ */
/* Prompt                                                              */
/* ------------------------------------------------------------------ */

/**
 * Gizli etiketler. Çıktı yarıda kesilirse kapanış `]]` gelmeyebilir; bu yüzden
 * etiket, `]]`, bir sonraki `[[` veya metnin sonunda biter (kapanmamış etiket de okunur).
 */
const ETIKET_DESENI = /\[\[\s*(KATEGOR[İI]|KAMPANYA|HAF[İI]ZA)\s*:\s*([\s\S]*?)(?:\]\]|(?=\[\[)|$)/gi;

type Baglam = {
  kisi: DmKisi | null;
  tur: MesajTur;
  isaret: boolean;
  /** Kişi (çoğu zaman hiçbir şey yazmadan) bağış dekontu gönderdi. */
  dekont?: boolean;
  kampanyalar: DmKampanya[];
  /** Şehir bazlı yardım başvurusu bağlamı (yorumlarda asla verilmez). */
  yardimBaglami?: string;
  /** Kişinin son yazdıkları: öğrenilen cevaplardan en ilgilileri seçmek için. */
  sonYazilan?: string;
};

function tlBicim(sayi: number) {
  return `${sayi.toLocaleString("tr-TR")} TL`;
}

/** Anlam taşımayan sık kelimeler (benzerlik hesabında sayılmaz). */
const DOLGU_KELIMELER = new Set([
  "merhaba", "selam", "merhabalar", "iyi", "gunler", "aksamlar", "icin", "ile", "ama", "bir", "bu", "su", "ben", "biz", "siz", "sen",
  "var", "yok", "mi", "mu", "ne", "nasil", "nedir", "olur", "olarak", "gibi", "daha", "cok", "lutfen", "acaba", "sey", "ve", "veya", "da", "de",
]);

function anahtarKelimeler(metin: string): string[] {
  return [...new Set(sadelestir(metin).split(/[^a-z0-9]+/).filter((k) => k.length >= 3 && !DOLGU_KELIMELER.has(k)))];
}

/** İki kelime aynı kökten mi? (Türkçe ekler için: ilk 5 harf ortak ya da biri diğerinin başı.) */
function kokEs(a: string, b: string): boolean {
  if (a === b) return true;
  const kisa = a.length <= b.length ? a : b;
  const uzun = a.length <= b.length ? b : a;
  return kisa.length >= 4 && uzun.startsWith(kisa.slice(0, Math.min(kisa.length, 5)));
}

/**
 * Öğrenilen cevapları, kişinin son yazdıklarına benzerliğe göre ayırır:
 * `benzer` (en ilgili en fazla 12 kayıt) ve `diger` (en yeni kayıtlar).
 * Böylece hafıza büyüdükçe ilgili cevap, en yeni 40 kaydın dışında kalsa da bulunur.
 */
export function ilgiliHafiza(hafiza: DmHafiza[], sonYazilan: string): { benzer: DmHafiza[]; diger: DmHafiza[] } {
  const sorgu = anahtarKelimeler(sonYazilan);
  const puanli = hafiza
    .map((h) => {
      const kelimeler = anahtarKelimeler(h.soru);
      const ortak = sorgu.filter((k) => kelimeler.some((x) => kokEs(k, x))).length;
      return { h, puan: kelimeler.length && sorgu.length ? ortak / Math.sqrt(kelimeler.length * sorgu.length) : 0 };
    })
    .filter((x) => x.puan >= 0.3)
    .sort((a, b) => b.puan - a.puan)
    .slice(0, 12);
  const benzer = puanli.map((x) => x.h);
  const diger = hafiza.filter((h) => !benzer.includes(h)).slice(0, PROMPTA_GIDEN_HAFIZA - benzer.length);
  return { benzer, diger };
}

/** Yayında (aktif) olan gönderiler, en yeni önce. */
export function aktifGonderiler(kampanyalar: DmKampanya[]): DmKampanya[] {
  return kampanyalar.filter((k) => k.aktif);
}

/** Aktif bir bağış çağrısı gönderisi var mı? (Kalp/işaret algılama yalnızca o zaman çalışır.) */
export function bagisGonderisiVar(kampanyalar: DmKampanya[]): boolean {
  return kampanyalar.some((k) => k.aktif && k.tur === "bagis");
}

async function sistemPromptu(ayar: DmAyarlar, b: Baglam): Promise<string> {
  const [site, hafiza] = await Promise.all([canliSiteVerisi(), hafizaOku()]);
  const parcalar: string[] = [ayar.sistem_talimati];

  const aktifler = aktifGonderiler(b.kampanyalar);
  if (aktifler.length) {
    parcalar.push(
      "[AKTİF GÖNDERİLER] — Şu an yayında olan hikaye/gönderilerimiz. Gelen mesajlar, aksi anlaşılmadıkça bunlarla ilgilidir. " +
        "Buradaki bilgileri sorulduğunda kullan, kendiliğinden hepsini sayıp dökme. Gönderiye özel talimatlar genel kurallardan ÖNCE gelir.\n" +
        aktifler
          .map((k) =>
            [
              `● (${k.id}) ${k.baslik} — ${k.tur === "bagis" ? "BAĞIŞ ÇAĞRISI" : "bilgi paylaşımı"}`,
              k.aciklama && `  Instagram açıklaması: ${k.aciklama.slice(0, 1500)}`,
              k.cocuk_bilgisi && `  İhtiyaç sahibi hakkında bildiklerimiz: ${k.cocuk_bilgisi.slice(0, 2500)}`,
              k.ozel_talimat && `  BU GÖNDERİYE ÖZEL TALİMAT: ${k.ozel_talimat.slice(0, 1000)}`,
            ]
              .filter(Boolean)
              .join("\n")
          )
          .join("\n")
    );
  } else {
    parcalar.push(
      "[AKTİF GÖNDERİLER]: Şu an tanımlı aktif gönderi yok. Gönderideki çocuk/aile hakkında ayrıntı sorulursa bilgi uydurma."
    );
  }

  if (ayar.hikaye_isaret_modu && bagisGonderisiVar(b.kampanyalar)) {
    parcalar.push(
      "DESTEK İŞARETİ: Şu an bağış çağrısı yapılan gönderimiz var. Takipçi hikayeye veya DM'e yalnızca kalp (❤️ 🤍 🌸 🙌), emoji ya da 'ben', 'destek', '+' gibi bir işaret bırakırsa bu 'Gönderideki çocuğumuz için bağış/destek yapmak istiyorum' demektir. " +
        `Soru sorma, insana devretme; içten ve kısa bir teşekkür et, bağış linkimizi (${BAGIS_LINKI}) ve banka bilgimizi paylaş:\nAlıcı: ${IBAN_ALICI}\nZiraat Bankası TL IBAN: ${IBAN}`
    );
  } else {
    parcalar.push(
      "KALP / EMOJİ: Takipçi yalnızca kalp veya emoji gönderirse bu bir beğeni ya da teşekkürdür; kısa ve sıcak bir karşılık ver, link veya IBAN gönderme."
    );
  }

  if (site.urunler.length) {
    parcalar.push(
      "SİTEDEKİ GÜNCEL BAĞIŞ KALEMLERİ (fiyat sorulursa bunları kullan, uydurma):\n" +
        site.urunler.map((u) => `- ${u.ad}: ${tlBicim(u.fiyat)}`).join("\n")
    );
  }
  if (site.gonderiler.length) {
    parcalar.push(
      "SON PAYLAŞILAN GÖNDERİLERİMİZ:\n" +
        site.gonderiler.map((g) => `- ${g.post_url}${g.likes ? ` (${g.likes} beğeni)` : ""}`).join("\n")
    );
  }

  if (b.yardimBaglami && b.tur !== "yorum") parcalar.push(b.yardimBaglami);

  if (b.kisi) {
    const k = b.kisi;
    const destekler = k.ilgili_kampanyalar
      .map((id) => b.kampanyalar.find((x) => x.id === id)?.baslik)
      .filter(Boolean);
    const satirlar = [
      k.username && `Kullanıcı adı: @${k.username}`,
      k.ad_soyad && `Adı: ${k.ad_soyad}`,
      `Kategori: ${k.kategori}`,
      k.ozet_hafiza && `Hakkındaki notlarımız: ${k.ozet_hafiza}`,
      destekler.length > 0 && `Destek olduğu / ilgilendiği çocuklar: ${destekler.join(", ")}`,
    ].filter(Boolean);
    parcalar.push(
      "BU KİŞİ HAKKINDA BİLDİKLERİMİZ (konuşmayı kaldığı yerden sürdür; bu bilgileri ve daha önce söylediklerini papağan gibi tekrar etme):\n" +
        satirlar.join("\n")
    );
  }

  const { benzer, diger } = ilgiliHafiza(hafiza, b.sonYazilan ?? "");
  const hafizaSatiri = (h: DmHafiza) => `Soru: ${h.soru}\nCevabımız: ${h.dogru_cevap}`;
  if (benzer.length) {
    parcalar.push(
      "[BU MESAJA BENZER SORULARA DAHA ÖNCE BİZİM VERDİĞİMİZ CEVAPLAR] — Bunları yöneticimiz bizzat yazdı. Soru gerçekten benzerse cevabı buradaki bilgi ve üslupla ver (kişiye ve duruma göre uyarlayarak); bu durumda insana devretme.\n" +
        benzer.map(hafizaSatiri).join("\n---\n")
    );
  }
  if (diger.length) {
    parcalar.push(
      "DAHA ÖNCE VERDİĞİMİZ DİĞER CEVAPLAR (üslup ve bilgi için örnek al):\n" + diger.map(hafizaSatiri).join("\n---\n")
    );
  }

  if (b.tur === "yorum") {
    parcalar.push(
      "BU MESAJ HERKESE AÇIK BİR GÖNDERİ YORUMU: Tek kısa, sıcak cümle ve 1-2 emoji ile cevap ver. Yorumda IBAN veya kişisel bilgi yazma; detay için DM'den yazmasını veya profildeki linki (cocuklarusumesindestek.com) söyle. Olumsuz, şikayetçi veya tartışmalı yorumlarda yalnızca [INSANA_DEVRET] yaz."
    );
  }

  parcalar.push(
    "IBAN PAYLAŞIRKEN: Banka bilgisini her zaman ayrı satırlarda 'Alıcı: …' ve 'IBAN: …' olarak yaz. Sistem alıcı adını ve IBAN'ı, takipçi kolayca kopyalayabilsin diye ayrı mesajlar olarak gönderir; bu satırlardan önce teşekkürünü ve kısa açıklamanı yaz.\n\n" +
      "TAMLIK: Cevabı asla yarım bırakma. Bir sayı söylediysen ('iki ailemiz var' gibi) o kadarını eksiksiz yaz. Uzun açıklama yerine kısa ve tam cümleler kur.\n\n" +
      "ÇIKTI BİÇİMİ: Önce kişiye gidecek cevabı yaz. Ardından, kişinin GÖRMEYECEĞİ şu üç etiketi ayrı satırlarda ekle:\n" +
      "[[KATEGORI: bagisci | yardim_isteyen | genel]]  (bağış/destek niyeti → bagisci; yardım/eşya/erzak isteyen → yardim_isteyen)\n" +
      "[[KAMPANYA: <kişinin ilgilendiği / destek olmak istediği gönderinin parantez içindeki kimliği veya yok>]]\n" +
      "[[HAFIZA: kişi hakkında güncel not — EN FAZLA 1 kısa cümle, en çok 15 kelime (adı, ne istediği, destek durumu)]]\n" +
      `İnsana devrediyorsan cevap yerine yalnızca ${INSANA_DEVRET} yaz ve yine etiketleri ekle.`
  );

  return parcalar.filter((p) => p && p.trim()).join("\n\n");
}

/** Kayıtlı konuşmayı model mesaj dizisine çevirir (ardışık aynı roller birleştirilir). */
export function gecmistenSohbet(mesajlar: DmMesaj[]): SohbetMesaji[] {
  const ham: SohbetMesaji[] = [];
  for (const m of mesajlar.slice(-BAGLAM_MESAJ_SAYISI)) {
    if (m.yon === "gelen") {
      const onEk =
        m.tur === "hikaye_yaniti" ? "[Hikayeye yanıt] "
        : m.tur === "hikaye_paylasimi" ? "[Bizi hikayesinde paylaştı] "
        : m.tur === "yorum" ? "[Gönderiye yorum] "
        : m.tur === "tepki" ? "[Mesaja tepki] "
        : m.tur === "ek" && !m.mesaj.startsWith("[") ? "[Görsel / ek gönderdi] "
        : "";
      const icerik = `${onEk}${m.mesaj}`.trim();
      if (icerik) ham.push({ role: "user", content: icerik });
    } else if (m.durum !== "hata") {
      const icerik = m.mesaj || (m.gorsel_url ? "[Teslimat fotoğrafı gönderildi]" : "");
      if (icerik) ham.push({ role: "assistant", content: icerik });
    }
  }
  return sohbetDuzenle(ham);
}

function sohbetDuzenle(liste: SohbetMesaji[]): SohbetMesaji[] {
  const birlesik: SohbetMesaji[] = [];
  for (const m of liste) {
    const son = birlesik[birlesik.length - 1];
    if (son && son.role === m.role) son.content += `\n${m.content}`;
    else birlesik.push({ ...m });
  }
  if (birlesik[0]?.role === "assistant") {
    birlesik.unshift({ role: "user", content: "[Önceki konuşmanın devamı]" });
  }
  return birlesik;
}

/** İstemciden gelen (test sohbeti) geçmişi doğrular. */
export function sohbetiTemizle(gecmis: unknown): SohbetMesaji[] {
  if (!Array.isArray(gecmis)) return [];
  return sohbetDuzenle(
    gecmis
      .filter(
        (m): m is SohbetMesaji =>
          !!m &&
          typeof m === "object" &&
          ((m as SohbetMesaji).role === "user" || (m as SohbetMesaji).role === "assistant") &&
          typeof (m as SohbetMesaji).content === "string" &&
          (m as SohbetMesaji).content.trim() !== ""
      )
      .slice(-20)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }))
  );
}

/* ------------------------------------------------------------------ */
/* OpenRouter                                                          */
/* ------------------------------------------------------------------ */

/** Normal cevap için üst sınır; kesilirse bir kez iki katıyla yeniden denenir. */
const CEVAP_TOKEN_SINIRI = 800;
/** Bakiye çok düşükken (402) son çare olarak denenen sınır. */
const DUSUK_BAKIYE_TOKEN_SINIRI = 450;

type ModelYaniti = { metin: string; kesildi: boolean };

async function modelIstegi(ayar: DmAyarlar, sistem: string, mesajlar: SohbetMesaji[], maxTokens: number) {
  const { openrouter } = etkinAnahtarlar(ayar);
  if (!openrouter) throw new Error("OpenRouter API anahtarı tanımlı değil.");
  const yanit = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${openrouter}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://cocuklarusumesindestek.com",
      "X-Title": "Cocuklar Usumesin DM",
    },
    body: JSON.stringify({
      model: ayar.model || VARSAYILAN_MODEL,
      temperature: 0.7,
      max_tokens: maxTokens,
      messages: [{ role: "system", content: sistem }, ...mesajlar],
    }),
    signal: AbortSignal.timeout(50_000),
  });
  const veri = (await yanit.json().catch(() => null)) as {
    choices?: { message?: { content?: string }; finish_reason?: string; native_finish_reason?: string }[];
    error?: { message?: string };
  } | null;
  const secim = veri?.choices?.[0];
  return {
    durum: yanit.status,
    tamam: yanit.ok,
    hata: veri?.error?.message ?? "bilinmiyor",
    metin: secim?.message?.content?.trim() ?? "",
    kesildi: /length|max_tokens/i.test(`${secim?.finish_reason ?? ""} ${secim?.native_finish_reason ?? ""}`),
  };
}

/**
 * Modeli çağırır. Cevap uzunluk sınırına takılıp yarıda kesildiyse bir kez
 * iki katı sınırla yeniden dener; bakiye yetersizse (402) düşük sınırla dener.
 * `kesildi: true` dönerse metin hâlâ eksiktir (çağıran taraf tam cümleye keser).
 */
async function modelCagir(
  ayar: DmAyarlar,
  sistem: string,
  mesajlar: SohbetMesaji[],
  maxTokens = CEVAP_TOKEN_SINIRI
): Promise<ModelYaniti> {
  let sonuc = await modelIstegi(ayar, sistem, mesajlar, maxTokens);
  if (sonuc.durum === 402 && maxTokens > DUSUK_BAKIYE_TOKEN_SINIRI) {
    sonuc = await modelIstegi(ayar, sistem, mesajlar, DUSUK_BAKIYE_TOKEN_SINIRI);
  } else if (sonuc.tamam && sonuc.kesildi) {
    const tekrar = await modelIstegi(ayar, sistem, mesajlar, maxTokens * 2);
    if (tekrar.tamam && tekrar.metin) sonuc = tekrar;
  }
  if (!sonuc.tamam) throw new Error(`OpenRouter hatası (${sonuc.durum}): ${sonuc.hata}`);
  if (!sonuc.metin) throw new Error("OpenRouter boş cevap döndürdü.");
  return { metin: sonuc.metin, kesildi: sonuc.kesildi };
}

/**
 * Yarıda kesilmiş metni son tamamlanmış cümlede / satırda bitirir; yarım
 * kalan liste maddesi veya cümle takipçiye gönderilmez.
 */
export function tamCumleyeKes(metin: string): string {
  const satirlar = metin.trimEnd().split("\n");
  const son = satirlar[satirlar.length - 1].trimEnd();
  // Satır zaten tamamlanmış mı? (noktalama / emoji ile ya da tam bir telefon numarasıyla bitiyor)
  const sondakiRakamlar = (son.match(/[\d\s()+-]+$/)?.[0] ?? "").replace(/\D/g, "").length;
  if (/[.!?…:)]$/.test(son) || /\p{Extended_Pictographic}️?$/u.test(son) || sondakiRakamlar >= 10) {
    return satirlar.join("\n").trimEnd();
  }
  // Son tamamlanmış cümleyi bul; "2." gibi liste numarası cümle sonu sayılmaz.
  let bitis = -1;
  for (const m of son.matchAll(/[.!?…](?=\s)/g)) {
    if (!/^\s*\d+$/.test(son.slice(0, m.index))) bitis = m.index;
  }
  if (bitis >= 0) satirlar[satirlar.length - 1] = son.slice(0, bitis + 1);
  else satirlar.pop();
  return satirlar.join("\n").trimEnd();
}

/** Tek seferlik metin üretimi (ör. teşekkür mesajı); kesilirse tam cümlede bitirilir. */
export async function openrouterCagir(
  ayar: DmAyarlar,
  sistem: string,
  mesajlar: SohbetMesaji[],
  maxTokens = CEVAP_TOKEN_SINIRI
): Promise<string> {
  const { metin, kesildi } = await modelCagir(ayar, sistem, mesajlar, maxTokens);
  return kesildi ? tamCumleyeKes(metin) || metin : metin;
}

/** Model dekont için uygun cevap üretemezse gönderilen sabit teşekkür. */
const DEKONT_TESEKKURU = "Dekontunuz ulaştı, Allah hayrınızı kabul etsin, gönlünüze sağlık 🤍";

/** Yalnızca Instagram / Facebook medya sunucularından görsel indirilir. */
function instagramMedyasiMi(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && /(^|\.)(fbsbx\.com|cdninstagram\.com|fbcdn\.net)$/i.test(u.hostname);
  } catch {
    return false;
  }
}

/** Dosyanın gerçek türü, ilk baytlarından (sunucunun bildirdiği türe güvenilmez). */
export function dosyaTuru(veri: Buffer): "image/jpeg" | "image/png" | "image/gif" | "image/webp" | "application/pdf" | null {
  if (veri.length < 12) return null;
  if (veri[0] === 0xff && veri[1] === 0xd8) return "image/jpeg";
  if (veri.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "image/png";
  if (veri.subarray(0, 4).toString("latin1") === "GIF8") return "image/gif";
  if (veri.subarray(0, 4).toString("latin1") === "RIFF" && veri.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  // Bazı PDF'lerde başlıktan önce birkaç bayt bulunabilir.
  if (veri.subarray(0, 1024).toString("latin1").includes("%PDF-")) return "application/pdf";
  return null;
}

/** Dekont olarak incelenebilecek en büyük dosya (fotoğraf veya PDF). */
const DEKONT_DOSYA_SINIRI = 8 * 1024 * 1024;

/**
 * Gelen dosya (fotoğraf veya PDF) bir banka dekontu / ödeme makbuzu mu? Dosya
 * indirilip modele gösterilir. Emin olunamayan her durumda (indirilemedi,
 * desteklenmeyen tür, model kararsız) `false` döner; o zaman mesaj yöneticiye bırakılır.
 */
export async function dekontMu(ayar: DmAyarlar, url: string): Promise<boolean> {
  const { openrouter } = etkinAnahtarlar(ayar);
  if (!openrouter || !instagramMedyasiMi(url)) return false;

  const dosya = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!dosya.ok) return false;
  const veri = Buffer.from(await dosya.arrayBuffer());
  if (veri.length === 0 || veri.length > DEKONT_DOSYA_SINIRI) return false;
  const tur = dosyaTuru(veri);
  return tur ? dosyaDekontMu(ayar, tur, veri) : false;
}

/** İndirilmiş fotoğrafı veya PDF'i modele gösterip dekont olup olmadığını sorar. */
export async function dosyaDekontMu(ayar: DmAyarlar, tur: string, veri: Buffer): Promise<boolean> {
  const { openrouter } = etkinAnahtarlar(ayar);
  if (!openrouter) return false;
  const adres = `data:${tur};base64,${veri.toString("base64")}`;
  const dosyaParcasi =
    tur === "application/pdf"
      ? { type: "file", file: { filename: "belge.pdf", file_data: adres } }
      : { type: "image_url", image_url: { url: adres } };
  const yanit = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${openrouter}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://cocuklarusumesindestek.com",
      "X-Title": "Cocuklar Usumesin DM",
    },
    body: JSON.stringify({
      model: ayar.model || VARSAYILAN_MODEL,
      temperature: 0,
      max_tokens: 20,
      messages: [
        {
          role: "system",
          content:
            "Bir yardım derneğinin Instagram / Messenger hesabına gelen fotoğraf ve PDF belgelerini sınıflandırıyorsun. Belge; banka havale/EFT/FAST dekontu, para transferi onay ekranı, ödeme makbuzu veya bağış ödemesinin başarılı olduğunu gösteren bir ekran görüntüsüyse yalnızca DEKONT yaz. Başka her şey için (fotoğraf, eşya, çocuk, fatura, rapor, başka bir belge ya da ekran görüntüsü, emin değilsen) yalnızca DIGER yaz. Başka hiçbir şey yazma.",
        },
        { role: "user", content: [{ type: "text", text: "Bu belge nedir?" }, dosyaParcasi] },
      ],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  const cevap = (await yanit.json().catch(() => null)) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } } | null;
  if (!yanit.ok) {
    console.error(`Dekont sınıflandırma hatası (${yanit.status}):`, cevap?.error?.message ?? "bilinmiyor");
    return false;
  }
  const metin = (cevap?.choices?.[0]?.message?.content ?? "").toLocaleUpperCase("tr");
  return metin.includes("DEKONT") && !/DIGER|DİĞER/.test(metin);
}

/* ------------------------------------------------------------------ */
/* IBAN ve alıcı adı ayrı mesajlarda                                   */
/* ------------------------------------------------------------------ */

const KOPYALAMA_IPUCU = "Ziraat Bankası hesap bilgilerimiz aşağıda, basılı tutarak kopyalayabilirsiniz 👇";
const KISA_KOPYALAMA_IPUCU = "Hesap bilgilerimiz aşağıda, basılı tutarak kopyalayabilirsiniz 👇";
const BOSLUKLU_IBAN = /\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/g;
/** "Ziraat Bankası TL IBAN: TR…", "IBAN'ımız: TR…", "IBAN numaramız TR…" ya da yalnızca "TR…". */
const ETIKETLI_IBAN = new RegExp(
  `(?:(?:Ziraat\\s+Bankas[ıi]\\s*)?(?:TL\\s*)?IBAN(?:['’][a-zçğıöşü]+)?(?:\\s*(?:numaram[ıi]z|numaras[ıi]|no))?\\s*[:：]?\\s*)?${IBAN}`,
  "giu"
);
/** "Alıcı: …", "Alıcı adı: …", "Hesap sahibi: …" (satır sonuna ya da IBAN etiketine kadar). */
const ETIKETLI_ALICI =
  /(?:Al[ıi]c[ıi](?:\s*ad[ıi])?|Hesap\s+(?:sahibi|ad[ıi]))\s*[:：]\s*[^\n]*?(?=\s*(?:Ziraat\s+Bankas|TL\s*IBAN|IBAN\b|TR\d{24})|$)/gimu;
/** IBAN çıkarıldıktan sonra tek başına kalan banka başlıkları. */
const BANKA_BASLIGI =
  /^(?:ziraat\s+bankas[ıi](?:\s+tl)?(?:\s+hesab[ıi](?:m[ıi]z)?)?|banka\s+bilgilerimiz|hesap\s+bilgilerimiz|banka\s+hesab[ıi]m[ıi]z|havale\s*\/?\s*eft\s+bilgilerimiz)\s*[:：]?$/iu;

const sadeAd = (t: string) =>
  t.toLocaleLowerCase("tr").replace(/[^\p{L}\s]/gu, "").replace(/\s+/g, " ").trim();

/**
 * Cevapta derneğin IBAN'ı varsa, takipçi kolayca kopyalayabilsin diye cevabı
 * ayrı mesajlara böler: [teşekkür / açıklama, alıcı adı, IBAN, (varsa) devamı].
 * Alıcı adı ve IBAN, modelin yazdığından bağımsız olarak HER ZAMAN resmi
 * değerleriyle gönderilir. IBAN yoksa cevap tek parça olarak döner.
 */
export function ibanParcala(metin: string): string[] {
  const duz = metin.replace(BOSLUKLU_IBAN, (x) => x.replace(/\s/g, ""));
  if (!duz.includes(IBAN)) return [metin];

  const once: string[] = [];
  const sonra: string[] = [];
  let bankaGoruldu = false;
  for (const satir of duz.split("\n")) {
    let kalan = satir.replace(ETIKETLI_IBAN, "").replace(ETIKETLI_ALICI, "");
    const yalnizBanka = sadeAd(kalan) === sadeAd(IBAN_ALICI) || BANKA_BASLIGI.test(kalan.trim());
    const bankaSatiri = kalan !== satir || yalnizBanka;
    if (yalnizBanka) kalan = "";
    kalan = kalan.replace(/\s+([.,;:!?])/g, "$1").replace(/[ \t]{2,}/g, " ").trimEnd();
    if (bankaSatiri) {
      if (/[\p{L}\p{N}]/u.test(kalan)) (bankaGoruldu ? sonra : once).push(kalan);
      bankaGoruldu = true;
    } else {
      (bankaGoruldu ? sonra : once).push(satir);
    }
  }

  const birlestir = (l: string[]) => l.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  let ilk = birlestir(once).replace(/\s*[:：]\s*$/u, ".");
  if (!/👇|kopyala|aşağıda/iu.test(ilk)) {
    // Model bankayı zaten andıysa ipucunda tekrar edilmez.
    const ipucu = /ziraat/iu.test(ilk) ? KISA_KOPYALAMA_IPUCU : KOPYALAMA_IPUCU;
    ilk = ilk ? `${ilk}\n\n${ipucu}` : ipucu;
  }
  const son = birlestir(sonra);
  return [ilk, IBAN_ALICI, IBAN, ...(son ? [son] : [])];
}

export type AiKarari = {
  cevap: string;
  devret: boolean;
  kategori: KisiKategori | null;
  kampanya_id: string | null;
  ozet: string | null;
};

/** Model çıktısındaki gizli etiketleri ayıklar; kişiye gidecek metni temizler. */
export function ciktiyiAyristir(ham: string, kampanyalar: DmKampanya[]): AiKarari {
  let kategori: KisiKategori | null = null;
  let kampanya_id: string | null = null;
  let ozet: string | null = null;
  for (const [, ad, degerHam] of ham.matchAll(ETIKET_DESENI)) {
    const deger = degerHam.trim();
    const etiket = ad.toLocaleUpperCase("tr").replace(/İ/g, "I");
    if (etiket === "KATEGORI") {
      const k = deger.toLocaleLowerCase("tr").replace(/ı/g, "i").replace(/[^a-z_]/g, "");
      if (k === "bagisci" || k === "yardim_isteyen" || k === "genel") kategori = k;
    } else if (etiket === "KAMPANYA") {
      const id = deger.replace(/[()\s]/g, "");
      if (kampanyalar.some((x) => x.id === id)) kampanya_id = id;
    } else if (etiket === "HAFIZA" && deger && !/^yok$/i.test(deger)) {
      ozet = deger.slice(0, 1500);
    }
  }

  // Kişiye gidecek metin: ilk `[[` işaretinden sonrası (kapanmış ya da kapanmamış
  // tüm gizli etiketler) ASLA gönderilmez. Etiketler cevaptan önce yazıldıysa
  // (beklenmeyen sıra) yalnızca etiketler ayıklanır, kalan metin kullanılır.
  let cevap = ham.replace(/\[\[[\s\S]*$/, "").trim();
  if (!cevap) cevap = ham.replace(ETIKET_DESENI, "").replace(/\[\[[\s\S]*$/, "").trim();
  // Kesilme tam etiket açılırken olduysa sonda tek "[" kalabilir.
  cevap = cevap.replace(/\[+\s*$/, "").trim();
  // IBAN her zaman boşluksuz gider (öğrenilen cevaplarda boşluklu yazılmış olsa bile).
  cevap = cevap.replace(/\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/g, (iban) => iban.replace(/\s/g, ""));

  const devret = cevap.includes(INSANA_DEVRET);
  return { cevap: devret ? INSANA_DEVRET : cevap, devret, kategori, kampanya_id, ozet };
}

/** Bağlam + konuşma ile cevap üretir (webhook, ManyChat ve test sohbeti ortak). */
export async function cevapUret(
  ayar: DmAyarlar,
  sohbet: SohbetMesaji[],
  baglam: Omit<Baglam, "kampanyalar"> & { kampanyalar?: DmKampanya[] }
): Promise<AiKarari> {
  const kampanyalar = baglam.kampanyalar ?? (await kampanyalariOku());
  const mesajlar = sohbetDuzenle([...sohbet]);
  // Öğrenilen cevaplar, kişinin son yazdıklarına benzerliğe göre seçilir.
  const sonYazilan = mesajlar.filter((m) => m.role === "user").slice(-2).map((m) => m.content).join(" ");
  const sistem = await sistemPromptu(ayar, { ...baglam, kampanyalar, sonYazilan });
  if (baglam.isaret && mesajlar.length) {
    const son = mesajlar[mesajlar.length - 1];
    if (son.role === "user") {
      son.content +=
        "\n\n(Sistem notu: Bu bir hikaye/destek işareti — hikayedeki çocuğumuz için bağış/destek isteği olarak algıla; teşekkür et, link ve IBAN paylaş.)";
    }
  }
  if (baglam.dekont && mesajlar.length) {
    const son = mesajlar[mesajlar.length - 1];
    if (son.role === "user") {
      son.content +=
        "\n\n(Sistem notu: Kişi az önce bağışının banka dekontunu gönderdi. Dekontun ulaştığını belirt, içten bir teşekkür ve dua et ('Allah hayrınızı kabul etsin' gibi). Tutar söyleme, soru sorma, link veya IBAN gönderme, insana devretme.)";
    }
  }
  const yanit = await modelCagir(ayar, sistem, mesajlar);
  const karar = ciktiyiAyristir(yanit.metin, kampanyalar);
  // İki denemede de sınıra takıldıysa yarım cümle / yarım liste maddesi gönderilmez.
  if (yanit.kesildi && !karar.devret) karar.cevap = tamCumleyeKes(karar.cevap);
  if (!karar.devret && !karar.cevap) throw new Error("Model boş cevap döndürdü.");
  if (baglam.isaret) karar.kategori = "bagisci";
  if (baglam.dekont) {
    karar.kategori = "bagisci";
    if (karar.devret || !karar.cevap) {
      karar.devret = false;
      karar.cevap = DEKONT_TESEKKURU;
    }
  }
  return karar;
}

/* ------------------------------------------------------------------ */
/* Gelen mesaj işleme                                                  */
/* ------------------------------------------------------------------ */

export type GelenOlay = {
  kanal: DmKanal;
  kisi_id: string;
  username?: string;
  ad_soyad?: string;
  metin: string;
  tur: Exclude<MesajTur, "kampanya_tesekkur">;
  mid?: string;
  gorsel_url?: string | null;
  yorum_id?: string;
};

export type IslemSonucu =
  /** `parcalar`: takipçiye ayrı mesajlar olarak giden metinler (ör. teşekkür, alıcı adı, IBAN). */
  | { durum: "cevaplandi"; cevap: string; parcalar: string[] }
  | { durum: "insana_devredildi" | "atlandi" | "kapali" | "durduruldu" | "hata"; cevap?: undefined; not?: string };

type IsleSecenekleri = {
  /** true: gecikme uygula + cevabı kanaldan kendisi gönder. false: cevabı döndür (ManyChat senkron). */
  gonder: boolean;
};

/** Bağış niyetindeki kişiyi ilgili kampanyanın bağışçı listesine ekler. */
async function kampanyayaBagla(kampanyaId: string, kisiId: string) {
  await kampanyalariDegistir((liste) =>
    liste.map((k) =>
      k.id === kampanyaId && !k.bagisci_id_listesi.includes(kisiId)
        ? { ...k, bagisci_id_listesi: [...k.bagisci_id_listesi, kisiId] }
        : k
    )
  ).catch((err) => console.error("Kişi kampanyaya eklenemedi:", err));
}

export async function gelenIsle(olay: GelenOlay, { gonder }: IsleSecenekleri): Promise<IslemSonucu> {
  const ayar = await ayarlariOku();
  const yorum = olay.tur === "yorum";

  // Meta aynı olayı tekrar gönderebilir.
  if (olay.mid) {
    const onceki = await mesajlariOku(olay.kisi_id);
    if (onceki.some((m) => m.mid === olay.mid && m.yon === "gelen")) return { durum: "atlandi", not: "Tekrar eden olay" };
  }

  const ek = olay.tur === "ek";
  // Görsel geldiyse ve asistan açıksa önce "dekont mu?" diye bakılır; diğer ekler doğrudan yöneticiye kalır.
  const dekontDenenir = ek && ayar.aktif && ayar.dekont_tesekkur && Boolean(olay.gorsel_url);
  const yoneticiyeKalir = ek && !dekontDenenir;
  const [gelen] = await mesajEkle(
    olay.kisi_id,
    {
      yon: "gelen",
      mesaj: olay.metin,
      tur: olay.tur,
      mid: olay.mid,
      yorum_id: olay.yorum_id,
      gorsel_url: olay.gorsel_url ?? null,
      ...(yoneticiyeKalir ? { durum: "insana_devredildi" as const } : {}),
    },
    (k) => ({
      ...(k.kanal !== olay.kanal ? { kanal: olay.kanal } : {}),
      ...(olay.username ? { username: olay.username } : {}),
      ...(olay.ad_soyad && !k.ad_soyad ? { ad_soyad: olay.ad_soyad } : {}),
      ...(yoneticiyeKalir ? { insan_bekliyor: true } : {}),
    }),
    { kanal: olay.kanal, username: olay.username, ad_soyad: olay.ad_soyad }
  );

  /** Eki (dekont olmayan görsel vb.) mesaj kutusunda işaretleyip yöneticiye bırakır. */
  const ekiYoneticiyeBirak = async (not: string): Promise<IslemSonucu> => {
    await mesajGuncelle(olay.kisi_id, gelen.id, { durum: "insana_devredildi" });
    await kisiGuncelle(olay.kisi_id, { insan_bekliyor: true });
    return { durum: "insana_devredildi", not };
  };

  if (yoneticiyeKalir) return { durum: "insana_devredildi", not: "Görsel / ek içeriyor" };
  if (olay.tur === "tepki") return { durum: "atlandi", not: "Mesaja tepki" };
  if (!(yorum ? ayar.yorum_cevapla_aktif : ayar.aktif)) return { durum: "kapali" };

  let kisi = await kisiGetir(olay.kisi_id);
  if (kisi?.bot_durduruldu) return ek ? ekiYoneticiyeBirak("Bot bu kişi için durdurulmuş") : { durum: "durduruldu" };

  if (gonder && ayar.gecikme_saniye > 0) {
    await bekle(ayar.gecikme_saniye * 1000);
    // Bu arada kişi yeni mesaj attıysa, en son mesajın işleyicisi hepsini birlikte cevaplar.
    const guncel = await mesajlariOku(olay.kisi_id);
    const sonGelen = [...guncel].reverse().find((m) => m.yon === "gelen" && m.tur !== "tepki");
    if (!yorum && sonGelen && sonGelen.id !== gelen.id) return { durum: "atlandi", not: "Yeni mesaj geldi" };
    // Yönetici araya girdiyse veya sistem durdurulduysa cevap verilmez.
    kisi = await kisiGetir(olay.kisi_id);
    if (kisi?.bot_durduruldu) return ek ? ekiYoneticiyeBirak("Bot bu kişi için durdurulmuş") : { durum: "durduruldu" };
    if (guncel.some((m) => m.yon === "admin_giden" && m.tarih > gelen.tarih)) return { durum: "durduruldu" };
    const tazeAyar = await ayarlariOku();
    if (!(yorum ? tazeAyar.yorum_cevapla_aktif : tazeAyar.aktif)) return ek ? ekiYoneticiyeBirak("Asistan kapalı") : { durum: "kapali" };
  }

  // Görsel: dekont değilse (ya da emin olunamadıysa) cevap verilmez, yöneticiye kalır.
  if (ek) {
    const dekont = await dekontMu(ayar, olay.gorsel_url ?? "").catch((err) => {
      console.error("Görsel sınıflandırılamadı:", err);
      return false;
    });
    if (!dekont) return ekiYoneticiyeBirak("Görsel / ek içeriyor");
    await mesajGuncelle(olay.kisi_id, gelen.id, { mesaj: "[Bağış dekontu gönderdi]", not: "Dekont olarak algılandı" });
  }

  try {
    const kampanyalar = await kampanyalariOku();
    // Kalp / işaret yalnızca aktif bir bağış çağrısı varken destek isteği sayılır.
    const isaret = !ek && ayar.hikaye_isaret_modu && bagisGonderisiVar(kampanyalar) && isaretMi(olay.metin);
    const mesajlar = await mesajlariOku(olay.kisi_id);
    // Yorumlar herkese açık tek cevaplık; DM geçmişiyle karıştırılmaz.
    const sohbet = yorum
      ? [{ role: "user" as const, content: `[Gönderiye yorum] ${olay.metin}` }]
      : gecmistenSohbet(mesajlar);
    const yardim: YardimBaglami =
      ayar.yardim_eslestirme_aktif && !yorum && !ek
        ? await yardimBaglamiHazirla(
            mesajlar.filter((m) => m.yon === "gelen" && m.mesaj).slice(-BAGLAM_MESAJ_SAYISI).map((m) => m.mesaj),
            kisi?.paylasilan_talepler ?? []
          ).catch((err) => {
            console.error("Yardım başvurusu bağlamı hazırlanamadı:", err);
            return { metin: "", aileler: [] };
          })
        : { metin: "", aileler: [] };
    const karar = await cevapUret(ayar, sohbet, { kisi, tur: olay.tur, isaret, dekont: ek, kampanyalar, yardimBaglami: yardim.metin });
    const yeniPaylasilan = karar.devret ? [] : paylasilanAileler(karar.cevap, yardim.aileler);

    const kampanyaId =
      karar.kategori === "bagisci"
        ? // Model gönderi belirtmediyse en yeni aktif bağış çağrısına yazılır.
          (karar.kampanya_id ?? kampanyalar.find((k) => k.aktif && k.tur === "bagis")?.id ?? null)
        : karar.kampanya_id;

    const kisiYamasi = (k: DmKisi) => ({
      ...(karar.kategori && !(k.kategori === "bagisci" && karar.kategori === "genel") ? { kategori: karar.kategori } : {}),
      ...(karar.ozet ? { ozet_hafiza: karar.ozet } : {}),
      ...(kampanyaId && !k.ilgili_kampanyalar.includes(kampanyaId)
        ? { ilgili_kampanyalar: [...k.ilgili_kampanyalar, kampanyaId] }
        : {}),
      ...(yeniPaylasilan.some((id) => !k.paylasilan_talepler.includes(id))
        ? { paylasilan_talepler: [...new Set([...k.paylasilan_talepler, ...yeniPaylasilan])] }
        : {}),
      insan_bekliyor: karar.devret,
    });

    if (kampanyaId && karar.kategori === "bagisci") await kampanyayaBagla(kampanyaId, olay.kisi_id);

    if (karar.devret) {
      // Asistanın cevap veremediği mesaj, mesaj kutusunda işaretli görünür.
      await mesajGuncelle(olay.kisi_id, gelen.id, { durum: "insana_devredildi" });
      await kisiGuncelle(olay.kisi_id, kisiYamasi);
      return { durum: "insana_devredildi" };
    }

    // IBAN paylaşılıyorsa alıcı adı ve IBAN ayrı mesajlar olarak gider (kolay kopyalama).
    // Yorumlar herkese açık tek cevaptır; bölünmez.
    const parcalar = yorum ? [karar.cevap] : ibanParcala(karar.cevap);
    const modelNotu = `Model: ${ayar.model}${isaret ? " · İşaret algılandı" : ""}${ek ? " · Dekont algılandı" : ""}`;
    /** Gönderilen parçaları (her biri ayrı mesaj) konuşma geçmişine yazar. */
    const kaydet = (kimlikler: (string | undefined)[], adet: number) =>
      mesajEkle(
        olay.kisi_id,
        parcalar.slice(0, adet).map((mesaj, i) => ({
          yon: "ai_giden" as const,
          mesaj,
          tur: yorum ? ("yorum" as const) : ("dm" as const),
          mid: kimlikler[i],
          durum: "gonderildi" as const,
          kampanya_id: kampanyaId,
          ...(i === 0 ? { not: modelNotu } : {}),
        })),
        kisiYamasi
      );

    let kimlikler: (string | undefined)[] = [];
    if (gonder) {
      try {
        kimlikler = yorum && olay.yorum_id
          ? [await yorumaCevapVer(ayar, olay.yorum_id, karar.cevap)]
          : await metinlerGonder(ayar, olay.kanal, olay.kisi_id, parcalar);
      } catch (err) {
        // Bir kısmı gittiyse, gidenler geçmişte görünsün; kalanı hata olarak işaretlenir.
        if (err instanceof KismiGonderimHatasi) {
          await kaydet(err.gonderilenler, Math.max(1, err.gonderilenler.length)).catch(() => {});
        }
        throw err;
      }
    }
    await kaydet(kimlikler, parcalar.length);
    return { durum: "cevaplandi", cevap: parcalar.join("\n\n"), parcalar };
  } catch (err) {
    const not = err instanceof Error ? err.message.slice(0, 300) : "Bilinmeyen hata";
    console.error("DM işlenemedi:", err);
    await mesajEkle(
      olay.kisi_id,
      { yon: "ai_giden", mesaj: "", tur: "dm", durum: "hata", not },
      { insan_bekliyor: true }
    ).catch(() => {});
    return { durum: "hata", not };
  }
}

/* ------------------------------------------------------------------ */
/* Yönetici echo'su (telefondan elle yazılan mesaj)                    */
/* ------------------------------------------------------------------ */

/**
 * Yönetici Instagram'dan bizzat mesaj yazdıysa: mesaj kaydedilir, bu kişi
 * için bot otomatik durdurulur ve cevap öğrenen hafızaya eklenir.
 * Botun kendi gönderdiği mesajların echo'su (mid / metin eşleşmesi) yok sayılır.
 */
export async function adminEchoIsle(kisiId: string, metin: string, mid?: string) {
  const temiz = metin.trim();
  if (!temiz) return;
  // Botun / kampanyanın gönderimi kaydedilmeden echo gelebilir; iki kez beklenip bakılır.
  let mesajlar: DmMesaj[] = [];
  let simdi = Date.now();
  for (const sure of [6000, 12000]) {
    await bekle(sure);
    mesajlar = await mesajlariOku(kisiId);
    simdi = Date.now();
    const bizimki = mesajlar.some(
      (m) =>
        (mid && m.mid === mid) ||
        (m.yon !== "gelen" && metinIcerir(m.mesaj, temiz) && simdi - Date.parse(m.tarih) < 10 * 60 * 1000)
    );
    if (bizimki) return;
  }

  await mesajEkle(
    kisiId,
    { yon: "admin_giden", mesaj: temiz, tur: "dm", mid, durum: "gonderildi", not: "Instagram'dan elle yazıldı" },
    { bot_durduruldu: true, insan_bekliyor: false }
  );

  await yoneticiCevabiniOgren(mesajlar, temiz, "instagram_admin", 48);
}

/**
 * Yöneticinin cevabını, kişinin son sorusuyla birlikte öğrenen hafızaya yazar.
 * Son sorudan sonra yönetici art arda birkaç mesaj yazdıysa tek cevap olarak
 * birleştirilir. `mesajlar`: yeni cevap EKLENMEDEN önceki konuşma.
 */
export async function yoneticiCevabiniOgren(
  mesajlar: DmMesaj[],
  cevap: string,
  kaynak: HafizaKaynak,
  enFazlaSaat: number
): Promise<boolean> {
  const sonGelenIdx = mesajlar.findLastIndex((m) => m.yon === "gelen" && m.tur !== "tepki" && m.tur !== "ek");
  if (sonGelenIdx === -1) return false;
  const soru = mesajlar[sonGelenIdx];
  // Yalnızca kalp/işaretten oluşan mesajlar "soru" olarak öğrenilmez.
  if (!soru.mesaj || isaretMi(soru.mesaj)) return false;
  if (Date.now() - Date.parse(soru.tarih) > enFazlaSaat * 60 * 60 * 1000) return false;
  const oncekiCevaplar = mesajlar
    .slice(sonGelenIdx + 1)
    .filter((m) => m.yon === "admin_giden" && m.tur === "dm" && m.mesaj)
    .map((m) => m.mesaj);
  try {
    await hafizayaEkle(soru.mesaj, [...oncekiCevaplar, cevap].join("\n"), kaynak);
    return true;
  } catch (err) {
    console.error("Yönetici cevabı hafızaya kaydedilemedi:", err);
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Kampanya teşekkürü                                                  */
/* ------------------------------------------------------------------ */

/** Bağışçıya, geçmiş konuşmasına özel kişiselleştirilmiş teşekkür mesajı üretir. */
export async function tesekkurMesajiUret(
  ayar: DmAyarlar,
  kisi: DmKisi | null,
  kampanya: DmKampanya,
  mesajlar: DmMesaj[]
): Promise<string> {
  const sablon =
    kampanya.tesekkur_mesaji_sablonu ||
    `Allah razı olsun güzel kalbinizden 🤍 Desteğinizle "${kampanya.baslik}" için yardımımız ulaştı 🌸`;
  const sistem = [
    "Sen 'Çocuklar Üşümesin Yardımlaşma ve Dayanışma Derneği' Instagram hesabının yöneticisisin. Asla yapay zeka olduğunu söyleme; samimi, sıcak, doğal Türkçe yaz. Her zaman saygılı 'siz' dili kullan; 'canım, kardeşim, ablacım' gibi laubali hitaplar KULLANMA.",
    `GÖREV: "${kampanya.baslik}" kampanyamız tamamlandı. Çocuk bilgisi: ${kampanya.cocuk_bilgisi}`,
    "Bu kişi bu çocuğa destek oldu. Ona kişisel, içten bir teşekkür mesajı yaz (2-3 cümle). Teslimat fotoğrafları bu mesajla birlikte ayrıca gönderiliyor, buna kısaca değin.",
    `Şu şablonu temel al ama kişiye özel hale getir: ${sablon}`,
    kisi?.ad_soyad ? `Kişinin adı: ${kisi.ad_soyad}` : "",
    kisi?.ozet_hafiza ? `Kişi hakkındaki notlarımız: ${kisi.ozet_hafiza}` : "",
    "Yalnızca kişiye gidecek mesajı yaz; etiket, tırnak veya açıklama ekleme. IBAN veya bağış linki ekleme.",
  ]
    .filter(Boolean)
    .join("\n\n");
  const sohbet = gecmistenSohbet(mesajlar.slice(-10));
  sohbet.push({ role: "user", content: "[Teşekkür mesajını şimdi yaz]" });
  try {
    const ham = await openrouterCagir(ayar, sistem, sohbetDuzenle(sohbet), 500);
    const temiz = ham.replace(/\[\[[\s\S]*$/, "").replace(/^["']|["']$/g, "").trim();
    return temiz && !temiz.includes(INSANA_DEVRET) ? temiz : sablon;
  } catch (err) {
    console.error("Kişisel teşekkür üretilemedi, şablon kullanılıyor:", err);
    return sablon;
  }
}
