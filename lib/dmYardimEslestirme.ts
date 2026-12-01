import { supabaseAdminOlustur } from "@/lib/server/supabaseAdmin";
import { talepMetniCoz } from "@/lib/talepBicimi";

/**
 * Şehir bazlı yardım talebi eşleştirme: elden yardım / 2. el eşya vermek
 * isteyen takipçiyi, sitedeki `yardim_talepleri` başvurularından kendi
 * şehrindeki ailelerle buluşturur.
 *
 * Gizlilik: başvuranların adı ve telefonu yalnızca kişinin belirttiği şehir
 * için, en fazla AILE_SINIRI aile olarak ve kişi başına toplam
 * KISI_BASINA_AILE_SINIRI aileyle sınırlı paylaşılır; yorumlarda hiç kullanılmaz.
 */

export const AILE_SINIRI = 2;
export const KISI_BASINA_AILE_SINIRI = 4;
const KAPALI_DURUMLAR = new Set(["tamamlandi", "reddedildi"]);

const ILLER = [
  "Adana", "Adıyaman", "Afyonkarahisar", "Ağrı", "Aksaray", "Amasya", "Ankara", "Antalya", "Ardahan", "Artvin",
  "Aydın", "Balıkesir", "Bartın", "Batman", "Bayburt", "Bilecik", "Bingöl", "Bitlis", "Bolu", "Burdur",
  "Bursa", "Çanakkale", "Çankırı", "Çorum", "Denizli", "Diyarbakır", "Düzce", "Edirne", "Elazığ", "Erzincan",
  "Erzurum", "Eskişehir", "Gaziantep", "Giresun", "Gümüşhane", "Hakkari", "Hatay", "Iğdır", "Isparta", "İstanbul",
  "İzmir", "Kahramanmaraş", "Karabük", "Karaman", "Kars", "Kastamonu", "Kayseri", "Kilis", "Kırıkkale", "Kırklareli",
  "Kırşehir", "Kocaeli", "Konya", "Kütahya", "Malatya", "Manisa", "Mardin", "Mersin", "Muğla", "Muş",
  "Nevşehir", "Niğde", "Ordu", "Osmaniye", "Rize", "Sakarya", "Samsun", "Şanlıurfa", "Siirt", "Sinop",
  "Sivas", "Şırnak", "Tekirdağ", "Tokat", "Trabzon", "Tunceli", "Uşak", "Van", "Yalova", "Yozgat", "Zonguldak",
];

/** Halk arasında kullanılan diğer adlar → resmi il adı. */
const TAKMA_ADLAR: Record<string, string> = {
  afyon: "Afyonkarahisar",
  maras: "Kahramanmaraş",
  urfa: "Şanlıurfa",
  antep: "Gaziantep",
  izmit: "Kocaeli",
  adapazari: "Sakarya",
  antakya: "Hatay",
  icel: "Mersin",
  hakari: "Hakkari",
  dersim: "Tunceli",
};

/** Türkçe karakter ve büyük/küçük harf duyarsız sade biçim. */
export function sadelestir(metin: string): string {
  return metin
    .toLocaleLowerCase("tr")
    .replace(/[çğıöşüâîû]/g, (h) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" })[h] ?? h)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

const AD_HARITASI: Map<string, string> = new Map([
  ...ILLER.map((il) => [sadelestir(il), il] as [string, string]),
  ...Object.entries(TAKMA_ADLAR),
]);

/*
 * Ek kısıtlaması: "Kars" → "karşı", "Muş" → "Mustafa", "Van" → "vana",
 * "Ordu" → "ordunun" gibi yanlış eşleşmeleri önlemek için il adından sonra
 * yalnızca bilinen yer/aitlik ekleri (veya kesme işaretinden sonra herhangi
 * bir ek) kabul edilir. Yönelme eki (-a/-e: "izmire") yalnızca 5+ harfli
 * adlarda kabul edilir; kısa adlarda gündelik kelimelerle karışır.
 */
const EKLER =
  "da|de|ta|te|dan|den|tan|ten|daki|deki|taki|teki|dayim|deyim|tayim|teyim|dayiz|deyiz|tayiz|teyiz|li|lu|liyim|luyum|liyiz|luyuz|ya|ye";
const adlar = (uzun: boolean) =>
  [...AD_HARITASI.keys()].filter((a) => (a.length >= 5) === uzun).sort((a, b) => b.length - a.length).join("|");
const IL_DESENI = new RegExp(
  `(?<![a-z0-9])(?:(${adlar(true)})(?:['’][a-z]*|${EKLER}|a|e)?|(${adlar(false)})(?:['’][a-z]*|${EKLER})?)(?![a-z0-9])`,
  "g"
);

/** Metinlerde geçen EN SON il adını döndürür (metinler eskiden yeniye sıralı). */
export function sehirBul(metinler: string[]): string | null {
  for (let i = metinler.length - 1; i >= 0; i--) {
    const eslesmeler = [...sadelestir(metinler[i]).matchAll(IL_DESENI)];
    const son = eslesmeler[eslesmeler.length - 1];
    if (son) return AD_HARITASI.get(son[1] ?? son[2]) ?? null;
  }
  return null;
}

const KONU_DESENI =
  /elden|ikinci el|2\.? ?el|esya|kiyafet|elbise|erzak|kargo|gondermek istiyorum|ulastirmak|hangi sehir|hangi il|ihtiyac sahibi|aileye yardim|yardim etmek istiyorum/;

/** Konuşma elden yardım / eşya bağışı konusunda mı? */
export function eldenYardimKonusu(metinler: string[]): boolean {
  return metinler.some((m) => KONU_DESENI.test(sadelestir(m)));
}

export type Basvuru = {
  id: string;
  ad_soyad: string;
  telefon: string;
  il: string;
  ilce: string;
  mesaj: string;
  created_at: string;
};

let onbellek: { zaman: number; liste: Basvuru[] } | null = null;

/** Kapalı olmayan tüm başvurular (60 sn önbellekli), yeniden eskiye. */
async function aktifBasvurular(): Promise<Basvuru[]> {
  if (onbellek && Date.now() - onbellek.zaman < 60_000) return onbellek.liste;
  const admin = supabaseAdminOlustur();
  if (!admin) return [];
  const { data, error } = await admin
    .from("yardim_talepleri")
    .select("id, ad_soyad, telefon, il, ilce, mesaj, durum, created_at")
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) {
    console.error("Yardım talepleri okunamadı:", error.message);
    return [];
  }
  const liste = (data ?? [])
    .filter((r) => !KAPALI_DURUMLAR.has(sadelestir(String(r.durum ?? "")).replace(/\s+/g, "")))
    .map((r) => {
      // Yeni formla gelen başvurularda açık adres satırı asistana hiç verilmez.
      const cozulmus = talepMetniCoz(String(r.mesaj ?? ""));
      return {
        onay: cozulmus.paylasimOnayi,
        kayit: {
          id: String(r.id),
          ad_soyad: String(r.ad_soyad ?? "").trim(),
          telefon: String(r.telefon ?? "").trim(),
          il: String(r.il ?? "").trim(),
          ilce: String(r.ilce ?? "").trim(),
          mesaj: cozulmus.ihtiyac,
          created_at: String(r.created_at ?? ""),
        },
      };
    })
    // Formda bağışçılarla paylaşıma açıkça izin vermeyenler önerilmez.
    // (Onay sorusu eklenmeden önceki başvurular eskisi gibi değerlendirilir.)
    .filter((x) => x.onay !== false)
    .map((x) => x.kayit);
  onbellek = { zaman: Date.now(), liste };
  return liste;
}

/** Başvurudaki serbest metin `il` alanını resmi il adına çevirir. */
function basvuruIli(b: Basvuru): string | null {
  const sade = sadelestir(b.il).replace(/[^a-z]/g, "");
  return AD_HARITASI.get(sade) ?? sehirBul([b.il]);
}

export type YardimBaglami = {
  /** Sistem promptuna eklenecek metin (boşsa eklenmez). */
  metin: string;
  /** Prompta adı/telefonu verilen başvurular (paylaşım takibi için). */
  aileler: Basvuru[];
};

/**
 * Konuşma metinlerinden şehir ve konu tespit edip prompt bağlamı üretir.
 * `oncedenPaylasilan`: bu kişiye daha önce bilgisi verilen başvuru kimlikleri.
 */
export async function yardimBaglamiHazirla(
  metinler: string[],
  oncedenPaylasilan: string[] = []
): Promise<YardimBaglami> {
  const sehir = sehirBul(metinler);
  if (!sehir && !eldenYardimKonusu(metinler)) return { metin: "", aileler: [] };

  const basvurular = await aktifBasvurular();
  const sayac = new Map<string, number>();
  for (const b of basvurular) {
    const il = basvuruIli(b);
    if (il) sayac.set(il, (sayac.get(il) ?? 0) + 1);
  }
  const ozet = [...sayac.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "tr"))
    .map(([il, n]) => `${il} (${n})`)
    .join(", ");

  const parcalar: string[] = [
    `[AKTİF YARDIM BAŞVURUSU OLAN ŞEHİRLER]: ${ozet || "Şu an kayıtlı aktif başvuru yok."}\n` +
      "Bu liste yalnızca şehir ve sayı bilgisidir; buradan isim veya telefon paylaşılmaz.",
  ];

  let aileler: Basvuru[] = [];
  if (sehir) {
    const sehirdekiler = basvurular.filter((b) => basvuruIli(b) === sehir);
    const yeniPaylasilacak = sehirdekiler.filter((b) => !oncedenPaylasilan.includes(b.id));
    const kalanHak = Math.max(0, KISI_BASINA_AILE_SINIRI - oncedenPaylasilan.length);
    // Önce bu kişiye zaten verilmiş aileler, sonra kalan hak kadar yeni aile.
    aileler = [
      ...sehirdekiler.filter((b) => oncedenPaylasilan.includes(b.id)),
      ...yeniPaylasilacak.slice(0, kalanHak),
    ].slice(0, AILE_SINIRI);

    if (sehirdekiler.length === 0) {
      parcalar.push(`[BU ŞEHİRDEKİ (${sehir}) AKTİF YARDIM BAŞVURULARI]: Bu şehirde şu an kayıtlı başvuru YOK.`);
    } else if (aileler.length === 0) {
      parcalar.push(
        `[BU ŞEHİRDEKİ (${sehir}) AKTİF YARDIM BAŞVURULARI]: Bu şehirde başvuru var ancak bu kişiyle paylaşılabilecek aile bilgisi sınırına ulaşıldı. ` +
          "Yeni isim veya telefon verme; derneğimizin ekibinin kendisine dönüş yapacağını söyle ve [INSANA_DEVRET] kullanma."
      );
    } else {
      parcalar.push(
        `[BU ŞEHİRDEKİ (${sehir}) AKTİF YARDIM BAŞVURULARI]:\n` +
          aileler
            .map(
              (b, i) =>
                `${i + 1}. ${b.ad_soyad || "İsim belirtilmemiş"} · ${b.ilce || "ilçe belirtilmemiş"} · Tel: ${b.telefon || "yok"} · İhtiyaç: ${b.mesaj.slice(0, 300) || "belirtilmemiş"}`
            )
            .join("\n") +
          `\nPaylaşılabilecek aile sayısı: ${aileler.length}. Kişi elden yardım etmek istiyorsa bu ${aileler.length} ailenin ${aileler.length === 1 ? "bilgisini" : "HEPSİNİ, her birini ayrı paragrafta"} şu biçimde yaz: "Ad Soyad (İlçe): ihtiyacı tek kısa cümle. Tel: numara". ` +
          `"${aileler.length} ailemiz var" dediysen ${aileler.length} aileyi de eksiksiz yaz; ihtiyaç açıklamasını uzatma. Bunların dışında hiçbir isim/telefon uydurma veya verme.`
      );
    }
  }

  return { metin: parcalar.join("\n\n"), aileler };
}

/** Cevapta telefonu geçen aileler: paylaşılmış sayılır. */
export function paylasilanAileler(cevap: string, aileler: Basvuru[]): string[] {
  const rakamlar = cevap.replace(/\D/g, "");
  return aileler
    .filter((b) => {
      const tel = b.telefon.replace(/\D/g, "");
      return tel.length >= 7 && rakamlar.includes(tel.slice(-7));
    })
    .map((b) => b.id);
}
