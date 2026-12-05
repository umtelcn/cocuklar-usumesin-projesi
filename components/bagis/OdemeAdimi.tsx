"use client";

import { useState, useId, type ReactNode } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import GradyenIkon, { GradyanTanimi } from "@/components/ui/GradyenIkon";
import { paraFormati } from "@/lib/format";
import { panoyaKopyala } from "@/lib/pano";
import {
  faCopy,
  faCheck,
  faArrowLeft,
  faArrowRight,
  faHandHoldingHeart,
  faMinus,
  faPlus,
  faTrashCan,
} from "@fortawesome/free-solid-svg-icons";
import { Urun } from "./types";

interface OdemeAdimiProps {
  urunler: Urun[];
  sepet: Record<number, number>;
  nakdiTutar: string;
  genelToplam: number;
  /** Verilirse seçilen ürünlerin adedi bu adımda artırılıp azaltılabilir. */
  adetDegistir?: (urunId: number, degisim: number) => void;
  geriDon: () => void;
  ileriGit: () => void;
}

const IBAN = "TR36 0001 0011 5098 1058 3050 01";
const ALICI = "Çocuklar Üşümesin Yardımlaşma ve Dayanışma Derneği";

/** Banka kutusundaki tek satır: etiket, değer ve küçük kopyala düğmesi. */
function BilgiSatiri({
  etiket,
  deger,
  kopyalanacak = deger,
  iban = false,
  gradyanId,
}: {
  etiket: string;
  deger: string;
  kopyalanacak?: string;
  iban?: boolean;
  gradyanId: string;
}) {
  const [kopyalandi, setKopyalandi] = useState(false);

  const kopyala = async () => {
    // Bildirim yalnızca kopyalama gerçekten başarılıysa gösterilir.
    if (!(await panoyaKopyala(kopyalanacak))) {
      alert("Kopyalanamadı. Lütfen metni elle seçip kopyalayın.");
      return;
    }
    setKopyalandi(true);
    setTimeout(() => setKopyalandi(false), 2000);
  };

  return (
    <div className="flex items-center justify-between gap-3 px-3.5 py-3">
      <div className="min-w-0 flex-1">
        <span className="block text-[10.5px] font-medium text-gray-400">{etiket}</span>
        <p
          className={`mt-0.5 break-words text-gray-900 ${
            iban
              ? "font-mono text-[13.5px] font-semibold tracking-wide tabular-nums sm:text-sm"
              : "text-[13px] font-semibold leading-5"
          }`}
        >
          {deger}
        </p>
      </div>

      <button
        type="button"
        onClick={kopyala}
        aria-label={`${etiket} bilgisini kopyala`}
        className={`ui-focus inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
          kopyalandi
            ? "bg-green-50 text-green-600"
            : "bg-white text-gray-600 ring-1 ring-gray-200 hover:text-orange-600 hover:ring-orange-200"
        }`}
      >
        {kopyalandi ? (
          <>
            <FontAwesomeIcon icon={faCheck} className="text-[10px]" />
            <span>Kopyalandı</span>
          </>
        ) : (
          <>
            <GradyenIkon icon={faCopy} className="h-3 w-3" gradyanId={gradyanId} />
            <span>Kopyala</span>
          </>
        )}
      </button>
    </div>
  );
}

/** Bölüm başlığındaki numaralı adım rozeti. */
function AdimBasligi({ no, children }: { no: number; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span
        aria-hidden="true"
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-orange-500 to-red-500 text-[10px] font-extrabold text-white"
      >
        {no}
      </span>
      <h3 className="text-[12.5px] font-bold leading-5 text-gray-800">{children}</h3>
    </div>
  );
}

const adetButonu =
  "ui-focus flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-orange-50 hover:text-orange-600 motion-reduce:transition-none";

export default function OdemeAdimi({
  urunler,
  sepet,
  nakdiTutar,
  genelToplam,
  adetDegistir,
  geriDon,
  ileriGit,
}: OdemeAdimiProps) {
  const benzersizId = useId().replace(/:/g, "");
  const gradyanId = `odeme-gradyan-${benzersizId}`;

  const seciliUrunler = urunler.filter((u) => (sepet[u.id] || 0) > 0);
  const nakdiSayi = Number(nakdiTutar) || 0;
  const urunVar = seciliUrunler.length > 0;

  return (
    <section aria-label="Ödeme Bilgileri" className="donation-panel w-full overflow-hidden">
      <GradyanTanimi id={gradyanId} />

      {/* ÜST: Geri + adım bilgisi */}
      <div className="flex items-center justify-between gap-3 px-4 pt-3.5">
        <button
          type="button"
          onClick={geriDon}
          className="ui-focus -ml-1 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-1.5 text-xs font-medium text-gray-500 transition-colors hover:text-gray-800"
        >
          <FontAwesomeIcon icon={faArrowLeft} className="text-[10px]" />
          Geri
        </button>
        <span className="text-[11px] font-semibold text-gray-400">Adım 1 / 2</span>
      </div>

      {/* BAĞIŞ ÖZETİ */}
      {urunVar ? (
        <div className="px-4 pt-2">
          <h2 className="text-[15px] font-extrabold leading-6 text-gray-900">Bağışınız</h2>
          <p className="text-[11px] leading-4 text-gray-500">Adetleri buradan değiştirebilirsiniz.</p>

          <ul className="mt-2.5 divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-100">
            {seciliUrunler.map((u) => {
              const adet = sepet[u.id] || 0;
              return (
                <li key={u.id} className="flex items-center gap-2.5 bg-white p-2">
                  <img
                    src={u.gorsel_yolu}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-10 w-10 shrink-0 rounded-lg bg-gray-50 object-contain p-0.5"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold leading-4 text-gray-800">{u.ad}</p>
                    <p className="mt-0.5 text-[11.5px] leading-4 tabular-nums text-gray-500">
                      {paraFormati.format(u.fiyat)} ₺ ×{" "}
                      {adet} ={" "}
                      <span className="font-bold text-orange-500">
                        {paraFormati.format(u.fiyat * adet)} ₺
                      </span>
                    </p>
                  </div>

                  {adetDegistir && (
                    <div
                      role="group"
                      aria-label={`${u.ad} adet kontrolü`}
                      className="flex shrink-0 items-center rounded-xl border border-gray-200 bg-white"
                    >
                      <button
                        type="button"
                        aria-label={adet === 1 ? `${u.ad} ürününü kaldır` : `${u.ad} adedini azalt`}
                        onClick={() => adetDegistir(u.id, -1)}
                        className={`${adetButonu} ${adet === 1 ? "hover:bg-red-50 hover:text-red-500" : ""}`}
                      >
                        <FontAwesomeIcon
                          icon={adet === 1 ? faTrashCan : faMinus}
                          className="text-[10px]"
                          aria-hidden="true"
                        />
                      </button>
                      <span
                        aria-live="polite"
                        aria-atomic="true"
                        className="w-6 text-center text-[13px] font-extrabold tabular-nums text-gray-800"
                      >
                        <span className="sr-only">{u.ad} adedi: </span>
                        {adet}
                      </span>
                      <button
                        type="button"
                        aria-label={`${u.ad} adedini artır`}
                        onClick={() => adetDegistir(u.id, 1)}
                        className={adetButonu}
                      >
                        <FontAwesomeIcon icon={faPlus} className="text-[10px]" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}

            {nakdiSayi > 0 && (
              <li className="flex items-center gap-2.5 bg-white p-2">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-orange-50">
                  <GradyenIkon icon={faHandHoldingHeart} className="h-4 w-4" gradyanId={gradyanId} />
                </div>
                <p className="min-w-0 flex-1 text-[13px] font-semibold text-gray-800">Nakdi destek</p>
                <p className="shrink-0 pr-1.5 text-[13px] font-bold tabular-nums text-orange-500">
                  {paraFormati.format(nakdiSayi)} ₺
                </p>
              </li>
            )}

            <li className="flex items-center justify-between gap-3 bg-gray-50/80 px-3 py-2.5">
              <span className="text-xs font-bold text-gray-600">Toplam</span>
              <span
                aria-live="polite"
                aria-atomic="true"
                className="bg-gradient-to-r from-orange-500 to-red-500 bg-clip-text text-[20px] font-extrabold leading-6 tracking-tight text-transparent tabular-nums"
              >
                {paraFormati.format(genelToplam)} ₺
              </span>
            </li>
          </ul>
        </div>
      ) : (
        <div className="px-4 pb-1 pt-2 text-center">
          {genelToplam > 0 ? (
            <>
              <p className="text-xs font-medium text-gray-500">Göndereceğiniz tutar</p>
              <p className="mt-1 bg-gradient-to-r from-orange-500 to-red-500 bg-clip-text text-[32px] font-extrabold leading-9 tracking-tight text-transparent tabular-nums">
                {paraFormati.format(genelToplam)} ₺
              </p>
            </>
          ) : (
            <>
              <p className="bg-gradient-to-r from-orange-500 to-red-500 bg-clip-text text-[28px] font-extrabold leading-9 tracking-tight text-transparent">
                Serbest Bağış
              </p>
              <p className="mx-auto mt-1 max-w-[260px] text-xs leading-[18px] text-gray-500">
                Banka uygulamanızdan dilediğiniz tutarda gönderim yapabilirsiniz
              </p>
            </>
          )}
        </div>
      )}

      {/* ÖDEME TALİMATI: numaralı adımlar */}
      <div className="mt-4 space-y-3 border-t border-gray-100 px-4 pt-4">
        <AdimBasligi no={1}>IBAN&apos;ı kopyalayın</AdimBasligi>

        <div className="overflow-hidden rounded-2xl border border-gray-100 bg-gray-50/70">
          <div className="flex items-center gap-2.5 border-b border-gray-100 px-3.5 py-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E30613] text-white">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-current">
                <path d="M12 2L9.5 6.5 12 9l2.5-2.5L12 2zm0 8l-3.5-2.5L6 10l6 4 6-4-2.5-2.5L12 10zm0 5l-3.5-2.5L6 15l6 4 6-4-2.5-2.5L12 15zm-1 4.5V22h2v-2.5l-1 .5-1-.5z" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <span className="block text-[12.5px] font-bold leading-4 text-gray-800">
                T.C. Ziraat Bankası
              </span>
              <span className="block text-[10.5px] text-gray-500">Havale / EFT · TL hesabı</span>
            </div>
          </div>

          <div className="divide-y divide-gray-100">
            <BilgiSatiri
              etiket="IBAN"
              deger={IBAN}
              kopyalanacak={IBAN.replace(/\s/g, "")}
              iban
              gradyanId={gradyanId}
            />
            <BilgiSatiri etiket="Alıcı adı" deger={ALICI} gradyanId={gradyanId} />
          </div>
        </div>

        <AdimBasligi no={2}>
          {genelToplam > 0 ? (
            <>
              Banka uygulamanızdan{" "}
              <span className="tabular-nums text-orange-600">{paraFormati.format(genelToplam)} ₺</span>{" "}
              gönderin
            </>
          ) : (
            "Banka uygulamanızdan gönderim yapın"
          )}
        </AdimBasligi>
        <p className="-mt-1.5 pl-7 text-[11px] leading-4 text-gray-500">
          Alıcı adına kısaca <span className="font-semibold text-gray-700">“Çocuklar Üşümesin”</span>{" "}
          yazabilirsiniz.
        </p>

        <AdimBasligi no={3}>Gönderdikten sonra devam edin</AdimBasligi>
      </div>

      {/* DEVAM */}
      <div className="p-4 pt-3">
        <button
          type="button"
          onClick={ileriGit}
          className="ui-focus flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-red-500 px-4 text-sm font-bold text-white shadow-sm shadow-orange-500/20 transition-colors hover:from-orange-600 hover:to-red-600"
        >
          Ödemeyi Yaptım, Devam Et
          <FontAwesomeIcon icon={faArrowRight} className="text-[11px]" />
        </button>
      </div>
    </section>
  );
}
