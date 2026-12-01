"use client";

import { useState, type ReactNode } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faChevronDown, faPen } from "@fortawesome/free-solid-svg-icons";
import { Dugme } from "@/components/admin/ortak";
import { ONERILEN } from "@/components/admin/dm/parcalar";
import type { AyarKaydet, Ayarlar, Kampanya, Kisi } from "@/components/admin/dm/tipler";
import type { Sekme } from "@/components/admin/dm/DmAsistaniEkrani";
import type { SohbetFiltresi } from "@/components/admin/dm/SohbetlerSekmesi";

function Kutu({ baslik, children, sag }: { baslik: string; children: ReactNode; sag?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-gray-900">{baslik}</h2>
        {sag}
      </div>
      {children}
    </section>
  );
}

function SalterSatiri({
  baslik,
  aciklama,
  acik,
  degistir,
}: {
  baslik: string;
  aciklama: string;
  acik: boolean;
  degistir: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-gray-800">{baslik}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-gray-500">{aciklama}</p>
      </div>
      <Dugme acik={acik} degistir={degistir} etiket={baslik} />
    </div>
  );
}

const ADIMLAR = [
  { baslik: "Mesaj gelir", metin: "Instagram DM, hikaye yanıtı veya yorum asistana ulaşır ve Mesajlar'a kaydedilir." },
  { baslik: "Yapay zeka cevaplar", metin: "Kişinin geçmişini, yayındaki hikayeyi ve kampanyaları bilerek, ayarlanan gecikmeyle doğal bir cevap yazar." },
  { baslik: "Emin değilse size bırakır", metin: "Dekont, karmaşık veya tepkili mesajlarda cevap vermez; kişi \"Sizi bekliyor\" olarak işaretlenir." },
  { baslik: "Siz yazarsanız susar", metin: "Instagram'dan veya buradan siz cevap verirseniz bot o kişi için durur ve cevabınızı öğrenir." },
];

export default function OzetSekmesi({
  ayar,
  kisiler,
  kampanyalar,
  hafizaSayisi,
  ayarKaydet,
  sekmeAc,
}: {
  ayar: Ayarlar;
  kisiler: Kisi[];
  kampanyalar: Kampanya[];
  hafizaSayisi: number;
  ayarKaydet: AyarKaydet;
  sekmeAc: (s: Sekme, filtre?: SohbetFiltresi) => void;
}) {
  const [nasilAcik, setNasilAcik] = useState(false);
  const bekleyen = kisiler.filter((k) => k.insan_bekliyor).length;
  const bagisci = kisiler.filter((k) => k.kategori === "bagisci").length;
  const yardim = kisiler.filter((k) => k.kategori === "yardim_isteyen").length;
  const aktifKampanya = kampanyalar.find((k) => k.id === ayar.aktif_kampanya_id);
  const modelAdi = ONERILEN.find((m) => m.id === ayar.model)?.ad ?? ayar.model;

  const istatistikler: { etiket: string; deger: number; renk: string; tikla: () => void }[] = [
    { etiket: "Sizi bekleyen", deger: bekleyen, renk: bekleyen ? "text-amber-600" : "text-gray-900", tikla: () => sekmeAc("mesajlar", "bekleyen") },
    { etiket: "Toplam kişi", deger: kisiler.length, renk: "text-gray-900", tikla: () => sekmeAc("mesajlar", "tumu") },
    { etiket: "Bağışçı", deger: bagisci, renk: "text-rose-600", tikla: () => sekmeAc("mesajlar", "bagisci") },
    { etiket: "Yardım isteyen", deger: yardim, renk: "text-sky-600", tikla: () => sekmeAc("mesajlar", "yardim") },
  ];

  return (
    <div className="space-y-4">
      {/* Durum */}
      <section
        className={`rounded-2xl p-5 text-white ${ayar.aktif ? "bg-gradient-to-br from-emerald-500 to-teal-600" : "bg-gradient-to-br from-gray-500 to-gray-700"}`}
      >
        <p className="text-xs font-medium uppercase tracking-wide text-white/80">Durum</p>
        <p className="mt-1 text-xl font-bold">{ayar.aktif ? "Asistan çalışıyor" : "Asistan durduruldu"}</p>
        <p className="mt-1 text-sm text-white/90">
          {ayar.aktif
            ? `Gelen mesajlara ${ayar.gecikme_saniye} sn sonra ${modelAdi} ile cevap veriliyor.`
            : "Mesajlar kaydediliyor ama kimseye otomatik cevap gitmiyor."}
        </p>
        <button
          type="button"
          onClick={() => void ayarKaydet({ aktif: !ayar.aktif }, ayar.aktif ? "Asistan durduruldu." : "Asistan başlatıldı.")}
          className="ui-focus mt-4 inline-flex h-10 items-center rounded-xl bg-white px-4 text-sm font-semibold text-gray-800 shadow-sm hover:bg-white/90"
        >
          {ayar.aktif ? "⏸ Asistanı durdur" : "▶ Asistanı başlat"}
        </button>
      </section>

      {/* Sayılar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {istatistikler.map((i) => (
          <button
            key={i.etiket}
            type="button"
            onClick={i.tikla}
            className="ui-focus rounded-2xl border border-gray-200 bg-white p-4 text-left transition-colors hover:border-orange-200 hover:bg-orange-50/40"
          >
            <span className={`block text-2xl font-bold ${i.renk}`}>{i.deger}</span>
            <span className="mt-0.5 block text-xs text-gray-500">{i.etiket}</span>
          </button>
        ))}
      </div>

      {bekleyen > 0 && (
        <button
          type="button"
          onClick={() => sekmeAc("mesajlar", "bekleyen")}
          className="ui-focus flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left"
        >
          <span className="text-sm text-amber-800">
            <b>{bekleyen} kişi</b> cevabınızı bekliyor. Yapay zeka bu mesajlardan emin olamadı.
          </span>
          <span className="shrink-0 text-sm font-semibold text-amber-700">Göster →</span>
        </button>
      )}

      {/* Otomatik cevaplar */}
      <Kutu baslik="Otomatik cevaplar">
        <div className="divide-y divide-gray-100">
          <SalterSatiri
            baslik="DM ve hikaye yanıtları"
            aciklama="Instagram'dan gelen özel mesajlara ve hikaye yanıtlarına otomatik cevap verilir."
            acik={ayar.aktif}
            degistir={(v) => void ayarKaydet({ aktif: v }, v ? "Asistan başlatıldı." : "Asistan durduruldu.")}
          />
          <SalterSatiri
            baslik="Gönderi yorumları"
            aciklama="Gönderilere gelen yorumlara kısa ve herkese açık bir cevap yazılır. IBAN yazılmaz, kişi DM'e yönlendirilir."
            acik={ayar.yorum_cevapla_aktif}
            degistir={(v) => void ayarKaydet({ yorum_cevapla_aktif: v }, v ? "Yorum cevapları açıldı." : "Yorum cevapları kapatıldı.")}
          />
          <SalterSatiri
            baslik="Kalp ve işaretleri bağış isteği say"
            aciklama={'Takipçi sadece ❤️, 🙌, "ben" veya "+" yazarsa teşekkür edilip bağış linki ve IBAN gönderilir.'}
            acik={ayar.hikaye_isaret_modu}
            degistir={(v) => void ayarKaydet({ hikaye_isaret_modu: v }, v ? "İşaret algılama açıldı." : "İşaret algılama kapatıldı.")}
          />
          <SalterSatiri
            baslik="Elden yardım için şehirdeki aileyi öner"
            aciklama="Eşya veya elden yardım vermek isteyen kişiye, şehrindeki aktif yardım başvurularından en fazla 2 ailenin adı, ilçesi ve telefonu verilir (kişi başına toplam 4 aile, yorumlarda asla)."
            acik={ayar.yardim_eslestirme_aktif}
            degistir={(v) => void ayarKaydet({ yardim_eslestirme_aktif: v }, v ? "Şehir eşleştirme açıldı." : "Şehir eşleştirme kapatıldı.")}
          />
        </div>
      </Kutu>

      {/* Yayındaki hikaye */}
      <Kutu
        baslik="Yayındaki hikaye"
        sag={
          <button type="button" onClick={() => sekmeAc("hikaye")} className="text-xs font-semibold text-orange-600 hover:text-orange-700">
            <FontAwesomeIcon icon={faPen} className="mr-1" /> Düzenle
          </button>
        }
      >
        <p className="text-sm leading-relaxed text-gray-700">
          {ayar.aktif_hikaye_konusu || <span className="text-gray-400">Henüz girilmedi. Asistan hikayeye gelen yanıtları daha iyi anlasın diye ekleyin.</span>}
        </p>
        <p className="mt-2 text-xs text-gray-500">
          Yeni bağışçılar şu kampanyaya ekleniyor: <b className="text-gray-700">{aktifKampanya?.baslik ?? "seçilmedi"}</b>
        </p>
      </Kutu>

      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" onClick={() => sekmeAc("kampanyalar")} className="ui-focus rounded-2xl border border-gray-200 bg-white p-4 text-left hover:bg-gray-50">
          <span className="block text-sm font-semibold text-gray-800">🎁 {kampanyalar.length} kampanya</span>
          <span className="mt-0.5 block text-xs text-gray-500">Yardım ulaşınca fotoğrafları bağışçılara gönderin</span>
        </button>
        <button type="button" onClick={() => sekmeAc("ayarlar")} className="ui-focus rounded-2xl border border-gray-200 bg-white p-4 text-left hover:bg-gray-50">
          <span className="block text-sm font-semibold text-gray-800">🧠 {hafizaSayisi} öğrenilmiş cevap</span>
          <span className="mt-0.5 block text-xs text-gray-500">Asistanın sizden öğrendikleri</span>
        </button>
      </div>

      {/* Nasıl çalışır */}
      <section className="rounded-2xl border border-gray-200 bg-white">
        <button type="button" onClick={() => setNasilAcik((a) => !a)} aria-expanded={nasilAcik} className="ui-focus flex w-full items-center justify-between gap-2 p-4 text-left sm:px-5">
          <span className="text-sm font-bold text-gray-900">Asistan nasıl çalışır?</span>
          <FontAwesomeIcon icon={faChevronDown} className={`text-xs text-gray-400 transition-transform ${nasilAcik ? "rotate-180" : ""}`} />
        </button>
        {nasilAcik && (
          <ol className="space-y-3 border-t border-gray-100 p-4 sm:px-5">
            {ADIMLAR.map((a, i) => (
              <li key={a.baslik} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-100 text-xs font-bold text-orange-700">{i + 1}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-gray-800">{a.baslik}</span>
                  <span className="block text-xs leading-relaxed text-gray-500">{a.metin}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
