/**
 * Yardım başvurusunun `yardim_talepleri.mesaj` sütununa yazılan metin biçimi.
 *
 * Tabloda ayrı sütun olmadığı için başvuru formundaki yapılandırılmış alanlar
 * (ihtiyaç türleri, hane bilgisi, açık adres, paylaşım onayı) etiketli satırlar
 * olarak tek metinde saklanır. Yönetim panelinde olduğu gibi okunur; DM asistanı
 * ise `talepMetniCoz` ile adres satırını ayıklayıp yalnızca ihtiyaç özetini kullanır.
 */

export const IHTIYAC_TURLERI = [
  "Kıyafet",
  "Mont / Bot",
  "Gıda / Erzak",
  "Okul / Kırtasiye",
  "Bebek ihtiyaçları",
  "Ev eşyası",
  "Yakacak",
  "Sağlık / İlaç",
  "Diğer",
] as const;

export type TalepBilgisi = {
  ihtiyaclar: string[];
  haneSayisi: number;
  cocukSayisi: number;
  cocukYaslari: string;
  aciklama: string;
  adres: string;
  /** Bilgilerin, elden yardım etmek isteyen bağışçılarla paylaşılmasına izin. */
  paylasimOnayi: boolean;
};

const ADRES = "Adres:";
const ONAY = "Bağışçılarla paylaşım onayı:";

const tekSatir = (t: string) => t.replace(/\s+/g, " ").trim();

export function talepMetniOlustur(b: TalepBilgisi): string {
  const yaslar = tekSatir(b.cocukYaslari);
  return [
    `İhtiyaçlar: ${b.ihtiyaclar.join(", ")}`,
    `Hane: ${b.haneSayisi} kişi · Çocuk: ${b.cocukSayisi}${b.cocukSayisi > 0 && yaslar ? ` (yaşları: ${yaslar})` : ""}`,
    `Durum: ${b.aciklama.trim()}`,
    `${ADRES} ${tekSatir(b.adres)}`,
    `${ONAY} ${b.paylasimOnayi ? "Evet" : "Hayır"}`,
  ].join("\n");
}

export type CozulmusTalep = {
  /** Adres ve onay satırları çıkarılmış ihtiyaç metni (bağışçıya özetlenebilir). */
  ihtiyac: string;
  /** Formda açıkça verilen karar; eski (onay sorulmamış) başvurularda null. */
  paylasimOnayi: boolean | null;
};

export function talepMetniCoz(mesaj: string): CozulmusTalep {
  let paylasimOnayi: boolean | null = null;
  const satirlar: string[] = [];
  for (const satir of mesaj.split(/\r?\n/)) {
    const s = satir.trim();
    if (!s) continue;
    if (s.startsWith(ONAY)) {
      paylasimOnayi = /evet/i.test(s.slice(ONAY.length));
      continue;
    }
    if (s.startsWith(ADRES)) continue;
    satirlar.push(s);
  }
  return { ihtiyac: tekSatir(satirlar.join(" · ")), paylasimOnayi };
}

/** "0532 123 45 67", "+90 532…", "532…" → "05321234567"; geçersizse null. */
export function telefonNormallestir(deger: string): string | null {
  let rakam = deger.replace(/\D/g, "");
  if (rakam.startsWith("90") && rakam.length === 12) rakam = rakam.slice(2);
  if (rakam.length === 10 && rakam.startsWith("5")) rakam = `0${rakam}`;
  return /^05\d{9}$/.test(rakam) ? rakam : null;
}

/** "05321234567" → "0532 123 45 67" (yazarken de kademeli biçimler). */
export function telefonBicimle(deger: string): string {
  let r = deger.replace(/\D/g, "");
  if (r.startsWith("90")) r = r.slice(2);
  if (r && !r.startsWith("0")) r = `0${r}`;
  r = r.slice(0, 11);
  return [r.slice(0, 4), r.slice(4, 7), r.slice(7, 9), r.slice(9, 11)].filter(Boolean).join(" ");
}
