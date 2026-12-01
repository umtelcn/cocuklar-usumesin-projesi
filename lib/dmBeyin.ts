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
  mesajlariOku,
  PROMPTA_GIDEN_HAFIZA,
  VARSAYILAN_MODEL,
  type DmAyarlar,
  type DmKampanya,
  type DmKanal,
  type DmKisi,
  type DmMesaj,
  type KisiKategori,
  type MesajTur,
} from "@/lib/dmStorage";
import { metinGonder, yorumaCevapVer } from "@/lib/dmGonderim";
import { paylasilanAileler, yardimBaglamiHazirla, type YardimBaglami } from "@/lib/dmYardimEslestirme";

/**
 * DM & Yorum Asistanının merkezi beyni: Meta Webhook, ManyChat ve panel
 * test sohbeti aynı karar mantığını kullanır.
 */

export type SohbetMesaji = { role: "user" | "assistant"; content: string };

/** AI'ya bağlam olarak verilen son mesaj sayısı. */
const BAGLAM_MESAJ_SAYISI = 15;

const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms));
const metinEsit = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();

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

const ETIKET_DESENI = /\[\[\s*(KATEGORI|KAMPANYA|HAFIZA)\s*:\s*([\s\S]*?)\]\]/gi;

type Baglam = {
  kisi: DmKisi | null;
  tur: MesajTur;
  isaret: boolean;
  kampanyalar: DmKampanya[];
  /** Şehir bazlı yardım başvurusu bağlamı (yorumlarda asla verilmez). */
  yardimBaglami?: string;
};

function tlBicim(sayi: number) {
  return `${sayi.toLocaleString("tr-TR")} TL`;
}

async function sistemPromptu(ayar: DmAyarlar, b: Baglam): Promise<string> {
  const [site, hafiza] = await Promise.all([canliSiteVerisi(), hafizaOku()]);
  const parcalar: string[] = [ayar.sistem_talimati];

  if (ayar.aktif_hikaye_konusu.trim()) {
    parcalar.push(
      `ŞU AN YAYINDA OLAN HİKAYE / GÖNDERİ: ${ayar.aktif_hikaye_konusu.trim()}\n` +
        "Biri 'ne yapıyorsunuz', 'hikayedeki çocuk', 'bugün ne var' derse bunu doğal şekilde anlat. Hikayeye gelen yanıtlar bu içerikle ilgilidir."
    );
  }

  if (ayar.hikaye_isaret_modu) {
    parcalar.push(
      "HİKAYE İŞARET MODU (AÇIK): Takipçi hikayeye veya DM'e yalnızca kalp (❤️ 🤍 🌸 🙌), emoji ya da 'ben', 'destek', '+' gibi bir işaret bırakırsa, bu 'Hikayedeki çocuğumuz için bağış/destek yapmak istiyorum' demektir. " +
        `Bu durumda soru sorma, insana devretme; içten ve kısa bir teşekkür et, bağış linkimizi (${BAGIS_LINKI}) ve banka bilgimizi paylaş:\nAlıcı: ${IBAN_ALICI}\nZiraat Bankası TL IBAN: ${IBAN}`
    );
  }

  const acik = b.kampanyalar.filter((k) => k.durum === "hazirlik");
  if (acik.length) {
    parcalar.push(
      "DEVAM EDEN ÇOCUK / YARDIM KAMPANYALARIMIZ:\n" +
        acik.map((k) => `- (${k.id}) ${k.baslik}: ${k.cocuk_bilgisi}`).join("\n")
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

  const ornekler = hafiza.slice(0, PROMPTA_GIDEN_HAFIZA);
  if (ornekler.length) {
    parcalar.push(
      "DAHA ÖNCE BİZİM VERDİĞİMİZ GERÇEK CEVAPLAR (Benzer sorularda bu bilgi ve üslubu birebir örnek al):\n" +
        ornekler.map((h) => `Soru: ${h.soru}\nCevabımız: ${h.dogru_cevap}`).join("\n---\n")
    );
  }

  if (b.tur === "yorum") {
    parcalar.push(
      "BU MESAJ HERKESE AÇIK BİR GÖNDERİ YORUMU: Tek kısa, sıcak cümle ve 1-2 emoji ile cevap ver. Yorumda IBAN veya kişisel bilgi yazma; detay için DM'den yazmasını veya profildeki linki (cocuklarusumesindestek.com) söyle. Olumsuz, şikayetçi veya tartışmalı yorumlarda yalnızca [INSANA_DEVRET] yaz."
    );
  }

  parcalar.push(
    "ÇIKTI BİÇİMİ: Önce kişiye gidecek cevabı yaz. Ardından, kişinin GÖRMEYECEĞİ şu üç etiketi ayrı satırlarda ekle:\n" +
      "[[KATEGORI: bagisci | yardim_isteyen | genel]]  (bağış/destek niyeti → bagisci; yardım/eşya/erzak isteyen → yardim_isteyen)\n" +
      "[[KAMPANYA: <ilgili kampanya kimliği veya yok>]]\n" +
      "[[HAFIZA: kişi hakkında güncellenmiş 1-3 cümlelik özet — adı, ihtiyacı, destek durumu, ona söz verdiklerimiz]]\n" +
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
        : m.tur === "ek" ? "[Görsel / ek gönderdi] "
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

export async function openrouterCagir(
  ayar: DmAyarlar,
  sistem: string,
  mesajlar: SohbetMesaji[],
  // Düşük OpenRouter bakiyesinde 402 almamak için; 1-3 cümle + gizli etiketlere yeter.
  maxTokens = 500
): Promise<string> {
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
    choices?: { message?: { content?: string } }[];
    error?: { message?: string };
  } | null;
  if (!yanit.ok) {
    throw new Error(`OpenRouter hatası (${yanit.status}): ${veri?.error?.message ?? "bilinmiyor"}`);
  }
  const metin = veri?.choices?.[0]?.message?.content?.trim();
  if (!metin) throw new Error("OpenRouter boş cevap döndürdü.");
  return metin;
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
    const etiket = ad.toUpperCase();
    if (etiket === "KATEGORI") {
      const k = deger.toLocaleLowerCase("tr").replace(/[^a-z_]/g, "");
      if (k === "bagisci" || k === "yardim_isteyen" || k === "genel") kategori = k;
    } else if (etiket === "KAMPANYA") {
      const id = deger.replace(/[()\s]/g, "");
      if (kampanyalar.some((x) => x.id === id)) kampanya_id = id;
    } else if (etiket === "HAFIZA" && deger && !/^yok$/i.test(deger)) {
      ozet = deger.slice(0, 1500);
    }
  }
  const cevap = ham
    .replace(ETIKET_DESENI, "")
    .replace(/\[\[[^\]]*\]\]/g, "")
    .trim();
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
  const sistem = await sistemPromptu(ayar, { ...baglam, kampanyalar });
  const mesajlar = sohbetDuzenle([...sohbet]);
  if (baglam.isaret && mesajlar.length) {
    const son = mesajlar[mesajlar.length - 1];
    if (son.role === "user") {
      son.content +=
        "\n\n(Sistem notu: Bu bir hikaye/destek işareti — hikayedeki çocuğumuz için bağış/destek isteği olarak algıla; teşekkür et, link ve IBAN paylaş.)";
    }
  }
  const karar = ciktiyiAyristir(await openrouterCagir(ayar, sistem, mesajlar), kampanyalar);
  if (!karar.devret && !karar.cevap) throw new Error("Model boş cevap döndürdü.");
  if (baglam.isaret) karar.kategori = "bagisci";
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
  | { durum: "cevaplandi"; cevap: string }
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
  const [gelen] = await mesajEkle(
    olay.kisi_id,
    {
      yon: "gelen",
      mesaj: olay.metin,
      tur: olay.tur,
      mid: olay.mid,
      yorum_id: olay.yorum_id,
      gorsel_url: olay.gorsel_url ?? null,
    },
    (k) => ({
      ...(olay.username ? { username: olay.username } : {}),
      ...(olay.ad_soyad && !k.ad_soyad ? { ad_soyad: olay.ad_soyad } : {}),
      ...(ek ? { insan_bekliyor: true } : {}),
    }),
    { kanal: olay.kanal, username: olay.username, ad_soyad: olay.ad_soyad }
  );

  if (ek) return { durum: "insana_devredildi", not: "Görsel / ek içeriyor" };
  if (olay.tur === "tepki") return { durum: "atlandi", not: "Mesaja tepki" };
  if (!(yorum ? ayar.yorum_cevapla_aktif : ayar.aktif)) return { durum: "kapali" };

  let kisi = await kisiGetir(olay.kisi_id);
  if (kisi?.bot_durduruldu) return { durum: "durduruldu" };

  if (gonder && ayar.gecikme_saniye > 0) {
    await bekle(ayar.gecikme_saniye * 1000);
    // Bu arada kişi yeni mesaj attıysa, en son mesajın işleyicisi hepsini birlikte cevaplar.
    const guncel = await mesajlariOku(olay.kisi_id);
    const sonGelen = [...guncel].reverse().find((m) => m.yon === "gelen" && m.tur !== "tepki");
    if (!yorum && sonGelen && sonGelen.id !== gelen.id) return { durum: "atlandi", not: "Yeni mesaj geldi" };
    // Yönetici araya girdiyse veya sistem durdurulduysa cevap verilmez.
    kisi = await kisiGetir(olay.kisi_id);
    if (kisi?.bot_durduruldu) return { durum: "durduruldu" };
    if (guncel.some((m) => m.yon === "admin_giden" && m.tarih > gelen.tarih)) return { durum: "durduruldu" };
    const tazeAyar = await ayarlariOku();
    if (!(yorum ? tazeAyar.yorum_cevapla_aktif : tazeAyar.aktif)) return { durum: "kapali" };
  }

  const isaret =
    ayar.hikaye_isaret_modu &&
    (olay.tur === "hikaye_paylasimi" || isaretMi(olay.metin));

  try {
    const mesajlar = await mesajlariOku(olay.kisi_id);
    // Yorumlar herkese açık tek cevaplık; DM geçmişiyle karıştırılmaz.
    const sohbet = yorum
      ? [{ role: "user" as const, content: `[Gönderiye yorum] ${olay.metin}` }]
      : gecmistenSohbet(mesajlar);
    const kampanyalar = await kampanyalariOku();
    const yardim: YardimBaglami =
      ayar.yardim_eslestirme_aktif && !yorum
        ? await yardimBaglamiHazirla(
            mesajlar.filter((m) => m.yon === "gelen" && m.mesaj).slice(-BAGLAM_MESAJ_SAYISI).map((m) => m.mesaj),
            kisi?.paylasilan_talepler ?? []
          ).catch((err) => {
            console.error("Yardım başvurusu bağlamı hazırlanamadı:", err);
            return { metin: "", aileler: [] };
          })
        : { metin: "", aileler: [] };
    const karar = await cevapUret(ayar, sohbet, { kisi, tur: olay.tur, isaret, kampanyalar, yardimBaglami: yardim.metin });
    const yeniPaylasilan = karar.devret ? [] : paylasilanAileler(karar.cevap, yardim.aileler);

    const kampanyaId =
      karar.kategori === "bagisci"
        ? (karar.kampanya_id ??
          (kampanyalar.some((k) => k.id === ayar.aktif_kampanya_id && k.durum === "hazirlik")
            ? ayar.aktif_kampanya_id
            : null))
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
      await kisiGuncelle(olay.kisi_id, kisiYamasi);
      return { durum: "insana_devredildi" };
    }

    let mid: string | undefined;
    if (gonder) {
      mid = yorum && olay.yorum_id
        ? await yorumaCevapVer(ayar, olay.yorum_id, karar.cevap)
        : await metinGonder(ayar, olay.kanal, olay.kisi_id, karar.cevap);
    }
    await mesajEkle(
      olay.kisi_id,
      {
        yon: "ai_giden",
        mesaj: karar.cevap,
        tur: yorum ? "yorum" : "dm",
        mid,
        durum: "gonderildi",
        kampanya_id: kampanyaId,
        not: `Model: ${ayar.model}${isaret ? " · İşaret algılandı" : ""}`,
      },
      kisiYamasi
    );
    return { durum: "cevaplandi", cevap: karar.cevap };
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
        (m.yon !== "gelen" && metinEsit(m.mesaj, temiz) && simdi - Date.parse(m.tarih) < 10 * 60 * 1000)
    );
    if (bizimki) return;
  }

  await mesajEkle(
    kisiId,
    { yon: "admin_giden", mesaj: temiz, tur: "dm", mid, durum: "gonderildi", not: "Instagram'dan elle yazıldı" },
    { bot_durduruldu: true, insan_bekliyor: false }
  );

  // Öğrenme: son gelen sorudan sonra yöneticinin yazdığı tüm mesajlar tek cevap olarak.
  const sonGelenIdx = mesajlar.findLastIndex((m) => m.yon === "gelen" && m.tur !== "tepki" && m.tur !== "ek");
  if (sonGelenIdx === -1) return;
  const soru = mesajlar[sonGelenIdx];
  if (!soru.mesaj || simdi - Date.parse(soru.tarih) > 48 * 60 * 60 * 1000) return;
  const oncekiCevaplar = mesajlar
    .slice(sonGelenIdx + 1)
    .filter((m) => m.yon === "admin_giden")
    .map((m) => m.mesaj);
  try {
    await hafizayaEkle(soru.mesaj, [...oncekiCevaplar, temiz].join("\n"), "instagram_admin");
  } catch (err) {
    console.error("Yönetici cevabı hafızaya kaydedilemedi:", err);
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
    const temiz = ham.replace(/\[\[[^\]]*\]\]/g, "").replace(/^["']|["']$/g, "").trim();
    return temiz && !temiz.includes(INSANA_DEVRET) ? temiz : sablon;
  } catch (err) {
    console.error("Kişisel teşekkür üretilemedi, şablon kullanılıyor:", err);
    return sablon;
  }
}
