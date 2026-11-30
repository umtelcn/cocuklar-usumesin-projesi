import { NextResponse } from "next/server";
import { govdeOku, hata, yoneticiDogrula } from "@/lib/server/adminYetki";

/**
 * Yönetici için imzalı yükleme adresi üretir. Dosya tarayıcıdan doğrudan
 * Storage'a gider (büyük videolar sunucu gövde sınırına takılmaz), ancak
 * adres yalnızca doğrulanmış yöneticiye ve izin verilen uzantılara verilir.
 */
const IZINLER: Record<string, { bucket: string; klasor: string; uzantilar: string[] }> = {
  hikayeler: {
    bucket: "hikayeler",
    klasor: "gonderiler",
    uzantilar: ["jpg", "jpeg", "png", "webp", "mp4", "mov"],
  },
  "urun-gorselleri": {
    bucket: "urun-gorselleri",
    klasor: "urunler",
    uzantilar: ["jpg", "jpeg", "png", "webp"],
  },
  // DM Asistanı teslimat fotoğrafları: Instagram'ın URL'den çekebilmesi için
  // herkese açık bucket'ta, yalnızca Instagram'ın kabul ettiği formatlarda.
  "dm-teslimat": {
    bucket: "hikayeler",
    klasor: "dm-teslimat",
    uzantilar: ["jpg", "jpeg", "png"],
  },
};

export async function POST(req: Request) {
  const yetki = await yoneticiDogrula(req);
  if (yetki instanceof NextResponse) return yetki;

  const govde = await govdeOku(req);
  if (!govde) return hata("Geçersiz istek.", 400);

  const hedef = typeof govde.bucket === "string" ? govde.bucket : "";
  const izin = Object.hasOwn(IZINLER, hedef) ? IZINLER[hedef] : undefined;
  if (!izin) return hata("Bu klasöre yükleme yapılamaz.", 400);

  const dosyaAdi = typeof govde.dosyaAdi === "string" ? govde.dosyaAdi : "";
  const uzanti = (dosyaAdi.split(".").pop() || "").toLowerCase();
  if (!izin.uzantilar.includes(uzanti)) {
    return hata(
      `Desteklenmeyen dosya türü. İzin verilenler: ${izin.uzantilar.join(", ")}`,
      400
    );
  }

  const yol = `${izin.klasor}/${Date.now()}-${crypto.randomUUID()}.${uzanti}`;
  const { data, error } = await yetki.admin.storage
    .from(izin.bucket)
    .createSignedUploadUrl(yol);
  if (error || !data) {
    console.error("İmzalı yükleme adresi üretilemedi:", error);
    return hata("Yükleme başlatılamadı.", 500);
  }

  const {
    data: { publicUrl },
  } = yetki.admin.storage.from(izin.bucket).getPublicUrl(data.path);

  return NextResponse.json({ path: data.path, token: data.token, publicUrl, bucket: izin.bucket });
}
