"use client";

import { useEffect, useState, type FormEvent } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBrain, faChevronDown, faRotate, faSpinner } from "@fortawesome/free-solid-svg-icons";
import { adminIstek, hataMesaji } from "@/lib/adminApi";
import { ALAN_SINIFI, BUTON, ETIKET_SINIFI, METIN_ALANI_SINIFI } from "@/components/admin/ortak";

type Model = {
  id: string;
  ad: string;
  baglam: number | null;
  girdi_fiyat: number | null;
  cikti_fiyat: number | null;
  ucretsiz: boolean;
};

export const ONERILEN: { id: string; ad: string; aciklama: string }[] = [
  { id: "anthropic/claude-sonnet-5.5", ad: "Claude Sonnet 5.5", aciklama: "En Doğal & İnsansı · Varsayılan" },
  { id: "anthropic/claude-opus-5.5", ad: "Claude Opus 5.5", aciklama: "En Yüksek Empati & Duygusal Zeka" },
  { id: "anthropic/claude-fable-5.2", ad: "Claude Fable 5.2", aciklama: "En Üst Amiral Gemisi" },
  { id: "google/gemini-4-argon", ad: "Gemini 4 Argon", aciklama: "Güçlü Türkçe" },
  { id: "openai/gpt-6.2-sol", ad: "GPT-6.2 Sol", aciklama: "OpenAI" },
];
const ONERILEN_MODELLER = ONERILEN.map((m) => m.id);

function fiyatMetni(m: Model): string {
  if (m.ucretsiz) return "Ücretsiz";
  if (m.girdi_fiyat === null || m.cikti_fiyat === null) return "Fiyat bilinmiyor";
  return `$${m.girdi_fiyat} / $${m.cikti_fiyat} (1M token girdi/çıktı)`;
}

/** OpenRouter'dan dinamik çekilen modeller arasından aranabilir seçim. */
export function ModelSecici({ secili, sec }: { secili: string; sec: (id: string) => void }) {
  const [modeller, setModeller] = useState<Model[] | null>(null);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [arama, setArama] = useState("");
  const [acik, setAcik] = useState(false);
  const [sadeceUcretsiz, setSadeceUcretsiz] = useState(false);

  const [yenileSayaci, setYenileSayaci] = useState(0);

  // Açılışta ve "Listeyi Yenile" ile çekilir; bileşen kapanırsa yanıt yok sayılır.
  useEffect(() => {
    let iptal = false;
    adminIstek<{ data: Model[] }>("dm-models")
      .then(
        ({ data }) => {
          if (iptal) return;
          setModeller(data);
          setHata(null);
        },
        (err) => {
          if (!iptal) setHata(hataMesaji(err));
        }
      )
      .finally(() => {
        if (!iptal) setYukleniyor(false);
      });
    return () => {
      iptal = true;
    };
  }, [yenileSayaci]);

  const getir = () => {
    setYukleniyor(true);
    setHata(null);
    setYenileSayaci((n) => n + 1);
  };

  const seciliModel = modeller?.find((m) => m.id === secili);
  const terim = arama.trim().toLocaleLowerCase("tr");
  const filtreli = (modeller ?? [])
    .filter((m) => !sadeceUcretsiz || m.ucretsiz)
    .filter((m) => !terim || m.id.toLowerCase().includes(terim) || m.ad.toLocaleLowerCase("tr").includes(terim))
    .sort((a, b) => {
      // Arama yoksa önerilen modeller üstte.
      if (terim) return 0;
      const ia = ONERILEN_MODELLER.indexOf(a.id);
      const ib = ONERILEN_MODELLER.indexOf(b.id);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  const gosterilen = filtreli.slice(0, 100);

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className={`${ETIKET_SINIFI} mb-0`}>Yapay Zeka Modeli (OpenRouter)</span>
        <button type="button" onClick={getir} disabled={yukleniyor} className="text-[11px] font-medium text-orange-600 hover:text-orange-700 disabled:opacity-50">
          <FontAwesomeIcon icon={yukleniyor ? faSpinner : faRotate} spin={yukleniyor} className="mr-1" />
          Listeyi Yenile
        </button>
      </div>

      <div className="mb-2 grid grid-cols-1 gap-1.5">
        {ONERILEN.map((o) => {
          const aktif = o.id === secili;
          const bilgi = modeller?.find((m) => m.id === o.id);
          return (
            <button
              key={o.id}
              type="button"
              onClick={() => sec(o.id)}
              aria-pressed={aktif}
              className={`ui-focus flex min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                aktif ? "border-orange-300 bg-orange-50 ring-1 ring-orange-200" : "border-gray-200 bg-white hover:bg-gray-50"
              }`}
            >
              <span className="min-w-0">
                <span className="block truncate text-xs font-semibold text-gray-800">{o.ad}</span>
                <span className="block truncate text-[10px] text-gray-500">
                  {o.aciklama}
                  {bilgi && ` · ${fiyatMetni(bilgi)}`}
                </span>
              </span>
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                  aktif ? "border-orange-500 bg-orange-500" : "border-gray-300"
                }`}
              >
                {aktif && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
              </span>
            </button>
          );
        })}
      </div>

      <p className="mb-1 text-[11px] text-gray-500">veya OpenRouter&apos;daki tüm modellerden seçin:</p>
      <button
        type="button"
        onClick={() => setAcik((a) => !a)}
        aria-expanded={acik}
        className="ui-focus flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2 text-left"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-gray-800">{seciliModel?.ad ?? secili}</span>
          <span className="block truncate text-[11px] text-gray-500">
            {secili}
            {seciliModel && ` · ${fiyatMetni(seciliModel)}`}
          </span>
        </span>
        <FontAwesomeIcon icon={faChevronDown} className={`shrink-0 text-xs text-gray-500 transition-transform ${acik ? "rotate-180" : ""}`} />
      </button>

      {hata && <p className="mt-1 text-[11px] text-red-600">{hata}</p>}
      {modeller && !seciliModel && (
        <p className="mt-1 text-[11px] text-amber-600">Seçili model OpenRouter listesinde bulunamadı, başka bir model seçin.</p>
      )}

      {acik && (
        <div className="mt-2 space-y-2 rounded-xl border border-gray-200 bg-white p-2">
          <input
            value={arama}
            onChange={(e) => setArama(e.target.value)}
            placeholder="Model ara (örn: gemini, gpt, claude)…"
            aria-label="Model ara"
            className={ALAN_SINIFI}
          />
          <label className="flex items-center gap-2 px-1 text-[11px] text-gray-600">
            <input type="checkbox" checked={sadeceUcretsiz} onChange={(e) => setSadeceUcretsiz(e.target.checked)} />
            Yalnızca ücretsiz modeller
          </label>
          {!modeller ? (
            <p className="py-4 text-center text-xs text-gray-400">
              {yukleniyor ? "Modeller yükleniyor…" : "Model listesi alınamadı."}
            </p>
          ) : (
            <ul className="max-h-72 space-y-1 overflow-y-auto">
              {gosterilen.map((m) => {
                const aktif = m.id === secili;
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => {
                        sec(m.id);
                        setAcik(false);
                      }}
                      className={`ui-focus w-full min-w-0 rounded-lg px-2.5 py-1.5 text-left ${aktif ? "bg-orange-50 ring-1 ring-orange-200" : "hover:bg-gray-50"}`}
                    >
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-gray-800">{m.ad}</span>
                        {ONERILEN_MODELLER.includes(m.id) && (
                          <span className="shrink-0 rounded-full bg-emerald-50 px-1.5 text-[9px] font-semibold text-emerald-700">Önerilen</span>
                        )}
                      </span>
                      <span className="block truncate text-[10px] text-gray-500">
                        {m.id} · {fiyatMetni(m)}
                      </span>
                    </button>
                  </li>
                );
              })}
              {filtreli.length === 0 && <li className="py-3 text-center text-xs text-gray-400">Sonuç yok.</li>}
              {filtreli.length > gosterilen.length && (
                <li className="py-1 text-center text-[10px] text-gray-400">
                  {filtreli.length - gosterilen.length} model daha var, aramayı daraltın.
                </li>
              )}
            </ul>
          )}
        </div>
      )}
      <p className="mt-1 text-[11px] text-gray-500">Değişiklik &quot;Ayarları Kaydet&quot; ile kaydedilir.</p>
    </div>
  );
}

/** "✏️ Doğrusunu Öğret" satır içi formu. */
export function OgretFormu({
  soru,
  baslangic,
  kaydet,
  kapat,
}: {
  soru: string;
  baslangic: string;
  kaydet: (soru: string, cevap: string) => Promise<boolean>;
  kapat: () => void;
}) {
  const [cevap, setCevap] = useState(baslangic);
  const [mesgul, setMesgul] = useState(false);

  const gonder = async (e: FormEvent) => {
    e.preventDefault();
    if (!cevap.trim()) return;
    setMesgul(true);
    const tamam = await kaydet(soru, cevap);
    setMesgul(false);
    if (tamam) kapat();
  };

  return (
    <form onSubmit={gonder} className="mt-2 space-y-2 rounded-xl border border-orange-200 bg-orange-50/60 p-2.5 text-left">
      <p className="break-words text-[11px] text-gray-600">
        <span className="font-semibold">Soru:</span> {soru}
      </p>
      <textarea
        value={cevap}
        onChange={(e) => setCevap(e.target.value)}
        rows={3}
        maxLength={4000}
        autoFocus
        aria-label="Doğru cevap"
        placeholder="Bu soruya bizim vereceğimiz doğru cevabı yazın…"
        className={`${METIN_ALANI_SINIFI} bg-white text-xs`}
      />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={kapat} className={BUTON.ikincil}>Vazgeç</button>
        <button type="submit" disabled={mesgul || !cevap.trim()} className={`${BUTON.ana} h-9`}>
          <FontAwesomeIcon icon={mesgul ? faSpinner : faBrain} spin={mesgul} />
          Hafızaya Kaydet
        </button>
      </div>
    </form>
  );
}
