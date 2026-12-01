"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowLeft,
  faChartPie,
  faFlask,
  faGear,
  faGift,
  faInbox,
  faRotate,
  faSpinner,
  type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { supabase } from "@/lib/supabaseClient";
import { adminIstek, hataMesaji } from "@/lib/adminApi";
import { BildirimSaglayici, BUTON, useBildirim } from "@/components/admin/ortak";
import AdminGiris from "@/components/admin/AdminGiris";
import OzetSekmesi from "@/components/admin/dm/OzetSekmesi";
import SohbetlerSekmesi, { type SohbetFiltresi } from "@/components/admin/dm/SohbetlerSekmesi";
import KampanyalarSekmesi from "@/components/admin/dm/KampanyalarSekmesi";
import HikayeSekmesi from "@/components/admin/dm/HikayeSekmesi";
import AyarlarSekmesi from "@/components/admin/dm/AyarlarSekmesi";
import type { AyarKaydet, Ayarlar, Hafiza, Kampanya, Kisi } from "@/components/admin/dm/tipler";

export type Sekme = "ozet" | "mesajlar" | "kampanyalar" | "hikaye" | "ayarlar";

const SEKMELER: { id: Sekme; etiket: string; kisa: string; aciklama: string; ikon: IconDefinition }[] = [
  { id: "ozet", etiket: "Özet", kisa: "Özet", aciklama: "Durum ve aç/kapa", ikon: faChartPie },
  { id: "mesajlar", etiket: "Mesajlar", kisa: "Mesajlar", aciklama: "Tüm konuşmalar", ikon: faInbox },
  { id: "kampanyalar", etiket: "Kampanyalar", kisa: "Kampanya", aciklama: "Çocuklar ve teşekkürler", ikon: faGift },
  { id: "hikaye", etiket: "Hikaye & Test", kisa: "Test", aciklama: "Yayındaki hikaye, deneme", ikon: faFlask },
  { id: "ayarlar", etiket: "Ayarlar", kisa: "Ayarlar", aciklama: "Yapay zeka, bağlantılar", ikon: faGear },
];

type Veri = { ayarlar: Ayarlar; hafiza: Hafiza[]; kampanyalar: Kampanya[]; kisiler: Kisi[] };

/** Kök düzenin dar sütununun üstünde açılan tam ekran DM Asistanı uygulaması. */
function Uygulama() {
  const bildir = useBildirim();
  const [ayar, setAyar] = useState<Ayarlar | null>(null);
  const [kampanyalar, setKampanyalar] = useState<Kampanya[]>([]);
  const [kisiler, setKisiler] = useState<Kisi[]>([]);
  const [hafiza, setHafiza] = useState<Hafiza[]>([]);
  const [hata, setHata] = useState<string | null>(null);
  const [sekme, setSekme] = useState<Sekme>("ozet");
  const [mesajFiltresi, setMesajFiltresi] = useState<SohbetFiltresi>("tumu");
  const [sohbetAcik, setSohbetAcik] = useState(false);
  const [salterMesgul, setSalterMesgul] = useState(false);
  const [yenileme, setYenileme] = useState(0);
  /** Alt sekmelerin yerel taslakları sunucudan gelen veriyle yenilensin. */
  const [surum, setSurum] = useState(0);

  const yenile = useCallback(() => setYenileme((n) => n + 1), []);

  useEffect(() => {
    let iptal = false;
    adminIstek<Veri>("dm-settings").then(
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
      bildir(bildirim ?? "Kaydedildi.", "basari");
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
      bildir("Öğrenildi. Benzer sorularda bu cevabı örnek alacak.", "basari");
      return true;
    } catch (err) {
      bildir(hataMesaji(err), "hata");
      return false;
    }
  };

  const anaSalter = async () => {
    if (!ayar) return;
    setSalterMesgul(true);
    await ayarKaydet({ aktif: !ayar.aktif }, ayar.aktif ? "Asistan durduruldu." : "Asistan başlatıldı.");
    setSalterMesgul(false);
  };

  const sekmeAc = (yeni: Sekme, filtre?: SohbetFiltresi) => {
    if (filtre) setMesajFiltresi(filtre);
    setSekme(yeni);
    if (yeni !== "mesajlar") setSohbetAcik(false);
  };

  const bekleyen = kisiler.filter((k) => k.insan_bekliyor).length;

  let icerik: ReactNode;
  if (hata) {
    icerik = (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="max-w-sm text-sm text-red-600">{hata}</p>
        <button type="button" onClick={yenile} className={BUTON.ikincil}>Tekrar dene</button>
      </div>
    );
  } else if (!ayar) {
    icerik = (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-gray-500">
        <FontAwesomeIcon icon={faSpinner} spin className="text-orange-500" /> Yükleniyor…
      </div>
    );
  } else if (sekme === "mesajlar") {
    icerik = (
      <SohbetlerSekmesi
        key={mesajFiltresi}
        baslangicFiltresi={mesajFiltresi}
        kisiler={kisiler}
        setKisiler={setKisiler}
        kampanyalar={kampanyalar}
        hafizayaKaydet={hafizayaKaydet}
        kampanyalariYenile={kampanyalariYenile}
        sohbetAcikDegisti={setSohbetAcik}
      />
    );
  } else {
    icerik = (
      <div className={`mx-auto w-full min-w-0 p-4 pb-8 sm:p-6 ${sekme === "kampanyalar" ? "max-w-5xl" : "max-w-3xl"}`}>
        {sekme === "ozet" && (
          <OzetSekmesi ayar={ayar} kisiler={kisiler} kampanyalar={kampanyalar} hafizaSayisi={hafiza.length} ayarKaydet={ayarKaydet} sekmeAc={sekmeAc} />
        )}
        {sekme === "kampanyalar" && (
          <KampanyalarSekmesi kampanyalar={kampanyalar} setKampanyalar={setKampanyalar} kisiler={kisiler} ayar={ayar} ayarKaydet={ayarKaydet} />
        )}
        {sekme === "hikaye" && (
          <HikayeSekmesi key={surum} ayar={ayar} kampanyalar={kampanyalar} ayarKaydet={ayarKaydet} hafizayaKaydet={hafizayaKaydet} sekmeAc={sekmeAc} />
        )}
        {sekme === "ayarlar" && (
          <AyarlarSekmesi key={surum} ayar={ayar} setAyar={setAyar} ayarKaydet={ayarKaydet} hafiza={hafiza} setHafiza={setHafiza} hafizayaKaydet={hafizayaKaydet} />
        )}
      </div>
    );
  }

  const aktifSekme = SEKMELER.find((s) => s.id === sekme)!;

  return (
    <>
      {/* Üst çubuk */}
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-gray-200 bg-white px-3 sm:gap-3 sm:px-5">
        <Link href="/admin" aria-label="Yönetim paneline dön" className="ui-focus inline-flex h-9 items-center gap-2 rounded-xl px-2.5 text-sm font-medium text-gray-600 hover:bg-gray-100">
          <FontAwesomeIcon icon={faArrowLeft} />
          <span className="hidden sm:inline">Panel</span>
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-bold leading-tight text-gray-900">
            DM Asistanı <span className="font-normal text-gray-400 lg:hidden">· {aktifSekme.etiket}</span>
          </h1>
          <p className="hidden truncate text-xs text-gray-500 sm:block">Instagram mesajlarına yapay zeka ile cevap</p>
        </div>
        <button type="button" onClick={yenile} aria-label="Verileri yenile" className="ui-focus hidden h-9 w-9 items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100 sm:flex">
          <FontAwesomeIcon icon={faRotate} />
        </button>
        {ayar && (
          <button
            type="button"
            role="switch"
            aria-checked={ayar.aktif}
            disabled={salterMesgul}
            onClick={() => void anaSalter()}
            className={`ui-focus inline-flex h-9 shrink-0 items-center gap-2 rounded-full border pl-2 pr-3 text-xs font-semibold transition-colors disabled:opacity-60 ${
              ayar.aktif ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-gray-200 bg-gray-100 text-gray-600"
            }`}
          >
            <span className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${ayar.aktif ? "bg-emerald-500" : "bg-gray-300"}`}>
              <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${ayar.aktif ? "translate-x-4" : "translate-x-0.5"}`} />
            </span>
            {salterMesgul ? <FontAwesomeIcon icon={faSpinner} spin /> : ayar.aktif ? "Asistan açık" : "Asistan kapalı"}
          </button>
        )}
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Masaüstü yan menü */}
        <nav aria-label="DM Asistanı bölümleri" className="hidden w-60 shrink-0 flex-col gap-1 border-r border-gray-200 bg-white p-3 lg:flex">
          {SEKMELER.map((s) => {
            const secili = s.id === sekme;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => sekmeAc(s.id)}
                aria-current={secili ? "page" : undefined}
                className={`ui-focus flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${secili ? "bg-orange-50 text-orange-700" : "text-gray-600 hover:bg-gray-50"}`}
              >
                <FontAwesomeIcon icon={s.ikon} className={`w-4 ${secili ? "text-orange-500" : "text-gray-400"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{s.etiket}</span>
                  <span className="block truncate text-[11px] text-gray-400">{s.aciklama}</span>
                </span>
                {s.id === "mesajlar" && bekleyen > 0 && (
                  <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">{bekleyen}</span>
                )}
              </button>
            );
          })}
        </nav>

        <main className={`min-h-0 min-w-0 flex-1 ${sekme === "mesajlar" && ayar ? "overflow-hidden" : "overflow-y-auto"}`}>{icerik}</main>
      </div>

      {/* Mobil alt menü (sohbet açıkken gizlenir) */}
      <nav aria-label="DM Asistanı bölümleri" className={`shrink-0 grid-cols-5 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden ${sohbetAcik && sekme === "mesajlar" ? "hidden" : "grid"}`}>
        {SEKMELER.map((s) => {
          const secili = s.id === sekme;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => sekmeAc(s.id)}
              aria-current={secili ? "page" : undefined}
              className={`ui-focus relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium ${secili ? "text-orange-600" : "text-gray-500"}`}
            >
              <FontAwesomeIcon icon={s.ikon} className="text-lg" />
              {s.kisa}
              {s.id === "mesajlar" && bekleyen > 0 && (
                <span className="absolute right-[18%] top-2 min-w-[16px] rounded-full bg-amber-500 px-1 text-[9px] font-bold leading-4 text-white">{bekleyen}</span>
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
}

type Durum = "kontrol" | "giris" | "hazir";

export default function DmAsistaniEkrani() {
  const [durum, setDurum] = useState<Durum>("kontrol");

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((olay, oturum) => {
      // Yetkisiz oturumu adminIstek kapatır (401/403) → burada giriş ekranına düşülür.
      setTimeout(() => setDurum(oturum && olay !== "SIGNED_OUT" ? "hazir" : "giris"), 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Tam ekran açıkken alttaki sayfa kaymasın.
  useEffect(() => {
    const onceki = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = onceki;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-50 text-gray-800">
      <BildirimSaglayici>
        {durum === "kontrol" && (
          <div className="flex flex-1 items-center justify-center gap-2 text-sm text-gray-500">
            <FontAwesomeIcon icon={faSpinner} spin className="text-orange-500" /> Oturum kontrol ediliyor…
          </div>
        )}
        {durum === "giris" && (
          <div className="flex flex-1 items-center justify-center overflow-y-auto p-4">
            <div className="w-full max-w-md">
              <AdminGiris />
              <Link href="/admin" className="mt-3 block text-center text-xs text-gray-500 hover:text-gray-700">← Yönetim paneline dön</Link>
            </div>
          </div>
        )}
        {durum === "hazir" && <Uygulama />}
      </BildirimSaglayici>
    </div>
  );
}
