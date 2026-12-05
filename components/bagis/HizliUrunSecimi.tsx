"use client";

import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCheck } from "@fortawesome/free-solid-svg-icons";
import { paraFormati } from "@/lib/format";
import type { Urun } from "./types";

interface HizliUrunSecimiProps {
  urunler: Urun[];
  yukleniyor: boolean;
  sepet: Record<number, number>;
  adetDegistir: (urunId: number, degisim: number) => void;
}

/**
 * Hızlı bağış kartındaki onay kutulu ihtiyaç listesi: burada yalnızca ürün
 * seçilir (1 adet); adet ödeme adımında artırılıp azaltılır.
 */
export default function HizliUrunSecimi({
  urunler,
  yukleniyor,
  sepet,
  adetDegistir,
}: HizliUrunSecimiProps) {
  if (!yukleniyor && urunler.length === 0) return null;

  if (yukleniyor) {
    return (
      <div role="status" className="mt-3 grid grid-cols-2 gap-2">
        <span className="sr-only">İhtiyaçlar yükleniyor...</span>
        {[1, 2, 3, 4].map((n) => (
          <div
            key={n}
            aria-hidden="true"
            className="h-12 animate-pulse rounded-xl bg-gray-100 motion-reduce:animate-none"
          />
        ))}
      </div>
    );
  }

  return (
    <fieldset className="mt-3">
      <legend className="sr-only">Bağışlamak istediğiniz ihtiyaçları seçin</legend>
      <ul className="grid grid-cols-2 gap-2">
        {urunler.map((urun) => {
          const adet = sepet[urun.id] || 0;
          const secili = adet > 0;

          return (
            <li key={urun.id} className="min-w-0">
              <label
                className={`flex h-12 cursor-pointer items-center gap-2 rounded-xl border p-1 pr-2 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-orange-300 motion-reduce:transition-none ${
                  secili
                    ? "border-orange-300 bg-orange-50/50"
                    : "border-gray-200 bg-white hover:border-gray-300"
                }`}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={secili}
                  onChange={(e) => adetDegistir(urun.id, e.target.checked ? 1 : -adet)}
                />

                <img
                  src={urun.gorsel_yolu}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-10 w-10 shrink-0 rounded-lg bg-gray-50 object-contain p-0.5"
                />

                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-semibold leading-4 text-gray-800">
                    {urun.ad}
                  </span>
                  <span className="block text-[12px] font-bold leading-4 tabular-nums text-orange-500">
                    {paraFormati.format(urun.fiyat)} ₺
                    {adet > 1 && (
                      <span className="ml-1 font-semibold text-gray-400">× {adet}</span>
                    )}
                  </span>
                </span>

                <span
                  aria-hidden="true"
                  className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-md border transition-colors motion-reduce:transition-none ${
                    secili
                      ? "border-transparent bg-gradient-to-r from-orange-500 to-red-500 text-white"
                      : "border-gray-300 bg-white"
                  }`}
                >
                  {secili && <FontAwesomeIcon icon={faCheck} className="text-[9px]" />}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
