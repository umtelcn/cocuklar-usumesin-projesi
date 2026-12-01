import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { govdeOku, hata, yoneticiDogrula } from "@/lib/server/adminYetki";
import {
  ayarlariKaydet,
  ayarlariOku,
  hafizadanSil,
  hafizaOku,
  hafizayaEkle,
  kampanyalariOku,
  kisileriOku,
  maskele,
  type DmAyarlar,
} from "@/lib/dmStorage";

const GIZLI_ALANLAR = ["openrouter_api_key", "instagram_access_token", "manychat_api_key"] as const;

function istemciyeHazirla(ayar: DmAyarlar) {
  return {
    ...ayar,
    openrouter_api_key: maskele(ayar.openrouter_api_key),
    instagram_access_token: maskele(ayar.instagram_access_token),
    manychat_api_key: maskele(ayar.manychat_api_key),
    env_openrouter: Boolean(process.env.OPENROUTER_API_KEY),
    env_instagram: Boolean(process.env.INSTAGRAM_ACCESS_TOKEN),
    env_manychat: Boolean(process.env.MANYCHAT_API_KEY),
  };
}

const yeniGizliAnahtar = () => randomBytes(18).toString("base64url");

/**
 * Panelden gelen anahtar değerini temizler. Maske (••••abcd) olduğu gibi
 * geri geldiyse veya yeni anahtar maskenin arkasına yapıştırıldıysa maske
 * atılır, kalan "•" karakterleri silinir. Boş sonuç = değişiklik yok (mevcut
 * anahtar korunur; silmek için `anahtar_sil` işlemi kullanılır).
 */
function anahtarTemizle(deger: unknown, mevcut: string): string {
  if (typeof deger !== "string") return "";
  let temiz = deger.trim();
  const maske = maskele(mevcut);
  if (maske && temiz.startsWith(maske)) temiz = temiz.slice(maske.length);
  temiz = temiz.replace(/•/g, "").replace(/\s+/g, "");
  return temiz.slice(0, 2000);
}

export async function GET(req: Request) {
  const yetki = await yoneticiDogrula(req);
  if (yetki instanceof NextResponse) return yetki;

  let ayarlar = await ayarlariOku();
  // ManyChat ucunu korumak için gizli anahtar ilk açılışta otomatik üretilir.
  if (!ayarlar.manychat_gizli_anahtar && !process.env.MANYCHAT_WEBHOOK_TOKEN) {
    ayarlar = await ayarlariKaydet({ manychat_gizli_anahtar: yeniGizliAnahtar() }).catch(() => ayarlar);
  }
  const [hafiza, kampanyalar, kisiler] = await Promise.all([hafizaOku(), kampanyalariOku(), kisileriOku()]);
  return NextResponse.json({ ayarlar: istemciyeHazirla(ayarlar), hafiza, kampanyalar, kisiler });
}

export async function POST(req: Request) {
  const yetki = await yoneticiDogrula(req);
  if (yetki instanceof NextResponse) return yetki;

  const govde = await govdeOku(req);
  if (!govde) return hata("Geçersiz istek.", 400);

  try {
    if (govde.islem === "hafiza_ekle") {
      const soru = typeof govde.soru === "string" ? govde.soru : "";
      const cevap = typeof govde.dogru_cevap === "string" ? govde.dogru_cevap : "";
      if (!soru.trim() || !cevap.trim()) return hata("Soru ve doğru cevap boş olamaz.", 400);
      const hafiza = await hafizayaEkle(soru, cevap, "panel_ogreti");
      return NextResponse.json({ success: true, hafiza });
    }
    if (govde.islem === "hafiza_sil") {
      if (typeof govde.id !== "string" || !govde.id) return hata("Geçersiz kayıt.", 400);
      const hafiza = await hafizadanSil(govde.id);
      return NextResponse.json({ success: true, hafiza });
    }
    if (govde.islem === "anahtar_sil") {
      const alan = GIZLI_ALANLAR.find((a) => a === govde.alan);
      if (!alan) return hata("Geçersiz anahtar.", 400);
      const kayitli = await ayarlariKaydet({ [alan]: "" });
      return NextResponse.json({ success: true, ayarlar: istemciyeHazirla(kayitli) });
    }
    if (govde.islem === "manychat_anahtar_yenile") {
      const kayitli = await ayarlariKaydet({ manychat_gizli_anahtar: yeniGizliAnahtar() });
      return NextResponse.json({ success: true, ayarlar: istemciyeHazirla(kayitli) });
    }

    const yeni: Partial<DmAyarlar> = {};
    for (const alan of ["aktif", "yorum_cevapla_aktif", "hikaye_isaret_modu", "yardim_eslestirme_aktif"] as const) {
      if (typeof govde[alan] === "boolean") yeni[alan] = govde[alan] as boolean;
    }
    if (typeof govde.model === "string" && /^[\w.\-/:]{1,120}$/.test(govde.model.trim())) {
      yeni.model = govde.model.trim();
    }
    if (govde.gecikme_saniye !== undefined) yeni.gecikme_saniye = Number(govde.gecikme_saniye);
    if (typeof govde.aktif_hikaye_konusu === "string") {
      yeni.aktif_hikaye_konusu = govde.aktif_hikaye_konusu.slice(0, 3000);
    }
    if (typeof govde.aktif_kampanya_id === "string") {
      yeni.aktif_kampanya_id = govde.aktif_kampanya_id.trim().slice(0, 64);
    }
    if (typeof govde.sistem_talimati === "string") yeni.sistem_talimati = govde.sistem_talimati.slice(0, 10000);
    if (typeof govde.instagram_verify_token === "string") {
      yeni.instagram_verify_token = govde.instagram_verify_token.trim().slice(0, 200);
    }
    const mevcut = await ayarlariOku();
    for (const alan of GIZLI_ALANLAR) {
      const temiz = anahtarTemizle(govde[alan], mevcut[alan]);
      if (temiz) yeni[alan] = temiz;
    }

    const kayitli = await ayarlariKaydet(yeni);
    return NextResponse.json({ success: true, ayarlar: istemciyeHazirla(kayitli) });
  } catch (err) {
    console.error("DM ayarları kaydedilemedi:", err);
    return hata(err instanceof Error ? err.message : "Ayarlar kaydedilemedi.", 500);
  }
}
