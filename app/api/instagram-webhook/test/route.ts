import { NextResponse } from "next/server";
import { govdeOku, hata, yoneticiDogrula } from "@/lib/server/adminYetki";
import { ayarlariOku, kampanyalariOku } from "@/lib/dmStorage";
import { bagisGonderisiVar, cevapUret, ibanParcala, isaretMi, sohbetiTemizle } from "@/lib/dmBeyin";
import { yardimBaglamiHazirla } from "@/lib/dmYardimEslestirme";

export const maxDuration = 60;

/**
 * Admin panelindeki Canlı Simülasyon Test Sohbeti (yalnızca yöneticiler).
 * Gövde: `{ mesaj, history: [{ role, content }], tur?: 'dm' | 'hikaye_yaniti' | 'yorum' }`
 * Instagram'a hiçbir şey gönderilmez ve CRM'e kayıt yazılmaz.
 */
export async function POST(req: Request) {
  const yetki = await yoneticiDogrula(req);
  if (yetki instanceof NextResponse) return yetki;

  const govde = await govdeOku(req);
  const mesaj = typeof govde?.mesaj === "string" ? govde.mesaj.trim().slice(0, 2000) : "";
  if (!mesaj) return hata("Mesaj boş olamaz.", 400);
  const tur = govde?.tur === "hikaye_yaniti" || govde?.tur === "yorum" ? govde.tur : "dm";

  const [ayar, kampanyalar] = await Promise.all([ayarlariOku(), kampanyalariOku()]);
  const isaret = ayar.hikaye_isaret_modu && bagisGonderisiVar(kampanyalar) && isaretMi(mesaj);
  const onEk = tur === "hikaye_yaniti" ? "[Hikayeye yanıt] " : tur === "yorum" ? "[Gönderiye yorum] " : "";

  try {
    const sohbet = [
      ...(tur === "yorum" ? [] : sohbetiTemizle(govde?.history)),
      { role: "user" as const, content: `${onEk}${mesaj}` },
    ];
    // Test sohbetinde de şehir eşleştirme çalışır (yalnızca yönetici görür, Instagram'a gitmez).
    const yardim =
      ayar.yardim_eslestirme_aktif && tur !== "yorum"
        ? await yardimBaglamiHazirla(sohbet.filter((m) => m.role === "user").map((m) => m.content))
        : { metin: "", aileler: [] };
    const karar = await cevapUret(ayar, sohbet, { kisi: null, tur, isaret, kampanyalar, yardimBaglami: yardim.metin });
    return NextResponse.json({
      cevap: karar.cevap,
      // Takipçiye ayrı mesajlar olarak gidecek parçalar (IBAN paylaşılıyorsa bölünür).
      parcalar: karar.devret || tur === "yorum" ? [karar.cevap] : ibanParcala(karar.cevap),
      insana_devret: karar.devret,
      isaret,
      kategori: karar.kategori,
      kampanya: kampanyalar.find((k) => k.id === karar.kampanya_id)?.baslik ?? null,
      ozet: karar.ozet,
      model: ayar.model,
    });
  } catch (err) {
    console.error("DM test cevabı üretilemedi:", err);
    return hata(err instanceof Error ? err.message : "Cevap üretilemedi.", 502);
  }
}
