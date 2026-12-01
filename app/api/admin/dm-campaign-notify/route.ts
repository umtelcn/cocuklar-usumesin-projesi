import { NextResponse } from "next/server";
import { govdeOku, hata, yoneticiDogrula } from "@/lib/server/adminYetki";
import {
  ayarlariOku,
  kampanyalariDegistir,
  kampanyalariOku,
  kisiGetir,
  kisiIdTemizle,
  mesajEkle,
  mesajlariOku,
  type DmMesaj,
} from "@/lib/dmStorage";
import { gorselGonder, metinGonder } from "@/lib/dmGonderim";
import { tesekkurMesajiUret } from "@/lib/dmBeyin";

export const maxDuration = 300;

/** Tek istekte işlenen bağışçı sayısı; panel kalan bitene kadar tekrar çağırır. */
const PARTI = 4;

type Sonuc = { kisi_id: string; username: string; basarili: boolean; mesaj?: string; hata?: string };

/**
 * Kampanya bağışçılarına kişiselleştirilmiş teşekkür + teslimat fotoğrafları gönderir.
 * Gövde: `{ kampanya_id, atla?: string[], onizleme?: boolean }`
 * - `atla`: bu turda hata alan kişiler (sonsuz döngüyü önler).
 * - `onizleme`: hiçbir şey göndermeden ilk bağışçı için örnek mesaj üretir.
 */
export async function POST(req: Request) {
  const yetki = await yoneticiDogrula(req);
  if (yetki instanceof NextResponse) return yetki;

  const govde = await govdeOku(req);
  const kampanyaId = kisiIdTemizle(govde?.kampanya_id);
  if (!govde || !kampanyaId) return hata("Geçersiz kampanya.", 400);
  const atla = new Set(
    Array.isArray(govde.atla) ? govde.atla.filter((x): x is string => typeof x === "string") : []
  );

  const [ayar, kampanyalar] = await Promise.all([ayarlariOku(), kampanyalariOku()]);
  const kampanya = kampanyalar.find((k) => k.id === kampanyaId);
  if (!kampanya) return hata("Kampanya bulunamadı.", 404);
  if (kampanya.teslimat_gorselleri.length === 0 && !govde.onizleme) {
    return hata("Önce teslimat fotoğraflarını yükleyin.", 400);
  }

  const bekleyenler = kampanya.bagisci_id_listesi.filter(
    (id) => !kampanya.tesekkur_gonderilenler.includes(id) && !atla.has(id)
  );

  if (govde.onizleme) {
    const ilk = kampanya.bagisci_id_listesi[0];
    const kisi = ilk ? await kisiGetir(ilk) : null;
    const mesaj = await tesekkurMesajiUret(ayar, kisi, kampanya, ilk ? await mesajlariOku(ilk) : []);
    return NextResponse.json({ onizleme: mesaj, kisi: kisi?.username || kisi?.ad_soyad || ilk || null });
  }

  const sonuclar: Sonuc[] = [];
  const basarililar: string[] = [];

  for (const kisiId of bekleyenler.slice(0, PARTI)) {
    const kisi = await kisiGetir(kisiId);
    const kanal = kisi?.kanal ?? "instagram";
    const ad = kisi?.username ? `@${kisi.username}` : kisi?.ad_soyad || kisiId;
    const kayitlar: Omit<DmMesaj, "id" | "tarih" | "kisi_id">[] = [];
    try {
      const mesajlar = await mesajlariOku(kisiId);
      const metin = await tesekkurMesajiUret(ayar, kisi, kampanya, mesajlar);
      const mid = await metinGonder(ayar, kanal, kisiId, metin, { yoneticiGonderimi: true });
      kayitlar.push({ yon: "admin_giden", mesaj: metin, tur: "kampanya_tesekkur", mid, durum: "gonderildi", gorsel_url: null, kampanya_id: kampanya.id, not: "Kampanya teşekkürü" });
      for (const url of kampanya.teslimat_gorselleri) {
        const gorselMid = await gorselGonder(ayar, kanal, kisiId, url, { yoneticiGonderimi: true });
        kayitlar.push({ yon: "admin_giden", mesaj: "", tur: "kampanya_tesekkur", mid: gorselMid, durum: "gonderildi", gorsel_url: url, kampanya_id: kampanya.id });
      }
      basarililar.push(kisiId);
      sonuclar.push({ kisi_id: kisiId, username: ad, basarili: true, mesaj: metin });
    } catch (err) {
      const not = err instanceof Error ? err.message.slice(0, 300) : "Bilinmeyen hata";
      console.error(`Kampanya teşekkürü gönderilemedi (${kisiId}):`, err);
      sonuclar.push({ kisi_id: kisiId, username: ad, basarili: false, hata: not });
    }
    // Gerçekten gönderilen her şey konuşma geçmişine yazılır. Kampanya mesajları
    // botu durdurmaz; kişi cevap yazarsa AI kaldığı yerden devam eder.
    if (kayitlar.length) {
      await mesajEkle(kisiId, kayitlar).catch((err) => console.error("Kampanya mesajları kaydedilemedi:", err));
    }
  }

  let guncel = kampanya;
  if (basarililar.length) {
    const liste = await kampanyalariDegistir((l) =>
      l.map((k) =>
        k.id === kampanya.id
          ? { ...k, tesekkur_gonderilenler: [...k.tesekkur_gonderilenler, ...basarililar] }
          : k
      )
    );
    guncel = liste.find((k) => k.id === kampanya.id) ?? kampanya;
  }

  const hataAlanlar = sonuclar.filter((s) => !s.basarili).map((s) => s.kisi_id);
  const kalan = guncel.bagisci_id_listesi.filter(
    (id) => !guncel.tesekkur_gonderilenler.includes(id) && !atla.has(id) && !hataAlanlar.includes(id)
  ).length;

  return NextResponse.json({ sonuclar, kalan, kampanya: guncel });
}
