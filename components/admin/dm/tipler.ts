/** DM Asistanı panelinin istemci tarafı tipleri (sunucu: lib/dmStorage.ts). */

export type Ayarlar = {
  aktif: boolean;
  yorum_cevapla_aktif: boolean;
  model: string;
  gecikme_saniye: number;
  hikaye_isaret_modu: boolean;
  yardim_eslestirme_aktif: boolean;
  dekont_tesekkur: boolean;
  sistem_talimati: string;
  openrouter_api_key: string;
  instagram_access_token: string;
  instagram_verify_token: string;
  manychat_api_key: string;
  manychat_gizli_anahtar: string;
  env_openrouter?: boolean;
  env_instagram?: boolean;
  env_manychat?: boolean;
};

export type GonderiTuru = "bilgi" | "bagis";

/** Hikaye / gönderi (sunucuda DmKampanya). */
export type Gonderi = {
  id: string;
  baslik: string;
  tur: GonderiTuru;
  aktif: boolean;
  aciklama: string;
  cocuk_bilgisi: string;
  ozel_talimat: string;
  teslimat_gorselleri: string[];
  tesekkur_mesaji_sablonu: string;
  bagisci_id_listesi: string[];
  tesekkur_gonderilenler: string[];
  created_at: string;
};

export type Kategori = "bagisci" | "yardim_isteyen" | "genel";

export type Kisi = {
  id: string;
  kanal: "instagram" | "manychat" | "manychat_fb";
  username: string;
  ad_soyad: string;
  kategori: Kategori;
  ozet_hafiza: string;
  ilgili_kampanyalar: string[];
  paylasilan_talepler?: string[];
  bot_durduruldu: boolean;
  insan_bekliyor: boolean;
  son_mesaj_tarihi: string;
  son_mesaj: string;
  created_at: string;
};

export type Mesaj = {
  id: string;
  kisi_id: string;
  yon: "gelen" | "ai_giden" | "admin_giden";
  mesaj: string;
  gorsel_url: string | null;
  kampanya_id: string | null;
  tarih: string;
  tur: "dm" | "hikaye_yaniti" | "hikaye_paylasimi" | "yorum" | "tepki" | "ek" | "kampanya_tesekkur";
  mid?: string;
  durum?: "gonderildi" | "insana_devredildi" | "hata" | "bekliyor";
  not?: string;
};

export type Hafiza = {
  id: string;
  tarih: string;
  soru: string;
  dogru_cevap: string;
  kaynak: "instagram_admin" | "panel_ogreti";
};

export const KATEGORI_ROZETI: Record<Kategori, { etiket: string; sinif: string }> = {
  bagisci: { etiket: "🤍 Bağışçı", sinif: "bg-rose-50 text-rose-700 border-rose-100" },
  yardim_isteyen: { etiket: "🆘 Yardım İsteyen", sinif: "bg-sky-50 text-sky-700 border-sky-100" },
  genel: { etiket: "Genel", sinif: "bg-gray-50 text-gray-600 border-gray-200" },
};

export const TUR_ETIKETI: Partial<Record<Mesaj["tur"], string>> = {
  hikaye_yaniti: "📲 Hikaye yanıtı",
  hikaye_paylasimi: "📣 Hikayesinde paylaştı",
  yorum: "💬 Yorum",
  tepki: "Tepki",
  ek: "📎 Ek / dekont",
  kampanya_tesekkur: "Fotoğraflı teşekkür",
};

export const KANAL_ADI: Record<Kisi["kanal"], string> = {
  instagram: "Instagram",
  manychat: "Instagram · ManyChat",
  manychat_fb: "Messenger · ManyChat",
};

export function kisiAdi(k: Pick<Kisi, "username" | "ad_soyad" | "id">): string {
  return k.username ? `@${k.username}` : k.ad_soyad || `Kişi ${k.id.slice(-6)}`;
}

export type AyarKaydet = (yama: Partial<Ayarlar>, bildirim?: string) => Promise<boolean>;
