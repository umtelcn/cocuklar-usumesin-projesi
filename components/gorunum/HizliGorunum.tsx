"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { tutarGirdisiTemizle, useBagisAkisi } from "@/lib/useBagisAkisi";
import type { Urun } from "@/components/bagis/types";
import HizliUrunSecimi from "@/components/bagis/HizliUrunSecimi";
import SekmeMenusu, { type Sekme } from "@/components/SekmeMenusu";
import BagisAdimlari from "@/components/bagis/BagisAdimlari";
import IadeTalebi from "@/components/IadeTalebi";
import BagisListesi from "@/components/BagisListesi";
import Calismalarimiz from "@/components/Calismalarimiz";
import TalepFormu from "@/components/TalepFormu";
import Hakkimizda from "@/components/Hakkimizda";
import GradyenIkon, { GradyanTanimi } from "@/components/ui/GradyenIkon";
import { paraFormati } from "@/lib/format";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faHeart,
  faImages,
  faHandHoldingHeart,
  faCircleInfo,
  faArrowRight,
} from "@fortawesome/free-solid-svg-icons";

type HizliSekme = "bagis" | "calismalar" | "talep" | "hakkimizda";

/** Hızlı bağış kartında gösterilen ürünler (sırasıyla): Ayakkabı, Mont, Okul Çantası, Kırtasiye seti. */
const HIZLI_URUN_IDLERI = [1, 7, 5, 6];

const SEKMELER: Sekme<HizliSekme>[] = [
  { id: "bagis", etiket: "Bağış Yap", ikon: faHeart },
  { id: "calismalar", etiket: "Çalışmalarımız", ikon: faImages },
  { id: "talep", etiket: "Yardım Talebi", ikon: faHandHoldingHeart },
  { id: "hakkimizda", etiket: "Hakkımızda", ikon: faCircleInfo },
];

export default function HizliGorunum() {
  const [aktifSekme, setAktifSekme] = useState<HizliSekme>("bagis");
  const ilkSekmeyeDon = useCallback(() => setAktifSekme("bagis"), []);
  // Pasifler dahil tüm ürünler: İyilik Hareketi listesinde geçmiş bağışların ürün adları için.
  const [tumUrunler, setTumUrunler] = useState<Urun[]>([]);
  const [urunlerYukleniyor, setUrunlerYukleniyor] = useState(true);

  useEffect(() => {
    let iptal = false;
    supabase
      .from("urunler")
      .select("*")
      .order("sira", { ascending: true })
      .then(({ data, error }) => {
        if (iptal) return;
        if (error) console.error("Ürünler çekilemedi:", error);
        else if (data) setTumUrunler(data);
        setUrunlerYukleniyor(false);
      });
    return () => {
      iptal = true;
    };
  }, []);

  const urunler = useMemo(
    () =>
      HIZLI_URUN_IDLERI.map((id) => tumUrunler.find((u) => u.id === id && u.aktif)).filter(
        (u): u is Urun => Boolean(u)
      ),
    [tumUrunler]
  );

  const akis = useBagisAkisi({ urunler, nakdiTamSayi: true, onAnaSayfa: ilkSekmeyeDon });

  const benzersizId = useId().replace(/:/g, "");
  const gradyanId = `hizli-bagis-gradyan-${benzersizId}`;
  const tutarInputId = `hizli-tutar-${benzersizId}`;

  const tutarVar = akis.genelToplam > 0;

  return (
    <div className="w-full space-y-3 pb-10">
      <GradyanTanimi id={gradyanId} />

      {/* 4'LÜ MİNİMALİST ÜST SEKME MENÜSÜ */}
      <SekmeMenusu
        sekmeler={SEKMELER}
        aktifSekme={aktifSekme}
        setAktifSekme={(sekme) => {
          if (akis.step === 3) akis.akisiSifirla();
          setAktifSekme(sekme);
        }}
      />

      {/* 1. SEKME: BAĞIŞ YAP */}
      {aktifSekme === "bagis" &&
        (akis.step === 0 ? (
          <div className="space-y-3">
            {/* Üstte Sadece En Son Gönderimiz */}
            <Calismalarimiz limit={1} onTumCalismalar={() => { setAktifSekme("calismalar"); window.scrollTo({ top: 0, behavior: "smooth" }); }} />

            {/* Ortada Sade ve Profesyonel Bağış Yap Kartı (Hazır Tutar Butonları Yok) */}
            <section
              aria-label="Bağış Yap"
              className="donation-panel relative overflow-hidden p-4 pb-5"
            >
              {/* Başlık ve Slogan */}
              <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-gray-100">
                <div>
                  <h2 className="text-[18px] font-extrabold leading-6 tracking-tight text-gray-900">
                    Bağış Yap
                  </h2>
                  <p className="mt-0.5 bg-gradient-to-r from-orange-500 to-red-500 bg-clip-text text-xs font-bold text-transparent">
                    Bir çocuğumuzun kışına güneş ol
                  </p>
                </div>

                <div
                  key={akis.nakdiSayi}
                  className="basket-pop flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-orange-100 bg-gradient-to-br from-orange-50 to-red-50"
                >
                  <GradyenIkon
                    icon={faHandHoldingHeart}
                    className="h-6 w-6"
                    gradyanId={gradyanId}
                  />
                </div>
              </div>

              {/* Kompakt ihtiyaç seçimi: Ayakkabı, Mont, Çanta, Kırtasiye */}
              <HizliUrunSecimi
                urunler={urunler}
                yukleniyor={urunlerYukleniyor}
                sepet={akis.sepet}
                adetDegistir={akis.adetDegistir}
              />

              {/* Serbest Tutar Giriş Kutusu */}
              <div className="mt-3.5">
                <label
                  htmlFor={tutarInputId}
                  className="mb-1.5 block text-xs font-medium text-gray-600"
                >
                  {urunler.length > 0
                    ? "Veya dilediğiniz tutarı giriniz"
                    : "Bağış yapmak istediğiniz tutarı giriniz"}
                </label>
                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-lg font-bold text-orange-500"
                  >
                    ₺
                  </span>
                  <input
                    id={tutarInputId}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="0"
                    value={akis.nakdiTutar}
                    onChange={(e) =>
                      akis.setNakdiTutar(tutarGirdisiTemizle(e.target.value))
                    }
                    className="donation-amount h-12 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-4 text-lg font-bold tabular-nums text-gray-800 placeholder:font-normal placeholder:text-gray-400 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-100"
                  />
                </div>
              </div>

              {/* Tutar butonun içinde: tek ve net bir eylem */}
              <button
                type="button"
                onClick={() => akis.adimaGit(1)}
                className="ui-focus mt-4 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-red-500 px-5 text-sm font-bold text-white shadow-sm shadow-orange-500/20 transition-colors hover:from-orange-600 hover:to-red-600"
              >
                <span className="tabular-nums">
                  {tutarVar
                    ? `${paraFormati.format(akis.genelToplam)} ₺ · Ödemeye Geç`
                    : "Ödemeye Geç"}
                </span>
                <FontAwesomeIcon icon={faArrowRight} className="text-[11px]" />
              </button>

              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-orange-500 to-red-500"
              />
            </section>

            <IadeTalebi />
            <BagisListesi
              gorunum="nakdi"
              urunler={tumUrunler}
              urunlerYukleniyor={urunlerYukleniyor}
            />
          </div>
        ) : (
          <BagisAdimlari akis={akis} urunler={urunler} />
        ))}

      {/* 2. SEKME: ÇALIŞMALARIMIZ */}
      {aktifSekme === "calismalar" && <Calismalarimiz />}

      {/* 3. SEKME: YARDIM TALEBİ */}
      {aktifSekme === "talep" && <TalepFormu />}

      {/* 4. SEKME: HAKKIMIZDA VE SSS */}
      {aktifSekme === "hakkimizda" && <Hakkimizda />}
    </div>
  );
}
