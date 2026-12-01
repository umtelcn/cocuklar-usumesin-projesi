import { NextResponse } from "next/server";
import { govdeOku, hata, yoneticiDogrula } from "@/lib/server/adminYetki";
import {
  kampanyadanBagisciCikar,
  kampanyalariDegistir,
  kampanyalariOku,
  kampanyayaBagisciEkle,
  kisiIdTemizle,
  yeniKampanyaId,
  type DmKampanya,
} from "@/lib/dmStorage";

/** Hikaye / gönderi kayıtları (depolama adı geçmişten ötürü "kampanya"). */
export async function GET(req: Request) {
  const yetki = await yoneticiDogrula(req);
  if (yetki instanceof NextResponse) return yetki;
  return NextResponse.json({ kampanyalar: await kampanyalariOku() });
}

/** Panelden düzenlenebilen alanlar. */
function alanlar(govde: Record<string, unknown>): Partial<DmKampanya> {
  const y: Partial<DmKampanya> = {};
  for (const alan of ["baslik", "aciklama", "cocuk_bilgisi", "ozel_talimat", "tesekkur_mesaji_sablonu"] as const) {
    const deger = govde[alan];
    if (typeof deger === "string") y[alan] = deger;
  }
  if (govde.tur === "bilgi" || govde.tur === "bagis") y.tur = govde.tur;
  if (typeof govde.aktif === "boolean") y.aktif = govde.aktif;
  if (Array.isArray(govde.teslimat_gorselleri)) {
    y.teslimat_gorselleri = govde.teslimat_gorselleri.filter(
      (u): u is string => typeof u === "string" && /^https:\/\//.test(u)
    );
  }
  return y;
}

export async function POST(req: Request) {
  const yetki = await yoneticiDogrula(req);
  if (yetki instanceof NextResponse) return yetki;

  const govde = await govdeOku(req);
  if (!govde) return hata("Geçersiz istek.", 400);

  try {
    if (govde.islem === "ekle") {
      const baslik = typeof govde.baslik === "string" ? govde.baslik.trim() : "";
      if (!baslik) return hata("Gönderi başlığı zorunlu.", 400);
      const yeni: DmKampanya = {
        id: yeniKampanyaId(baslik),
        baslik,
        tur: "bilgi",
        aktif: true,
        aciklama: "",
        cocuk_bilgisi: "",
        ozel_talimat: "",
        teslimat_gorselleri: [],
        tesekkur_mesaji_sablonu: "",
        bagisci_id_listesi: [],
        tesekkur_gonderilenler: [],
        created_at: new Date().toISOString(),
        ...alanlar(govde),
      };
      const kampanyalar = await kampanyalariDegistir((l) => [yeni, ...l]);
      return NextResponse.json({ kampanyalar, eklenen: yeni.id });
    }

    const id = kisiIdTemizle(govde.id);
    if (!id) return hata("Geçersiz gönderi.", 400);

    if (govde.islem === "guncelle") {
      const yama = alanlar(govde);
      const kampanyalar = await kampanyalariDegistir((l) => l.map((k) => (k.id === id ? { ...k, ...yama } : k)));
      return NextResponse.json({ kampanyalar });
    }
    if (govde.islem === "sil") {
      const kampanyalar = await kampanyalariDegistir((l) => l.filter((k) => k.id !== id));
      return NextResponse.json({ kampanyalar });
    }
    if (govde.islem === "bagisci_ekle" || govde.islem === "bagisci_cikar") {
      const kisiId = kisiIdTemizle(govde.kisi_id);
      if (!kisiId) return hata("Geçersiz kişi.", 400);
      if (govde.islem === "bagisci_ekle") await kampanyayaBagisciEkle(id, kisiId);
      else await kampanyadanBagisciCikar(id, kisiId);
      return NextResponse.json({ kampanyalar: await kampanyalariOku() });
    }
    if (govde.islem === "gonderimi_sifirla") {
      const kampanyalar = await kampanyalariDegistir((l) =>
        l.map((k) => (k.id === id ? { ...k, tesekkur_gonderilenler: [] } : k))
      );
      return NextResponse.json({ kampanyalar });
    }
    return hata("Bilinmeyen işlem.", 400);
  } catch (err) {
    console.error("DM gönderi işlemi başarısız:", err);
    return hata(err instanceof Error ? err.message : "İşlem başarısız.", 500);
  }
}
