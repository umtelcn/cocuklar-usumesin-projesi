import { NextResponse } from "next/server";
import { govdeOku, hata, yoneticiDogrula } from "@/lib/server/adminYetki";
import {
  ayarlariOku,
  hafizaOku,
  kampanyadanBagisciCikar,
  kampanyayaBagisciEkle,
  kisiGetir,
  kisiGuncelle,
  kisiIdTemizle,
  kisileriOku,
  kisiSil,
  mesajEkle,
  mesajlariOku,
  type KisiKategori,
} from "@/lib/dmStorage";
import { metinGonder } from "@/lib/dmGonderim";
import { yoneticiCevabiniOgren } from "@/lib/dmBeyin";

export const maxDuration = 60;

/** `?id=` verilirse kişinin tüm konuşması, yoksa kişi listesi. */
export async function GET(req: Request) {
  const yetki = await yoneticiDogrula(req);
  if (yetki instanceof NextResponse) return yetki;

  const idHam = new URL(req.url).searchParams.get("id");
  if (!idHam) return NextResponse.json({ kisiler: await kisileriOku() });

  const id = kisiIdTemizle(idHam);
  if (!id) return hata("Geçersiz kişi.", 400);
  const [kisi, mesajlar] = await Promise.all([kisiGetir(id), mesajlariOku(id)]);
  if (!kisi) return hata("Kişi bulunamadı.", 404);
  return NextResponse.json({ kisi, mesajlar });
}

const KATEGORILER: KisiKategori[] = ["bagisci", "yardim_isteyen", "genel"];

export async function POST(req: Request) {
  const yetki = await yoneticiDogrula(req);
  if (yetki instanceof NextResponse) return yetki;

  const govde = await govdeOku(req);
  const id = kisiIdTemizle(govde?.id);
  if (!govde || !id) return hata("Geçersiz istek.", 400);

  try {
    switch (govde.islem) {
      case "bot_durumu": {
        if (typeof govde.durduruldu !== "boolean") return hata("Geçersiz durum.", 400);
        const kisi = await kisiGuncelle(id, { bot_durduruldu: govde.durduruldu });
        return NextResponse.json({ kisi });
      }
      case "insan_tamam": {
        const kisi = await kisiGuncelle(id, { insan_bekliyor: false });
        return NextResponse.json({ kisi });
      }
      case "kategori": {
        const kategori = govde.kategori as KisiKategori;
        if (!KATEGORILER.includes(kategori)) return hata("Geçersiz kategori.", 400);
        const kisi = await kisiGuncelle(id, { kategori });
        return NextResponse.json({ kisi });
      }
      case "ozet": {
        const ozet = typeof govde.ozet_hafiza === "string" ? govde.ozet_hafiza : "";
        const adSoyad = typeof govde.ad_soyad === "string" ? govde.ad_soyad : undefined;
        const kisi = await kisiGuncelle(id, { ozet_hafiza: ozet, ...(adSoyad !== undefined ? { ad_soyad: adSoyad } : {}) });
        return NextResponse.json({ kisi });
      }
      case "kampanyaya_ekle":
      case "kampanyadan_cikar": {
        const kampanyaId = kisiIdTemizle(govde.kampanya_id);
        if (!kampanyaId) return hata("Geçersiz kampanya.", 400);
        if (govde.islem === "kampanyaya_ekle") {
          await kampanyayaBagisciEkle(kampanyaId, id);
          await kisiGuncelle(id, { kategori: "bagisci" });
        } else {
          await kampanyadanBagisciCikar(kampanyaId, id);
        }
        return NextResponse.json({ kisi: await kisiGetir(id) });
      }
      case "mesaj_gonder": {
        const metin = typeof govde.mesaj === "string" ? govde.mesaj.trim().slice(0, 2000) : "";
        if (!metin) return hata("Mesaj boş olamaz.", 400);
        const kisi = await kisiGetir(id);
        if (!kisi) return hata("Kişi bulunamadı.", 404);
        const onceki = await mesajlariOku(id);
        const mid = await metinGonder(await ayarlariOku(), kisi.kanal, id, metin, { yoneticiGonderimi: true });
        // Cevap takipçiye gitti: "sizi bekliyor" işareti kalkar. Bot açık kalır;
        // kişi bazında durdurmak için sohbetin üstündeki Bot düğmesi kullanılır.
        const [mesaj] = await mesajEkle(
          id,
          { yon: "admin_giden", mesaj: metin, tur: "dm", mid, durum: "gonderildi", not: "Panelden gönderildi" },
          { insan_bekliyor: false }
        );
        // İstenirse asistan bu cevabı, kişinin son sorusuyla birlikte öğrenir.
        const ogrenildi = govde.ogren === true ? await yoneticiCevabiniOgren(onceki, metin, "panel_ogreti", 24 * 30) : false;
        return NextResponse.json({ mesaj, kisi: await kisiGetir(id), ogrenildi, hafiza: ogrenildi ? await hafizaOku() : undefined });
      }
      case "sil": {
        await kisiSil(id);
        return NextResponse.json({ success: true });
      }
      default:
        return hata("Bilinmeyen işlem.", 400);
    }
  } catch (err) {
    console.error("DM kişi işlemi başarısız:", err);
    return hata(err instanceof Error ? err.message : "İşlem başarısız.", 500);
  }
}
