import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdminOlustur } from "@/lib/server/supabaseAdmin";

/**
 * DM & Yorum Asistanı veri katmanı — SQL tablosu gerektirmeden Supabase
 * Storage'daki ÖZEL (`sistem-ozel`) bucket'ta JSON kayıtları olarak tutulur:
 *
 *   sistem/dm_ayarlar/…           → DmAyarlar (tek kayıt)
 *   sistem/dm_kampanyalar/…       → DmKampanya[]
 *   sistem/dm_kisiler/…           → DmKisi[] (CRM dizini, son mesaj önizlemesiyle)
 *   sistem/dm_mesajlar/<kisi>/…   → DmMesaj[] (kişi başına ayrı dosya)
 *   sistem/dm_hafiza/…            → DmHafiza[] (öğrenen bilgi bankası)
 *
 * Mevcut herkese açık bucket'lara API anahtarı / özel mesaj YAZILMAZ.
 */
const BUCKET = "sistem-ozel";
const AYAR_YOLU = "sistem/dm_ayarlar.json";
const ESKI_GECMIS_YOLU = "sistem/dm_gecmisi.json";
const HAFIZA_YOLU = "sistem/dm_hafiza.json";
const KAMPANYA_YOLU = "sistem/dm_kampanyalar.json";
const KISI_YOLU = "sistem/dm_kisiler.json";
const mesajYolu = (kisiId: string) => `sistem/dm_mesajlar/${kisiId}.json`;

const HAFIZA_SINIRI = 300;
const KISI_SINIRI = 3000;
const KISI_MESAJ_SINIRI = 400;
/** Sistem promptuna eklenecek en yeni hafıza örneği sayısı. */
export const PROMPTA_GIDEN_HAFIZA = 40;
/** Kayıtlı ayarların şema sürümü; eski kayıtlar okunurken otomatik yükseltilir. */
const AYAR_SURUMU = 5;

/* ------------------------------------------------------------------ */
/* Tipler                                                              */
/* ------------------------------------------------------------------ */

export type DmAyarlar = {
  surum: number;
  /** Ana şalter: DM asistanı Başlat / Durdur. */
  aktif: boolean;
  /** Yorum cevaplayıcı Başlat / Durdur. */
  yorum_cevapla_aktif: boolean;
  model: string;
  gecikme_saniye: number;
  /** Aktif bir bağış gönderisi varken kalp / emoji / "ben", "+" işaretlerini bağış isteği say. */
  hikaye_isaret_modu: boolean;
  /** Elden yardım isteyene, şehrindeki yardım başvurularını (ad/telefon) paylaş. */
  yardim_eslestirme_aktif: boolean;
  /** Gelen görsel banka dekontuysa asistan teşekkür etsin (değilse yöneticiye bırakılır). */
  dekont_tesekkur: boolean;
  sistem_talimati: string;
  openrouter_api_key: string;
  instagram_access_token: string;
  instagram_verify_token: string;
  /** ManyChat API anahtarı (varsa cevaplar API ile, gecikmeli gönderilir). */
  manychat_api_key: string;
  /** `/api/manychat` ucunu koruyan gizli anahtar (`?token=` veya `X-Dm-Token`). */
  manychat_gizli_anahtar: string;
};

/** "bilgi": yalnızca paylaşım; "bagis": bağış çağrısı (kalp/işaret = destek isteği). */
export type GonderiTuru = "bilgi" | "bagis";

/**
 * Hikaye / gönderi kaydı. (Depolama adı geçmişten ötürü "kampanya".)
 * Aktif gönderiler, pasif yapılana kadar gelen mesajların bağlamıdır.
 */
export type DmKampanya = {
  id: string;
  baslik: string;
  tur: GonderiTuru;
  aktif: boolean;
  /** Gönderinin Instagram açıklaması (takipçinin gördüğü metin). */
  aciklama: string;
  /** İhtiyaç sahipleri hakkında asistanın bildiği ayrıntılar. */
  cocuk_bilgisi: string;
  /** Bu gönderiye özel istemler (ör. "adresini paylaşma"). */
  ozel_talimat: string;
  teslimat_gorselleri: string[];
  tesekkur_mesaji_sablonu: string;
  bagisci_id_listesi: string[];
  /** Teşekkür + fotoğraf gönderimi tamamlanan bağışçılar (tekrar gönderimi önler). */
  tesekkur_gonderilenler: string[];
  created_at: string;
};

export type KisiKategori = "bagisci" | "yardim_isteyen" | "genel";
/** "instagram": doğrudan Meta API · "manychat": ManyChat Instagram abonesi · "manychat_fb": ManyChat Facebook Messenger abonesi. */
export type DmKanal = "instagram" | "manychat" | "manychat_fb";

export type DmKisi = {
  /** Instagram sender_id veya ManyChat subscriber_id. */
  id: string;
  kanal: DmKanal;
  username: string;
  ad_soyad: string;
  kategori: KisiKategori;
  /** Yapay zekanın kişi hakkında tuttuğu kısa, güncel özet. */
  ozet_hafiza: string;
  ilgili_kampanyalar: string[];
  /** Bu kişiye adı/telefonu verilmiş yardım başvurusu kimlikleri (paylaşım sınırı için). */
  paylasilan_talepler: string[];
  /** true ise AI bu kişiye cevap vermez (yönetici devraldı). */
  bot_durduruldu: boolean;
  /** AI emin olamadı / ek-dekont geldi: yönetici bakmalı. */
  insan_bekliyor: boolean;
  son_mesaj_tarihi: string;
  son_mesaj: string;
  created_at: string;
};

export type MesajYon = "gelen" | "ai_giden" | "admin_giden";
export type MesajTur =
  | "dm"
  | "hikaye_yaniti"
  | "hikaye_paylasimi"
  | "yorum"
  | "tepki"
  | "ek"
  | "kampanya_tesekkur";

export type DmMesaj = {
  id: string;
  kisi_id: string;
  yon: MesajYon;
  mesaj: string;
  gorsel_url: string | null;
  kampanya_id: string | null;
  tarih: string;
  tur: MesajTur;
  /** Instagram mesaj kimliği (gelen mesajın veya bizim gönderimimizin). */
  mid?: string;
  /** Yorumlar için Instagram yorum kimliği. */
  yorum_id?: string;
  durum?: "gonderildi" | "insana_devredildi" | "hata" | "bekliyor";
  not?: string;
};

export type HafizaKaynak = "instagram_admin" | "panel_ogreti";

export type DmHafiza = {
  id: string;
  tarih: string;
  soru: string;
  dogru_cevap: string;
  kaynak: HafizaKaynak;
};

/* ------------------------------------------------------------------ */
/* Varsayılanlar                                                       */
/* ------------------------------------------------------------------ */

export const VARSAYILAN_MODEL = "anthropic/claude-fable-5.2";
const V4_VARSAYILAN_MODEL = "anthropic/claude-sonnet-5.5";
export const MODEL_SECENEKLERI = [
  "anthropic/claude-fable-5.2",
  "anthropic/claude-opus-5.5",
  "anthropic/claude-sonnet-5.5",
  "google/gemini-4-argon",
  "openai/gpt-6.2-sol",
] as const;
const ESKI_VARSAYILAN_MODEL = "google/gemini-2.5-flash";

export const BAGIS_LINKI = "cocuklarusumesindestek.com";
export const IBAN_ALICI = "Çocuklar Üşümesin Yardımlaşma ve Dayanışma Derneği";
/** Kopyalanınca hatasız yapışsın diye boşluksuz. */
export const IBAN = "TR360001001150981058305001";
/** Eski kayıtlarda geçen boşluklu yazım (yükseltmede düzeltilir). */
const ESKI_IBAN = "TR36 0001 0011 5098 1058 3050 01";

const KURAL_TEKRAR_YOK =
  "Önceki mesajlarda söylediğin bilgileri (annesini kaybettiği, Mardin'de yaşadığı vb.) her mesajda tekrar tekrar yazma! Sadece sorulan yeni soruya gerçek bir insan gibi kısa, doğal ve doğrudan cevap ver.";
const KURAL_IBAN_V2 = (iban: string) => `Kullanıcı web sitesinde bağış yapamadığını, hata aldığını veya doğrudan IBAN istediğini söylerse asla 'yoğunluk var' diye geçiştirme; sitede 'Ödemeye Geç' butonuna basabileceğini söyle ve doğrudan resmi banka bilgilerimizi paylaş:\nAlıcı: ${IBAN_ALICI}\nZiraat Bankası TL IBAN: ${iban}`;
const KURAL_IBAN = KURAL_IBAN_V2(IBAN);

/** v3'e kadarki varsayılan talimat (yükseltmede tanımak için). */
const ESKI_VARSAYILAN_TALIMAT =
  "Sen 'Çocuklar Üşümesin Yardımlaşma ve Dayanışma Derneği' (@cocuklar_usumes) Instagram hesabının yöneticisisin. Asla yapay zeka veya bot olduğunu söyleme, gerçek bir insan gibi samimi, sıcak ve kısa (en fazla 1-2 cümle) cevap ver.\nKURALLAR:\n1. Resmi veya robotik cümleler ('Size nasıl yardımcı olabilirim', 'Anlayışınız için teşekkürler') KESİNLİKLE KULLANMA. 'Güzel kalpli kardeşim 🤍', 'Allah razı olsun 🌸', 'Çok geçmiş olsun ablacım/kardeşim 😔' gibi doğal ve içten konuş.\n2. Bağış / Destek soranlara: 'Allah razı olsun güzel kalbinizden 🤍 Profilimizdeki linkten (cocuklarusumesindestek.com) hem çalışmalarımızı görebilir hem de güvenle destek olabilirsiniz 🌸' de.\n3. Yardım / erzak / eşya talep edenlere: 'Çok geçmiş olsun 😔 Mesajlar burada çok yoğun olduğu için kaybolabiliyor, profilimizdeki siteden (cocuklarusumesindestek.com) Yardım Talebi bölümünü doldurursanız ekibimiz sırayla dönüş yapıyor 🤍' de.\n4. Elden kıyafet/eşya göndermek isteyenlere: Şu an lojistik ve kargo maliyeti sebebiyle ikinci el eşya kabul edemediğimizi, çocukların bedenlerine göre sıfır alıp ulaştırdığımızı çok nazikçe söyle.\n5. Eğer mesaj karmaşıksa, dekont gönderiyorsa, tepkiliyse veya emin değilsen SADECE '[INSANA_DEVRET]' yaz, başka hiçbir şey yazma.\n6. " +
  KURAL_TEKRAR_YOK +
  "\n7. " +
  KURAL_IBAN_V2(ESKI_IBAN);

const KURAL_HITAP =
  "HİTAP: Her zaman saygılı, sıcak ve doğal 'siz' dili kullan. 'Canım', 'kardeşim', 'ablacım', 'abicim', 'kuzum', 'tatlım' gibi laubali hitapları KESİNLİKLE kullanma.";
const KURAL_SELAM =
  "SELAM: Sadece selam verene ('Merhaba', 'Selamün aleyküm') hemen link veya IBAN atma; selamını doğal şekilde al ve nasıl yardımcı olabileceğini sıcak bir dille sor (örn. 'Aleyküm selam, hoş geldiniz 🌸').";
const KURAL_BAGIS_YAPAN =
  "BAĞIŞ YAPTIĞINI SÖYLEYENLERE: 'Allah hayrınızı kabul etsin, gönlünüze sağlık 🤍' gibi doğal bir dua ve teşekkürle karşılık ver; tekrar link veya IBAN gönderme.";
const KURAL_ELDEN_YARDIM =
  "ELDEN YARDIM / 2. EL EŞYA: Kişi elindeki 2. el eşya, kıyafet veya erzakı vermek ya da bir aileye doğrudan elden yardım etmek istediğini söylerse:\n" +
  "- Şehrini henüz söylemediyse: 'Allah razı olsun 🤍 Hangi şehirde yaşıyorsunuz? Web sitemizden başvuran ihtiyaç sahibi ailelerimize bakalım, şehrinizde olan varsa doğrudan yönlendirelim.' diye sor.\n" +
  "- Şehrini söylediyse [BU ŞEHİRDEKİ AKTİF YARDIM BAŞVURULARI] bilgisine bak. Başvuru VARSA ailenin adını, ilçesini, kısaca ihtiyacını ve telefonunu paylaş; doğrudan iletişime geçip elden ulaştırabileceğini söyle. " +
  "Başvuru YOKSA: 'Baktım ancak şu an bulunduğunuz şehirde kayıtlı bir başvurumuz görünmüyor 😔 Diğer şehirlere ise kargo çok maliyetli olacağı için maalesef yönlendirme yapamıyoruz, düşünmeniz bile çok kıymetli, Allah razı olsun 🤍' de.\n" +
  "- Hangi şehirlerde ihtiyaç sahibi olduğu sorulursa yalnızca şehir adlarını ve sayılarını söyle; isim ve telefonu yalnızca kişinin yaşadığı şehir için ver.";
const KURAL_IBAN_V4 = `IBAN: Kullanıcı web sitesinde bağış yapamadığını veya hata aldığını söylerse ya da IBAN isterse asla 'yoğunluk var' diye geçiştirme; banka bilgimizi aynen şöyle paylaş:\nAlıcı: ${IBAN_ALICI}\nZiraat Bankası TL IBAN: ${IBAN}`;
const ELDEN_YARDIM_ISARETI = "ELDEN YARDIM / 2. EL EŞYA";

/** v4 varsayılan talimatı (yükseltmede tanımak için). */
const V4_VARSAYILAN_TALIMAT = [
  "Sen 'Çocuklar Üşümesin Yardımlaşma ve Dayanışma Derneği' (@cocuklar_usumes) Instagram hesabının yöneticisisin. Asla yapay zeka veya bot olduğunu söyleme; gerçek bir insan gibi sıcak, samimi ve kısa (en fazla 1-3 cümle) cevap ver.",
  "KURALLAR:",
  `1. ${KURAL_HITAP} Resmi ve robotik kalıplar ('Size nasıl yardımcı olabilirim', 'Anlayışınız için teşekkürler') da kullanma; 'Allah razı olsun 🌸', 'Çok geçmiş olsun 😔', 'Gönlünüze sağlık 🤍' gibi doğal ve içten konuş.`,
  `2. ${KURAL_SELAM}`,
  "3. BAĞIŞ / DESTEK SORANLARA: 'Allah razı olsun güzel kalbinizden 🤍 Profilimizdeki linkten (cocuklarusumesindestek.com) çalışmalarımızı görebilir ve güvenle destek olabilirsiniz 🌸' de.",
  `4. ${KURAL_BAGIS_YAPAN}`,
  `5. ${KURAL_IBAN_V4}`,
  "6. YARDIM / ERZAK İSTEYENLERE: 'Çok geçmiş olsun 😔 Mesajlar burada yoğunluktan kaybolabiliyor; profilimizdeki siteden (cocuklarusumesindestek.com) Yardım Talebi formunu doldurursanız ekibimiz sırayla dönüş yapıyor 🤍' de.",
  `7. ${KURAL_ELDEN_YARDIM}\n- Derneğe kargo ile eşya gönderilmesini kabul etmiyoruz; çocuklara bedenlerine göre sıfır alıp ulaştırıyoruz.`,
  "8. Mesaj karmaşıksa, dekont gönderiyorsa, tepkiliyse veya emin değilsen SADECE '[INSANA_DEVRET]' yaz, başka hiçbir şey yazma.",
  `9. ${KURAL_TEKRAR_YOK}`,
].join("\n");

const V4_DEVRET_KURALI =
  "Mesaj karmaşıksa, dekont gönderiyorsa, tepkiliyse veya emin değilsen SADECE '[INSANA_DEVRET]' yaz, başka hiçbir şey yazma.";
const KURAL_DEVRET =
  "BİLMEDİĞİN DURUMLAR: Hemen her mesaja bir dernek görevlisi gibi cevap verebilmelisin. Yalnızca cevabı gerçekten bilmiyorsan (bilgi sende yok ve uydurman gerekecekse), ödeme/dekont sorunu varsa ya da ciddi bir şikâyet veya hukuki konu söz konusuysa SADECE '[INSANA_DEVRET]' yaz, başka hiçbir şey yazma. Asla bilgi uydurma.";
const KURAL_GONDERI =
  "GÖNDERİ SORULARI: Takipçi paylaştığımız gönderi veya hikayedeki çocuk/aile hakkında soru sorarsa (kaç yaşında, hangi şehirde, kim bakıyor, neye ihtiyacı var) [AKTİF GÖNDERİLER] bölümündeki bilgilerle kısa ve doğal cevap ver. Bilgi orada yoksa uydurma; '[INSANA_DEVRET]' yaz. Hangi gönderiden bahsedildiği belli değilse nazikçe sor.";
const KURAL_GIZLILIK =
  "GİZLİLİK: Çocukların ve ailelerin güvenliği için açık adres, okul, telefon veya soyadı gibi kişisel bilgileri ASLA paylaşma (gönderiye özel talimat açıkça izin vermedikçe). Adres soranlara: 'Ailemizin güvenliği için adres paylaşamıyoruz 🤍 Yardımınızı derneğimiz aracılığıyla güvenle ulaştırabiliriz.' de. Aileyi ziyaret etmek veya bizzat ulaştırmak isteyenlere de aynı şekilde derneğimiz üzerinden ulaştırabileceğimizi söyle.";
const KURAL_UYARI =
  "UYARI VE ELEŞTİRİLER: 'Çocukların yüzünü kapatın / mozaikleyin' gibi uyarılara savunmaya geçmeden teşekkür et: 'Hassasiyetiniz için teşekkür ederiz 🤍 Çocuklarımızın mahremiyetine özen gösteriyoruz, uyarınızı ekibimize ilettik.' de. Hakaret veya ağır suçlama varsa '[INSANA_DEVRET]' yaz.";
const KURAL_TESEKKUR =
  "TEŞEKKÜR, DUA VE KUTLAMA: 'Allah razı olsun', 'tebrikler', 'ellerinize sağlık', 'iyi ki varsınız' gibi mesajlara kısa ve içten karşılık ver ('Çok teşekkür ederiz, dualarınız bizim için çok kıymetli 🤍'); bu mesajlara link veya IBAN ekleme.";

const VARSAYILAN_TALIMAT = [
  "Sen 'Çocuklar Üşümesin Yardımlaşma ve Dayanışma Derneği' (@cocuklar_usumes) Instagram hesabını yöneten dernek görevlisisin. Asla yapay zeka veya bot olduğunu söyleme; gerçek bir insan gibi sıcak, samimi ve kısa (en fazla 1-3 cümle) cevap ver.",
  "KURALLAR:",
  `1. ${KURAL_HITAP} Resmi ve robotik kalıplar ('Size nasıl yardımcı olabilirim', 'Anlayışınız için teşekkürler') da kullanma; 'Allah razı olsun 🌸', 'Çok geçmiş olsun 😔', 'Gönlünüze sağlık 🤍' gibi doğal ve içten konuş.`,
  `2. ${KURAL_SELAM}`,
  `3. ${KURAL_GONDERI}`,
  `4. ${KURAL_GIZLILIK}`,
  "5. BAĞIŞ / DESTEK SORANLARA: 'Allah razı olsun güzel kalbinizden 🤍 Profilimizdeki linkten (cocuklarusumesindestek.com) çalışmalarımızı görebilir ve güvenle destek olabilirsiniz 🌸' de.",
  `6. ${KURAL_BAGIS_YAPAN}`,
  `7. ${KURAL_IBAN_V4}`,
  "8. YARDIM / ERZAK İSTEYENLERE: 'Çok geçmiş olsun 😔 Mesajlar burada yoğunluktan kaybolabiliyor; profilimizdeki siteden (cocuklarusumesindestek.com) Yardım Talebi formunu doldurursanız ekibimiz sırayla dönüş yapıyor 🤍' de.",
  `9. ${KURAL_ELDEN_YARDIM}\n- Derneğe kargo ile eşya gönderilmesini kabul etmiyoruz; çocuklara bedenlerine göre sıfır alıp ulaştırıyoruz.`,
  `10. ${KURAL_UYARI}`,
  `11. ${KURAL_TESEKKUR}`,
  `12. ${KURAL_DEVRET}`,
  `13. ${KURAL_TEKRAR_YOK}`,
].join("\n");

/** v4'teki varsayılan hikaye metni (özelleştirilmediyse gönderiye taşınmaz). */
const V4_VARSAYILAN_HIKAYE = "Yırtık Galatasaray formalı çocuğumuz ve hasta dedesi için yatak isteyen kızımız";

export const VARSAYILAN_AYARLAR: DmAyarlar = {
  surum: AYAR_SURUMU,
  aktif: true,
  yorum_cevapla_aktif: false,
  model: VARSAYILAN_MODEL,
  gecikme_saniye: 8,
  hikaye_isaret_modu: true,
  yardim_eslestirme_aktif: true,
  dekont_tesekkur: true,
  sistem_talimati: VARSAYILAN_TALIMAT,
  openrouter_api_key: "",
  instagram_access_token: "",
  instagram_verify_token: "cocuklar_usumesin_2026",
  manychat_api_key: "",
  manychat_gizli_anahtar: "",
};

function baslangicKampanyalari(): DmKampanya[] {
  const simdi = new Date().toISOString();
  const temel = {
    tur: "bagis" as const,
    aktif: true,
    aciklama: "",
    ozel_talimat: "",
    teslimat_gorselleri: [],
    bagisci_id_listesi: [],
    tesekkur_gonderilenler: [],
    created_at: simdi,
  };
  return [
    {
      ...temel,
      id: "kmp-hasta-dede-yatagi",
      baslik: "Hasta Dede Yatağı & Işıklı Pembe Ayakkabı",
      cocuk_bilgisi:
        "Hasta dedesine bakan kızımız dedesi için ortopedik yatak, kendisi için de ışıklı pembe ayakkabı istedi.",
      tesekkur_mesaji_sablonu:
        "Allah razı olsun güzel kalbinizden 🤍 Sizin desteğinizle dedemizin yatağı ve kızımızın ışıklı pembe ayakkabıları ulaştı 🌸 Fotoğrafları sizinle paylaşmak istedik.",
    },
    {
      ...temel,
      id: "kmp-galatasaray-formali",
      baslik: "Yırtık Galatasaray Formalı Çocuğumuz",
      cocuk_bilgisi:
        "Yırtık Galatasaray formasıyla gezen çocuğumuza yeni forma, mont ve kışlık ihtiyaçları alınıyor.",
      tesekkur_mesaji_sablonu:
        "Allah razı olsun 🤍 Desteğinizle Galatasaray formalı çocuğumuz yeni formasına ve kışlıklarına kavuştu 💛❤️ Mutluluğunu fotoğraflarla paylaşmak istedik.",
    },
    {
      ...temel,
      id: "kmp-9-yas-dogum-gunu",
      baslik: "9 Yaş Doğum Günü & Oda Yenileme",
      cocuk_bilgisi:
        "Annesi olmayan 9 yaşındaki kızımızın odası en sevdiği pembe renge boyanıp yenileniyor, doğum günü kutlanıyor.",
      tesekkur_mesaji_sablonu:
        "Allah razı olsun 🤍 Sizin sayenizde kızımızın pembe odası hazır ve doğum günü kutlandı 🎂🌸 Fotoğrafları sizinle paylaşmak istedik.",
    },
  ];
}

export const INSANA_DEVRET = "[INSANA_DEVRET]";

/* ------------------------------------------------------------------ */
/* Depolama çekirdeği                                                  */
/* ------------------------------------------------------------------ */

let bucketHazir = false;

async function istemci(): Promise<SupabaseClient> {
  const admin = supabaseAdminOlustur();
  if (!admin) throw new Error("Supabase sunucu anahtarı tanımlı değil.");
  if (!bucketHazir) {
    const { data } = await admin.storage.getBucket(BUCKET);
    if (!data) {
      const { error } = await admin.storage.createBucket(BUCKET, { public: false });
      if (error && !/exist/i.test(error.message)) {
        throw new Error(`Özel depolama alanı oluşturulamadı: ${error.message}`);
      }
    } else if (data.public) {
      await admin.storage.updateBucket(BUCKET, { public: false });
    }
    bucketHazir = true;
  }
  return admin;
}

/*
 * Aynı dosyanın üzerine tekrar tekrar yazmak, Storage tarafındaki önbellek
 * nedeniyle bir süre ESKİ içeriğin okunmasına yol açabiliyor (test edildi).
 * Bu yüzden her yazım benzersiz adlı YENİ bir sürüm dosyası oluşturur
 * (`<klasor>/<zaman>-<rastgele>.json`); okuma, tutarlı olan `list()`
 * (veritabanı sorgusu) ile en yeni sürümü bulup onu indirir. Eski sürümler
 * arka planda silinir. Sürüm klasörü yoksa eski tek dosya okunur.
 */
const SAKLANAN_SURUM = 3;

function surumKlasoru(yol: string): string {
  return yol.replace(/\.json$/, "");
}

async function surumleriListele(admin: SupabaseClient, klasor: string): Promise<string[]> {
  const { data, error } = await admin.storage.from(BUCKET).list(klasor, {
    limit: 100,
    sortBy: { column: "name", order: "desc" },
  });
  if (error || !data) return [];
  return data
    .map((d) => d.name)
    .filter((ad) => ad.endsWith(".json"))
    .sort()
    .reverse();
}

async function indir<T>(admin: SupabaseClient, yol: string): Promise<T | null> {
  const { data, error } = await admin.storage.from(BUCKET).download(yol);
  if (error || !data) return null; // dosya henüz yok
  try {
    return JSON.parse(await data.text()) as T;
  } catch {
    return null;
  }
}

/**
 * En yeni sürümü okur. Hiç kayıt yoksa null döner; kayıt VAR ama okunamıyorsa
 * hata fırlatır — böylece geçici bir ağ hatası "boş liste" sanılıp üzerine
 * yazılarak veri kaybına yol açmaz.
 */
async function jsonOku<T>(admin: SupabaseClient, yol: string): Promise<T | null> {
  const klasor = surumKlasoru(yol);
  const surumler = await surumleriListele(admin, klasor);
  if (surumler.length === 0) return indir<T>(admin, yol); // eski tek dosya düzeni
  for (const ad of surumler.slice(0, 2)) {
    const veri = await indir<T>(admin, `${klasor}/${ad}`);
    if (veri !== null) return veri;
  }
  throw new Error(`Kayıt okunamadı: ${klasor}`);
}

async function jsonYaz(admin: SupabaseClient, yol: string, veri: unknown) {
  const klasor = surumKlasoru(yol);
  const ad = `${String(Date.now()).padStart(15, "0")}-${crypto.randomUUID().slice(0, 8)}.json`;
  const { error } = await admin.storage
    .from(BUCKET)
    .upload(`${klasor}/${ad}`, new Blob([JSON.stringify(veri)], { type: "application/json" }), {
      upsert: false,
      contentType: "application/json",
      cacheControl: "0",
    });
  if (error) throw new Error(`Kayıt yazılamadı: ${error.message}`);

  const eskiler = (await surumleriListele(admin, klasor)).slice(SAKLANAN_SURUM);
  if (eskiler.length) {
    const { error: silmeHatasi } = await admin.storage
      .from(BUCKET)
      .remove(eskiler.map((e) => `${klasor}/${e}`));
    if (silmeHatasi) console.warn("Eski DM kayıt sürümleri silinemedi:", silmeHatasi.message);
  }
}

async function listeOku<T>(admin: SupabaseClient, yol: string): Promise<T[]> {
  const liste = await jsonOku<T[]>(admin, yol);
  return Array.isArray(liste) ? liste : [];
}

/** Dosya yolunda güvenle kullanılabilecek kişi kimliği; geçersizse null. */
export function kisiIdTemizle(deger: unknown): string | null {
  const id = typeof deger === "number" ? String(deger) : typeof deger === "string" ? deger.trim() : "";
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

const temizMetin = (d: unknown, sinir: number) => (typeof d === "string" ? d.trim().slice(0, sinir) : "");
const metinDizisi = (d: unknown, sinir = 500) =>
  Array.isArray(d) ? [...new Set(d.filter((x): x is string => typeof x === "string" && x.trim() !== ""))].slice(0, sinir) : [];

/* ------------------------------------------------------------------ */
/* Ayarlar                                                             */
/* ------------------------------------------------------------------ */

type HamAyar = Partial<DmAyarlar> & { guncel_durum?: string; aktif_hikaye_konusu?: string; aktif_kampanya_id?: string };

function ayarlariNormallestir(ham: HamAyar | null): DmAyarlar {
  const a = { ...VARSAYILAN_AYARLAR, ...(ham ?? {}) };
  const gecikme = Number(a.gecikme_saniye);
  return {
    surum: AYAR_SURUMU,
    aktif: Boolean(a.aktif),
    yorum_cevapla_aktif: Boolean(a.yorum_cevapla_aktif),
    model: String(a.model ?? "").trim() || VARSAYILAN_MODEL,
    gecikme_saniye: Number.isFinite(gecikme) ? Math.min(Math.max(Math.round(gecikme), 0), 60) : 8,
    hikaye_isaret_modu: a.hikaye_isaret_modu !== false,
    yardim_eslestirme_aktif: a.yardim_eslestirme_aktif !== false,
    dekont_tesekkur: a.dekont_tesekkur !== false,
    sistem_talimati: String(a.sistem_talimati ?? ""),
    openrouter_api_key: String(a.openrouter_api_key ?? ""),
    instagram_access_token: String(a.instagram_access_token ?? ""),
    instagram_verify_token: String(a.instagram_verify_token ?? ""),
    manychat_api_key: String(a.manychat_api_key ?? ""),
    manychat_gizli_anahtar: String(a.manychat_gizli_anahtar ?? ""),
  };
}

/**
 * Eski kayıtları yükseltir:
 * - v1: eski varsayılan modeli Claude Sonnet 5.5'e taşır, tekrar-etmeme ve IBAN kurallarını ekler.
 * - v3: hitap/selam/bağış yapan/elden yardım kuralları, boşluksuz IBAN (bkz. talimatiV4eYukselt).
 * - v4: varsayılan model Claude Fable 5.2; gönderi soruları, gizlilik, uyarı, teşekkür kuralları;
 *       "aktif hikaye" metni ve "aktif kampanya" seçimi gönderilere taşınır (bkz. ayarlariOku).
 * - v2: `guncel_durum` alanı `aktif_hikaye_konusu`'na taşınır; yeni alanlar varsayılanla gelir.
 */
function surumYukselt(ham: HamAyar): HamAyar {
  const yeni = { ...ham };
  const surum = ham.surum ?? 1;
  if (surum < 2) {
    if (!yeni.model || yeni.model === ESKI_VARSAYILAN_MODEL) yeni.model = VARSAYILAN_MODEL;
    let talimat = typeof yeni.sistem_talimati === "string" ? yeni.sistem_talimati : "";
    if (talimat) {
      talimat = talimat
        .replace("2. Bağış / IBAN / Destek soranlara:", "2. Bağış / Destek soranlara:")
        .replace("dekont/hesap soruyorsa", "dekont gönderiyorsa");
      const ekler: string[] = [];
      if (!talimat.includes("tekrar tekrar yazma")) ekler.push(KURAL_TEKRAR_YOK);
      if (!talimat.includes(ESKI_IBAN) && !talimat.includes(IBAN)) ekler.push(KURAL_IBAN);
      const sonNumara = Math.max(0, ...[...talimat.matchAll(/^(\d+)\./gm)].map((m) => Number(m[1])));
      ekler.forEach((kural, i) => {
        talimat += `\n${sonNumara + i + 1}. ${kural}`;
      });
      yeni.sistem_talimati = talimat;
    }
  }
  if (surum < 3) {
    const eski = typeof yeni.guncel_durum === "string" ? yeni.guncel_durum.trim() : "";
    if (!yeni.aktif_hikaye_konusu) {
      yeni.aktif_hikaye_konusu = eski;
    }
    delete yeni.guncel_durum;
  }
  if (surum < 4 && typeof yeni.sistem_talimati === "string") {
    yeni.sistem_talimati = talimatiV4eYukselt(yeni.sistem_talimati);
  }
  if (surum < 5) {
    if (!yeni.model || yeni.model === V4_VARSAYILAN_MODEL) yeni.model = VARSAYILAN_MODEL;
    if (typeof yeni.sistem_talimati === "string") yeni.sistem_talimati = talimatiV5eYukselt(yeni.sistem_talimati);
  }
  yeni.surum = AYAR_SURUMU;
  return yeni;
}

const sade = (t: string) => t.replace(/\s+/g, " ").trim();

/**
 * Kayıtlı talimatı yeni kurallara taşır. Hiç değiştirilmemiş eski varsayılan
 * ise tamamen yenisiyle değiştirilir; yönetici düzenlediyse yalnızca çelişen
 * ifadeler düzeltilir ve eksik kurallar sona eklenir (özelleştirmeler korunur).
 */
function talimatiV4eYukselt(talimat: string): string {
  if (!talimat.trim() || sade(talimat) === sade(ESKI_VARSAYILAN_TALIMAT)) return VARSAYILAN_TALIMAT;
  let t = talimat
    .split(ESKI_IBAN).join(IBAN)
    .replace("'Güzel kalpli kardeşim 🤍', 'Allah razı olsun 🌸', 'Çok geçmiş olsun ablacım/kardeşim 😔'", "'Allah razı olsun 🌸', 'Çok geçmiş olsun 😔', 'Gönlünüze sağlık 🤍'")
    .replace(
      "Elden kıyafet/eşya göndermek isteyenlere: Şu an lojistik ve kargo maliyeti sebebiyle ikinci el eşya kabul edemediğimizi, çocukların bedenlerine göre sıfır alıp ulaştırdığımızı çok nazikçe söyle.",
      "Derneğe kargo ile eşya göndermek isteyenlere: kargo maliyeti sebebiyle derneğe eşya kabul edemediğimizi, çocuklara sıfır alıp ulaştırdığımızı nazikçe söyle; kişi bir aileye elden yardım etmek isterse ELDEN YARDIM kuralını uygula."
    );
  const ekler: string[] = [];
  if (!t.includes("HİTAP:")) ekler.push(KURAL_HITAP);
  if (!t.includes("SELAM:")) ekler.push(KURAL_SELAM);
  if (!t.includes("BAĞIŞ YAPTIĞINI SÖYLEYENLERE")) ekler.push(KURAL_BAGIS_YAPAN);
  if (!t.includes(ELDEN_YARDIM_ISARETI)) ekler.push(KURAL_ELDEN_YARDIM);
  const sonNumara = Math.max(0, ...[...t.matchAll(/^(\d+)\./gm)].map((m) => Number(m[1])));
  ekler.forEach((kural, i) => {
    t += `\n${sonNumara + i + 1}. ${kural}`;
  });
  return t;
}

/** v4 talimatını yeni kurallara taşır (özelleştirmeler korunur, eksik kurallar sona eklenir). */
function talimatiV5eYukselt(talimat: string): string {
  if (!talimat.trim() || sade(talimat) === sade(V4_VARSAYILAN_TALIMAT)) return VARSAYILAN_TALIMAT;
  let t = talimat.replace(V4_DEVRET_KURALI, KURAL_DEVRET);
  const ekler: string[] = [];
  if (!t.includes("GÖNDERİ SORULARI:")) ekler.push(KURAL_GONDERI);
  if (!t.includes("GİZLİLİK:")) ekler.push(KURAL_GIZLILIK);
  if (!t.includes("UYARI VE ELEŞTİRİLER:")) ekler.push(KURAL_UYARI);
  if (!t.includes("TEŞEKKÜR, DUA VE KUTLAMA:")) ekler.push(KURAL_TESEKKUR);
  if (!t.includes("BİLMEDİĞİN DURUMLAR:")) ekler.push(KURAL_DEVRET);
  const sonNumara = Math.max(0, ...[...t.matchAll(/^(\d+)\./gm)].map((m) => Number(m[1])));
  ekler.forEach((kural, i) => {
    t += `\n${sonNumara + i + 1}. ${kural}`;
  });
  return t;
}

/**
 * v4 → v5: ayarlardaki "aktif hikaye" metni ve "aktif kampanya" seçimi
 * gönderi kayıtlarına taşınır. Hata olursa yükseltme yine tamamlanır.
 */
async function hikayeyiGonderiyeTasi(ham: HamAyar) {
  const metin = typeof ham.aktif_hikaye_konusu === "string" ? ham.aktif_hikaye_konusu.trim() : "";
  const aktifId = typeof ham.aktif_kampanya_id === "string" ? ham.aktif_kampanya_id : "";
  const ozelMetin = metin && sade(metin) !== sade(V4_VARSAYILAN_HIKAYE);
  if (!ozelMetin && !aktifId) return;
  await kampanyalariDegistir((liste) => {
    const hedef = liste.find((k) => k.id === aktifId);
    if (hedef) {
      // Seçili kampanya en üste alınır; özel hikaye metni açıklamasına eklenir.
      const guncel = { ...hedef, aktif: true, aciklama: ozelMetin && !hedef.aciklama ? metin : hedef.aciklama };
      return [guncel, ...liste.filter((k) => k.id !== aktifId)];
    }
    // Eşzamanlı iki istek aynı hikayeyi iki kez eklemesin.
    if (!ozelMetin || liste.some((k) => k.aciklama === metin)) return liste;
    return [
      {
        id: yeniKampanyaId("yayindaki-hikaye"),
        baslik: "Yayındaki hikaye",
        tur: "bagis" as const,
        aktif: true,
        aciklama: metin,
        cocuk_bilgisi: "",
        ozel_talimat: "",
        teslimat_gorselleri: [],
        tesekkur_mesaji_sablonu: "",
        bagisci_id_listesi: [],
        tesekkur_gonderilenler: [],
        created_at: new Date().toISOString(),
      },
      ...liste,
    ];
  });
}

/** Kayıtlı ayarları okur; hiç kayıt yoksa varsayılanları döner (hata fırlatmaz). */
export async function ayarlariOku(): Promise<DmAyarlar> {
  try {
    const admin = await istemci();
    const ham = await jsonOku<HamAyar>(admin, AYAR_YOLU);
    if (ham && (ham.surum ?? 1) < AYAR_SURUMU) {
      const yukseltilmis = ayarlariNormallestir(surumYukselt(ham));
      if ((ham.surum ?? 1) < 5) {
        await hikayeyiGonderiyeTasi(ham).catch((err) => console.error("Hikaye bilgisi gönderilere taşınamadı:", err));
      }
      await jsonYaz(admin, AYAR_YOLU, yukseltilmis).catch((err) =>
        console.error("DM ayarları yükseltilemedi:", err)
      );
      return yukseltilmis;
    }
    return ayarlariNormallestir(ham);
  } catch (err) {
    console.error("DM ayarları okunamadı:", err);
    return { ...VARSAYILAN_AYARLAR };
  }
}

export async function ayarlariKaydet(yeni: Partial<DmAyarlar>): Promise<DmAyarlar> {
  const admin = await istemci();
  const mevcut = await ayarlariOku();
  const birlesik = ayarlariNormallestir({ ...mevcut, ...yeni });
  await jsonYaz(admin, AYAR_YOLU, birlesik);
  return birlesik;
}

/** Ayarlardaki boş anahtarlar için ortam değişkenlerine düşer. */
export function etkinAnahtarlar(ayar: DmAyarlar) {
  return {
    openrouter: ayar.openrouter_api_key || process.env.OPENROUTER_API_KEY || "",
    instagram: ayar.instagram_access_token || process.env.INSTAGRAM_ACCESS_TOKEN || "",
    manychat: ayar.manychat_api_key || process.env.MANYCHAT_API_KEY || "",
    manychatGizli: ayar.manychat_gizli_anahtar || process.env.MANYCHAT_WEBHOOK_TOKEN || "",
  };
}

/* ------------------------------------------------------------------ */
/* Kampanyalar                                                         */
/* ------------------------------------------------------------------ */

function kampanyaNormallestir(k: Partial<DmKampanya> & { durum?: string }): DmKampanya | null {
  const id = kisiIdTemizle(k.id);
  if (!id) return null;
  return {
    id,
    baslik: temizMetin(k.baslik, 200) || "Adsız gönderi",
    // Eski kayıtlar (tur/aktif yok): hepsi bağış kampanyasıydı; "tamamlandı" olanlar pasif sayılır.
    tur: k.tur === "bilgi" ? "bilgi" : "bagis",
    aktif: typeof k.aktif === "boolean" ? k.aktif : k.durum !== "tamamlandi",
    aciklama: temizMetin(k.aciklama, 5000),
    cocuk_bilgisi: temizMetin(k.cocuk_bilgisi, 5000),
    ozel_talimat: temizMetin(k.ozel_talimat, 3000),
    teslimat_gorselleri: metinDizisi(k.teslimat_gorselleri, 10).filter((u) => /^https:\/\//.test(u)),
    tesekkur_mesaji_sablonu: temizMetin(k.tesekkur_mesaji_sablonu, 2000),
    bagisci_id_listesi: metinDizisi(k.bagisci_id_listesi, 5000),
    tesekkur_gonderilenler: metinDizisi(k.tesekkur_gonderilenler, 5000),
    created_at: typeof k.created_at === "string" ? k.created_at : new Date().toISOString(),
  };
}

async function kampanyalariHam(admin: SupabaseClient): Promise<DmKampanya[]> {
  const ham = await jsonOku<Partial<DmKampanya>[]>(admin, KAMPANYA_YOLU);
  if (!Array.isArray(ham)) {
    // İlk kullanım (hiç kayıt yok): başlangıç kampanyaları oluşturulur.
    const ilk = baslangicKampanyalari();
    await jsonYaz(admin, KAMPANYA_YOLU, ilk).catch((err) =>
      console.error("Başlangıç kampanyaları yazılamadı:", err)
    );
    return ilk;
  }
  return ham.map(kampanyaNormallestir).filter((k): k is DmKampanya => k !== null);
}

export async function kampanyalariOku(): Promise<DmKampanya[]> {
  try {
    return await kampanyalariHam(await istemci());
  } catch (err) {
    console.error("DM kampanyaları okunamadı:", err);
    return [];
  }
}

/** Kampanya listesini okuyup verilen fonksiyonla değiştirir ve yazar. */
export async function kampanyalariDegistir(
  fn: (liste: DmKampanya[]) => DmKampanya[]
): Promise<DmKampanya[]> {
  const admin = await istemci();
  const yeni = fn(await kampanyalariHam(admin))
    .map(kampanyaNormallestir)
    .filter((k): k is DmKampanya => k !== null);
  await jsonYaz(admin, KAMPANYA_YOLU, yeni);
  return yeni;
}

export function yeniKampanyaId(baslik: string): string {
  const kok = baslik
    .toLocaleLowerCase("tr")
    .replace(/[çğıöşü]/g, (h) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" })[h] ?? h)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 30);
  return `kmp-${kok || "kampanya"}-${crypto.randomUUID().slice(0, 6)}`;
}

/** Kişiyi kampanyanın bağışçı listesine ve kişinin ilgili kampanyalarına ekler. */
export async function kampanyayaBagisciEkle(kampanyaId: string, kisiId: string) {
  const kampanyalar = await kampanyalariHam(await istemci());
  const kampanya = kampanyalar.find((k) => k.id === kampanyaId);
  if (!kampanya) return;
  if (!kampanya.bagisci_id_listesi.includes(kisiId)) {
    await kampanyalariDegistir((liste) =>
      liste.map((k) =>
        k.id === kampanyaId ? { ...k, bagisci_id_listesi: [...k.bagisci_id_listesi, kisiId] } : k
      )
    );
  }
  await kisiGuncelle(kisiId, (k) =>
    k.ilgili_kampanyalar.includes(kampanyaId)
      ? {}
      : { ilgili_kampanyalar: [...k.ilgili_kampanyalar, kampanyaId] }
  );
}

export async function kampanyadanBagisciCikar(kampanyaId: string, kisiId: string) {
  await kampanyalariDegistir((liste) =>
    liste.map((k) =>
      k.id === kampanyaId
        ? { ...k, bagisci_id_listesi: k.bagisci_id_listesi.filter((b) => b !== kisiId) }
        : k
    )
  );
  await kisiGuncelle(kisiId, (k) => ({
    ilgili_kampanyalar: k.ilgili_kampanyalar.filter((x) => x !== kampanyaId),
  }));
}

/* ------------------------------------------------------------------ */
/* Kişiler (CRM)                                                       */
/* ------------------------------------------------------------------ */

function kisiNormallestir(k: Partial<DmKisi>): DmKisi | null {
  const id = kisiIdTemizle(k.id);
  if (!id) return null;
  const simdi = new Date().toISOString();
  return {
    id,
    kanal: k.kanal === "manychat" || k.kanal === "manychat_fb" ? k.kanal : "instagram",
    username: temizMetin(k.username, 60).replace(/^@+/, ""),
    ad_soyad: temizMetin(k.ad_soyad, 120),
    kategori: k.kategori === "bagisci" || k.kategori === "yardim_isteyen" ? k.kategori : "genel",
    ozet_hafiza: temizMetin(k.ozet_hafiza, 1500),
    ilgili_kampanyalar: metinDizisi(k.ilgili_kampanyalar, 50),
    paylasilan_talepler: metinDizisi(k.paylasilan_talepler, 50),
    bot_durduruldu: Boolean(k.bot_durduruldu),
    insan_bekliyor: Boolean(k.insan_bekliyor),
    son_mesaj_tarihi: typeof k.son_mesaj_tarihi === "string" ? k.son_mesaj_tarihi : simdi,
    son_mesaj: temizMetin(k.son_mesaj, 160),
    created_at: typeof k.created_at === "string" ? k.created_at : simdi,
  };
}

const kisiSirala = (a: DmKisi, b: DmKisi) => Date.parse(b.son_mesaj_tarihi) - Date.parse(a.son_mesaj_tarihi);

async function kisileriHam(admin: SupabaseClient): Promise<DmKisi[]> {
  const ham = await jsonOku<Partial<DmKisi>[]>(admin, KISI_YOLU);
  if (!Array.isArray(ham)) return eskiGecmisiTasi(admin);
  return ham
    .map(kisiNormallestir)
    .filter((k): k is DmKisi => k !== null)
    .sort(kisiSirala);
}

export async function kisileriOku(): Promise<DmKisi[]> {
  try {
    return await kisileriHam(await istemci());
  } catch (err) {
    console.error("DM kişileri okunamadı:", err);
    return [];
  }
}

export async function kisiGetir(id: string): Promise<DmKisi | null> {
  return (await kisileriOku()).find((k) => k.id === id) ?? null;
}

type KisiYamasi = Partial<Omit<DmKisi, "id">>;

/**
 * Kişiyi günceller; yoksa `varsayilan` ile oluşturur (upsert). `yama` bir
 * fonksiyonsa en güncel kayıt üzerinden hesaplanır.
 */
export async function kisiGuncelle(
  id: string,
  yama: KisiYamasi | ((mevcut: DmKisi) => KisiYamasi),
  varsayilan?: KisiYamasi
): Promise<DmKisi | null> {
  const temizId = kisiIdTemizle(id);
  if (!temizId) return null;
  const admin = await istemci();
  const liste = await kisileriHam(admin);
  const mevcut =
    liste.find((k) => k.id === temizId) ??
    (varsayilan ? kisiNormallestir({ ...varsayilan, id: temizId }) : null);
  if (!mevcut) return null;
  const degisim = typeof yama === "function" ? yama(mevcut) : yama;
  const yeni = kisiNormallestir({ ...mevcut, ...degisim, id: temizId });
  if (!yeni) return null;
  const digerleri = liste.filter((k) => k.id !== temizId);
  await jsonYaz(admin, KISI_YOLU, [yeni, ...digerleri].sort(kisiSirala).slice(0, KISI_SINIRI));
  return yeni;
}

export async function kisiSil(id: string) {
  const admin = await istemci();
  const liste = await kisileriHam(admin);
  await jsonYaz(admin, KISI_YOLU, liste.filter((k) => k.id !== id));
  await jsonYaz(admin, mesajYolu(id), []).catch(() => {});
}

/* ------------------------------------------------------------------ */
/* Mesajlar                                                            */
/* ------------------------------------------------------------------ */

export async function mesajlariOku(kisiId: string): Promise<DmMesaj[]> {
  const id = kisiIdTemizle(kisiId);
  if (!id) return [];
  try {
    const admin = await istemci();
    return await listeOku<DmMesaj>(admin, mesajYolu(id));
  } catch (err) {
    console.error("DM mesajları okunamadı:", err);
    return [];
  }
}

export type YeniMesaj = Omit<DmMesaj, "id" | "tarih" | "kisi_id" | "gorsel_url" | "kampanya_id"> &
  Partial<Pick<DmMesaj, "gorsel_url" | "kampanya_id">>;

/**
 * Kişinin konuşmasına mesaj(lar) ekler ve CRM dizinindeki son mesaj
 * önizlemesini günceller. `kisiYamasi` ile kişi alanları aynı anda değişir.
 */
export async function mesajEkle(
  kisiId: string,
  yeniler: YeniMesaj | YeniMesaj[],
  kisiYamasi: KisiYamasi | ((k: DmKisi) => KisiYamasi) = {},
  varsayilanKisi: KisiYamasi = {}
): Promise<DmMesaj[]> {
  const id = kisiIdTemizle(kisiId);
  if (!id) throw new Error("Geçersiz kişi kimliği.");
  const dizi = Array.isArray(yeniler) ? yeniler : [yeniler];
  const tarih = Date.now();
  const tamlar: DmMesaj[] = dizi.map((m, i) => ({
    gorsel_url: null,
    kampanya_id: null,
    ...m,
    mesaj: m.mesaj.slice(0, 4000),
    id: crypto.randomUUID(),
    kisi_id: id,
    // Aynı anda eklenen mesajların sırası korunsun.
    tarih: new Date(tarih + i).toISOString(),
  }));

  const admin = await istemci();
  const mevcut = await listeOku<DmMesaj>(admin, mesajYolu(id));
  await jsonYaz(admin, mesajYolu(id), [...mevcut, ...tamlar].slice(-KISI_MESAJ_SINIRI));

  const son = tamlar[tamlar.length - 1];
  const onizleme = son.mesaj || (son.gorsel_url ? "📷 Görsel" : "");
  await kisiGuncelle(
    id,
    (k) => ({
      ...(typeof kisiYamasi === "function" ? kisiYamasi(k) : kisiYamasi),
      son_mesaj: `${son.yon === "gelen" ? "" : "Siz: "}${onizleme}`,
      son_mesaj_tarihi: son.tarih,
    }),
    { kanal: "instagram", ...varsayilanKisi }
  );
  return tamlar;
}

/** Var olan bir mesajın alanlarını günceller (ör. gönderim durumu, mid). */
export async function mesajGuncelle(kisiId: string, mesajId: string, alanlar: Partial<DmMesaj>) {
  const id = kisiIdTemizle(kisiId);
  if (!id) return;
  const admin = await istemci();
  const liste = await listeOku<DmMesaj>(admin, mesajYolu(id));
  await jsonYaz(
    admin,
    mesajYolu(id),
    liste.map((m) => (m.id === mesajId ? { ...m, ...alanlar, id: m.id, kisi_id: id } : m))
  );
}

/**
 * Eski tek dosyalık geçmişi (`dm_gecmisi`, v2) kişi bazlı yapıya bir kez taşır.
 * Hiç geçmiş yoksa boş dizin yazılır ki taşıma tekrar denenmesin.
 */
type EskiKayit = {
  tarih: string;
  gonderen_id: string | null;
  kullanici_mesaji: string;
  ai_cevabi: string;
  durum: string;
  admin_cevabi?: string;
  gonderilen_mid?: string;
};

async function eskiGecmisiTasi(admin: SupabaseClient): Promise<DmKisi[]> {
  const eski = await listeOku<EskiKayit>(admin, ESKI_GECMIS_YOLU);
  const gruplar = new Map<string, EskiKayit[]>();
  for (const k of eski) {
    const id = kisiIdTemizle(k.gonderen_id);
    if (!id || id === "admin-test") continue;
    gruplar.set(id, [...(gruplar.get(id) ?? []), k]);
  }

  const kisiler: DmKisi[] = [];
  for (const [id, kayitlar] of gruplar) {
    const mesajlar: DmMesaj[] = [];
    for (const k of [...kayitlar].reverse()) {
      const temel = { kisi_id: id, gorsel_url: null, kampanya_id: null, tur: "dm" as const };
      mesajlar.push({ ...temel, id: crypto.randomUUID(), yon: "gelen", mesaj: k.kullanici_mesaji, tarih: k.tarih });
      if (k.durum === "cevaplandi" && k.ai_cevabi) {
        mesajlar.push({ ...temel, id: crypto.randomUUID(), yon: "ai_giden", mesaj: k.ai_cevabi, tarih: k.tarih, mid: k.gonderilen_mid, durum: "gonderildi" });
      }
      if (k.admin_cevabi) {
        mesajlar.push({ ...temel, id: crypto.randomUUID(), yon: "admin_giden", mesaj: k.admin_cevabi, tarih: k.tarih });
      }
    }
    await jsonYaz(admin, mesajYolu(id), mesajlar).catch(() => {});
    const son = mesajlar[mesajlar.length - 1];
    const kisi = kisiNormallestir({
      id,
      kanal: "instagram",
      insan_bekliyor: kayitlar[0]?.durum === "insana_devredildi",
      son_mesaj: son?.mesaj ?? "",
      son_mesaj_tarihi: son?.tarih,
      created_at: kayitlar[kayitlar.length - 1]?.tarih,
    });
    if (kisi) kisiler.push(kisi);
  }
  kisiler.sort(kisiSirala);
  await jsonYaz(admin, KISI_YOLU, kisiler).catch((err) => console.error("Eski DM geçmişi taşınamadı:", err));
  return kisiler;
}

/* ------------------------------------------------------------------ */
/* Öğrenen hafıza                                                      */
/* ------------------------------------------------------------------ */

function soruAnahtari(soru: string): string {
  return soru.toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();
}

export async function hafizaOku(): Promise<DmHafiza[]> {
  try {
    const admin = await istemci();
    return await listeOku<DmHafiza>(admin, HAFIZA_YOLU);
  } catch (err) {
    console.error("DM hafızası okunamadı:", err);
    return [];
  }
}

/** Aynı soru zaten varsa cevabını günceller, yoksa en başa ekler. */
export async function hafizayaEkle(
  soru: string,
  dogruCevap: string,
  kaynak: HafizaKaynak
): Promise<DmHafiza[]> {
  const temizSoru = soru.trim().slice(0, 2000);
  const temizCevap = dogruCevap.trim().slice(0, 4000);
  if (!temizSoru || !temizCevap) throw new Error("Soru ve doğru cevap boş olamaz.");

  const admin = await istemci();
  const liste = await listeOku<DmHafiza>(admin, HAFIZA_YOLU);
  const anahtar = soruAnahtari(temizSoru);
  const digerleri = liste.filter((h) => soruAnahtari(h.soru) !== anahtar);
  const kayit: DmHafiza = {
    id: crypto.randomUUID(),
    tarih: new Date().toISOString(),
    soru: temizSoru,
    dogru_cevap: temizCevap,
    kaynak,
  };
  const yeni = [kayit, ...digerleri].slice(0, HAFIZA_SINIRI);
  await jsonYaz(admin, HAFIZA_YOLU, yeni);
  return yeni;
}

export async function hafizadanSil(id: string): Promise<DmHafiza[]> {
  const admin = await istemci();
  const yeni = (await listeOku<DmHafiza>(admin, HAFIZA_YOLU)).filter((h) => h.id !== id);
  await jsonYaz(admin, HAFIZA_YOLU, yeni);
  return yeni;
}

/* ------------------------------------------------------------------ */
/* Canlı site verisi                                                   */
/* ------------------------------------------------------------------ */

export type CanliSiteVerisi = {
  urunler: { ad: string; fiyat: number }[];
  gonderiler: { post_url: string; likes: string; created_at: string | null }[];
};

let siteOnbellegi: { zaman: number; veri: CanliSiteVerisi } | null = null;

/** `urunler` ve `instagram_posts` tablolarından güncel bağlamı (60 sn önbellekli) okur. */
export async function canliSiteVerisi(): Promise<CanliSiteVerisi> {
  if (siteOnbellegi && Date.now() - siteOnbellegi.zaman < 60_000) return siteOnbellegi.veri;
  const bos: CanliSiteVerisi = { urunler: [], gonderiler: [] };
  const admin = supabaseAdminOlustur();
  if (!admin) return bos;
  try {
    const [u, g] = await Promise.all([
      admin.from("urunler").select("ad, fiyat").eq("aktif", true).order("sira", { ascending: true }).limit(30),
      admin
        .from("instagram_posts")
        .select("post_url, likes, created_at")
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(5),
    ]);
    const veri: CanliSiteVerisi = {
      urunler: (u.data ?? []).map((r) => ({ ad: String(r.ad), fiyat: Number(r.fiyat) || 0 })),
      gonderiler: (g.data ?? []).map((r) => ({
        post_url: String(r.post_url),
        likes: String(r.likes ?? ""),
        created_at: (r.created_at as string | null) ?? null,
      })),
    };
    siteOnbellegi = { zaman: Date.now(), veri };
    return veri;
  } catch (err) {
    console.error("Canlı site verisi okunamadı:", err);
    return bos;
  }
}

/** Anahtarları panelde gösterirken maskeler. */
export function maskele(deger: string): string {
  if (!deger) return "";
  return deger.length <= 8 ? "••••" : `••••${deger.slice(-4)}`;
}
