"use client";

import { useCallback, useEffect, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCommentDots, faPause, faPlay, faRotate, faSpinner } from "@fortawesome/free-solid-svg-icons";
import { adminIstek, hataMesaji } from "@/lib/adminApi";
import { BUTON, HataKutusu, ModulBasligi, Yukleniyor, useBildirim } from "@/components/admin/ortak";
import { ONERILEN } from "@/components/admin/dm/parcalar";
import SohbetlerSekmesi from "@/components/admin/dm/SohbetlerSekmesi";
import KampanyalarSekmesi from "@/components/admin/dm/KampanyalarSekmesi";
import HikayeSekmesi from "@/components/admin/dm/HikayeSekmesi";
import AyarlarSekmesi from "@/components/admin/dm/AyarlarSekmesi";
import type { AyarKaydet, Ayarlar, Hafiza, Kampanya, Kisi } from "@/components/admin/dm/tipler";

type Sekme = "sohbetler" | "kampanyalar" | "hikaye" | "ayarlar";

const SEKMELER: { id: Sekme; etiket: string }[] = [
  { id: "sohbetler", etiket: "💬 Canlı Sohbetler & Kişiler" },
  { id: "kampanyalar", etiket: "🎁 Çocuk Kampanyaları" },
  { id: "hikaye", etiket: "📲 Aktif Hikaye & Test" },
  { id: "ayarlar", etiket: "⚙️ Yapay Zeka & Bağlantılar" },
];

/** DM & Yorum Asistanı komuta merkezi. */
export default function DmAsistaniManager() {
  const bildir = useBildirim();
  const [ayar, setAyar] = useState<Ayarlar | null>(null);
  const [kampanyalar, setKampanyalar] = useState<Kampanya[]>([]);
  const [kisiler, setKisiler] = useState<Kisi[]>([]);
  const [hafiza, setHafiza] = useState<Hafiza[]>([]);
  const [hata, setHata] = useState<string | null>(null);
  const [sekme, setSekme] = useState<Sekme>("sohbetler");
  const [salterMesgul, setSalterMesgul] = useState(false);
  /** Alt sekmelerin yerel taslaklarını sunucudan gelen veriyle yenilemek için. */
  const [surum, setSurum] = useState(0);

  const [yenileme, setYenileme] = useState(0);
  const yukle = useCallback(() => setYenileme((n) => n + 1), []);

  // Açılışta ve "yenile" istendiğinde tüm veri çekilir; bileşen kapanırsa yanıt yok sayılır.
  useEffect(() => {
    let iptal = false;
    adminIstek<{ ayarlar: Ayarlar; hafiza: Hafiza[]; kampanyalar: Kampanya[]; kisiler: Kisi[] }>("dm-settings").then(
      (veri) => {
        if (iptal) return;
        setAyar(veri.ayarlar);
        setHafiza(veri.hafiza ?? []);
        setKampanyalar(veri.kampanyalar ?? []);
        setKisiler(veri.kisiler ?? []);
        setSurum((n) => n + 1);
        setHata(null);
      },
      (err) => {
        if (!iptal) setHata(hataMesaji(err));
      }
    );
    return () => {
      iptal = true;
    };
  }, [yenileme]);

  const kampanyalariYenile = useCallback(() => {
    adminIstek<{ kampanyalar: Kampanya[] }>("dm-kampanyalar").then(
      (v) => setKampanyalar(v.kampanyalar),
      () => {}
    );
  }, []);

  const ayarKaydet: AyarKaydet = async (yama, bildirim) => {
    try {
      const veri = await adminIstek<{ ayarlar: Ayarlar }>("dm-settings", { method: "POST", body: yama });
      setAyar(veri.ayarlar);
      bildir(bildirim ?? "Ayarlar kaydedildi.", "basari");
      return true;
    } catch (err) {
      bildir(hataMesaji(err), "hata");
      return false;
    }
  };

  const hafizayaKaydet = async (soru: string, cevap: string): Promise<boolean> => {
    try {
      const veri = await adminIstek<{ hafiza: Hafiza[] }>("dm-settings", {
        method: "POST",
        body: { islem: "hafiza_ekle", soru, dogru_cevap: cevap },
      });
      setHafiza(veri.hafiza);
      bildir("Hafızaya kaydedildi, benzer sorularda bu cevabı örnek alacak.", "basari");
      return true;
    } catch (err) {
      bildir(hataMesaji(err), "hata");
      return false;
    }
  };

  const ayarDegistir = async (yama: Partial<Ayarlar>, bildirim: string) => {
    setSalterMesgul(true);
    await ayarKaydet(yama, bildirim);
    setSalterMesgul(false);
  };

  if (hata) {
    return (
      <HataKutusu
        metin={hata}
        yenidenDene={() => {
          setHata(null);
          yukle();
        }}
      />
    );
  }
  if (!ayar) return <Yukleniyor />;

  const bekleyen = kisiler.filter((k) => k.insan_bekliyor).length;
  const durdurulan = kisiler.filter((k) => k.bot_durduruldu).length;
  const modelAdi = ONERILEN.find((m) => m.id === ayar.model)?.ad ?? ayar.model;

  return (
    <div className="min-w-0 space-y-3">
      <ModulBasligi
        ikon={faCommentDots}
        baslik="DM & Yorum Asistanı"
        aciklama="Instagram DM, hikaye yanıtı ve yorumlara yapay zeka · CRM · kampanya teşekkürleri"
        sag={
          <button type="button" onClick={yukle} aria-label="Yenile" className={BUTON.ikincil}>
            <FontAwesomeIcon icon={faRotate} />
          </button>
        }
      />

      {/* Ana şalter */}
      <section className={`donation-panel min-w-0 p-4 ${ayar.aktif ? "ring-2 ring-emerald-200" : "ring-2 ring-gray-200"}`}>
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-base font-bold text-gray-800">
              <span className={`inline-block h-3 w-3 shrink-0 rounded-full ${ayar.aktif ? "animate-pulse bg-emerald-500" : "bg-gray-400"}`} />
              {ayar.aktif ? "Asistan Çalışıyor" : "Asistan Durduruldu"}
            </p>
            <p className="mt-0.5 text-xs text-gray-500">
              {ayar.aktif ? "Gelen DM'ler ve hikaye yanıtları otomatik cevaplanıyor." : "Mesajlar kaydediliyor ama cevap verilmiyor."}
              {" · "}Model: <b>{modelAdi}</b> · Gecikme: {ayar.gecikme_saniye} sn
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
              <span className={`rounded-full border px-2 py-0.5 font-semibold ${ayar.yorum_cevapla_aktif ? "border-emerald-100 bg-emerald-50 text-emerald-700" : "border-gray-200 bg-gray-50 text-gray-500"}`}>
                💬 Yorumlar: {ayar.yorum_cevapla_aktif ? "Açık" : "Kapalı"}
              </span>
              <span className={`rounded-full border px-2 py-0.5 font-semibold ${ayar.hikaye_isaret_modu ? "border-rose-100 bg-rose-50 text-rose-700" : "border-gray-200 bg-gray-50 text-gray-500"}`}>
                ❤️ İşaret algılama: {ayar.hikaye_isaret_modu ? "Açık" : "Kapalı"}
              </span>
              {bekleyen > 0 && (
                <button type="button" onClick={() => setSekme("sohbetler")} className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-700">
                  ⚠️ {bekleyen} kişi yönetici bekliyor
                </button>
              )}
              {durdurulan > 0 && (
                <span className="rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-gray-600">⏸️ {durdurulan} kişide bot durduruldu</span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:items-end">
            <button
              type="button"
              disabled={salterMesgul}
              onClick={() => void ayarDegistir({ aktif: !ayar.aktif }, ayar.aktif ? "Asistan durduruldu." : "Asistan başlatıldı.")}
              className={`ui-focus inline-flex h-12 items-center justify-center gap-2 rounded-2xl px-6 text-sm font-bold text-white shadow-md transition-colors disabled:opacity-60 ${
                ayar.aktif ? "bg-gray-700 hover:bg-gray-800" : "bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700"
              }`}
            >
              <FontAwesomeIcon icon={salterMesgul ? faSpinner : ayar.aktif ? faPause : faPlay} spin={salterMesgul} />
              {ayar.aktif ? "⏸️ Asistanı Durdur" : "▶️ Asistanı Başlat"}
            </button>
            <button
              type="button"
              disabled={salterMesgul}
              onClick={() => void ayarDegistir({ yorum_cevapla_aktif: !ayar.yorum_cevapla_aktif }, ayar.yorum_cevapla_aktif ? "Yorum cevaplayıcı durduruldu." : "Yorum cevaplayıcı başlatıldı.")}
              className={BUTON.ikincil}
            >
              {ayar.yorum_cevapla_aktif ? "⏸️ Yorum Cevaplayıcıyı Durdur" : "▶️ Yorum Cevaplayıcıyı Başlat"}
            </button>
          </div>
        </div>
      </section>

      <nav className="flex min-w-0 gap-1.5 overflow-x-auto pb-1" aria-label="DM Asistanı bölümleri">
        {SEKMELER.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSekme(s.id)}
            aria-pressed={sekme === s.id}
            className={`ui-focus shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
              sekme === s.id ? "bg-gradient-to-r from-orange-500 to-red-500 text-white shadow-sm" : "border border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
            }`}
          >
            {s.etiket}
            {s.id === "sohbetler" && bekleyen > 0 && <span className="ml-1.5 rounded-full bg-amber-400 px-1.5 text-[10px] text-white">{bekleyen}</span>}
          </button>
        ))}
      </nav>

      {sekme === "sohbetler" && (
        <SohbetlerSekmesi kisiler={kisiler} setKisiler={setKisiler} kampanyalar={kampanyalar} hafizayaKaydet={hafizayaKaydet} kampanyalariYenile={kampanyalariYenile} />
      )}
      {sekme === "kampanyalar" && (
        <KampanyalarSekmesi kampanyalar={kampanyalar} setKampanyalar={setKampanyalar} kisiler={kisiler} ayar={ayar} ayarKaydet={ayarKaydet} />
      )}
      {sekme === "hikaye" && (
        <HikayeSekmesi key={surum} ayar={ayar} kampanyalar={kampanyalar} ayarKaydet={ayarKaydet} hafizayaKaydet={hafizayaKaydet} />
      )}
      {sekme === "ayarlar" && (
        <AyarlarSekmesi key={surum} ayar={ayar} setAyar={setAyar} ayarKaydet={ayarKaydet} hafiza={hafiza} setHafiza={setHafiza} hafizayaKaydet={hafizayaKaydet} />
      )}
    </div>
  );
}
