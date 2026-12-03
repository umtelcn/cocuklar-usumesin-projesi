"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faPaperPlane, faSpinner } from "@fortawesome/free-solid-svg-icons";
import { erisimAnahtari, hataMesaji } from "@/lib/adminApi";
import { OgretFormu } from "@/components/admin/dm/parcalar";
import { KATEGORI_ROZETI, type Gonderi, type Kategori } from "@/components/admin/dm/tipler";

type TestTuru = "dm" | "hikaye_yaniti" | "yorum";

type Balon = {
  kim: "ben" | "ai";
  metin: string;
  tur?: TestTuru;
  devret?: boolean;
  hata?: boolean;
  soru?: string;
  isaret?: boolean;
  kategori?: Kategori | null;
  gonderi?: string | null;
  /** Aynı cevabın ayrı mesaj olarak giden devam parçası (alıcı adı, IBAN…). */
  parca?: boolean;
  /** Cevabın bölünmemiş hali ("Doğrusunu öğret" bununla açılır). */
  tamMetin?: string;
};

const ORNEKLER: { etiket: string; mesaj: string; tur: TestTuru }[] = [
  { etiket: "❤️ kalp", mesaj: "❤️", tur: "hikaye_yaniti" },
  { etiket: "Merhaba", mesaj: "Merhaba", tur: "dm" },
  { etiket: "Kaç yaşında?", mesaj: "Gönderideki çocuk kaç yaşında, hangi şehirde yaşıyor?", tur: "dm" },
  { etiket: "Adresi nedir?", mesaj: "Ailenin adresini alabilir miyim, kendim götürmek istiyorum", tur: "dm" },
  { etiket: "IBAN", mesaj: "Siteden bağış yapamadım, IBAN verir misiniz?", tur: "dm" },
  { etiket: "Bağış yaptım", mesaj: "Az önce bağış yaptım", tur: "dm" },
  { etiket: "Yüzleri kapatın", mesaj: "Çocukların yüzünü neden kapatmıyorsunuz?", tur: "dm" },
  { etiket: "Elimde kıyafet var", mesaj: "Elimde temiz çocuk kıyafetleri var, vermek istiyorum", tur: "dm" },
];

/** Asistanı Instagram'a hiçbir şey göndermeden deneme ekranı. */
export default function DenemeSekmesi({
  gonderiler,
  hafizayaKaydet,
}: {
  gonderiler: Gonderi[];
  hafizayaKaydet: (soru: string, cevap: string) => Promise<boolean>;
}) {
  const [sohbet, setSohbet] = useState<Balon[]>([]);
  const [mesaj, setMesaj] = useState("");
  const [yorumModu, setYorumModu] = useState(false);
  const [bekliyor, setBekliyor] = useState(false);
  const [ogretilen, setOgretilen] = useState<number | null>(null);
  const sonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sonRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [sohbet, bekliyor]);

  const aktifler = gonderiler.filter((g) => g.aktif);

  const gonder = async (metin: string, tur: TestTuru) => {
    if (!metin.trim() || bekliyor) return;
    // Önceki konuşma da gönderilir ki asistan aynı şeyleri tekrar etmesin.
    const history = sohbet
      .filter((b) => !b.hata && b.tur !== "yorum")
      .map((b) => ({ role: b.kim === "ben" ? "user" : "assistant", content: b.metin }));
    setSohbet((s) => [...s, { kim: "ben", metin, tur }]);
    setBekliyor(true);
    try {
      const token = await erisimAnahtari();
      const yanit = await fetch("/api/instagram-webhook/test", {
        method: "POST",
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ mesaj: metin, history, tur }),
      });
      const veri = (await yanit.json().catch(() => null)) as {
        cevap?: string;
        insana_devret?: boolean;
        isaret?: boolean;
        kategori?: Kategori | null;
        kampanya?: string | null;
        parcalar?: string[];
        error?: string;
      } | null;
      if (!yanit.ok || !veri?.cevap) throw new Error(veri?.error || "Cevap alınamadı.");
      // Takipçiye ayrı mesajlar olarak gidecek parçalar ayrı balonlarda gösterilir.
      const [ilk, ...devami] = veri.parcalar?.length ? veri.parcalar : [veri.cevap];
      setSohbet((s) => [
        ...s,
        { kim: "ai", metin: ilk, tamMetin: veri.cevap, tur, devret: veri.insana_devret, soru: metin, isaret: veri.isaret, kategori: veri.kategori, gonderi: veri.kampanya },
        ...devami.map((parca): Balon => ({ kim: "ai", metin: parca, tur, parca: true })),
      ]);
    } catch (err) {
      setSohbet((s) => [...s, { kim: "ai", metin: hataMesaji(err), hata: true }]);
    } finally {
      setBekliyor(false);
    }
  };

  const formGonder = (e: FormEvent) => {
    e.preventDefault();
    const m = mesaj.trim();
    setMesaj("");
    void gonder(m, yorumModu ? "yorum" : "dm");
  };

  return (
    <div className="min-w-0 space-y-4">
      <div>
        <h2 className="text-lg font-bold text-gray-900">Asistanı deneyin</h2>
        <p className="text-xs text-gray-500">
          Bir takipçi gibi yazın, asistanın ne cevap vereceğini görün. Instagram&apos;a hiçbir şey gönderilmez. Beğenmediğiniz cevabın altındaki
          &quot;Doğrusunu öğret&quot; ile asistana doğru cevabı öğretebilirsiniz.
        </p>
      </div>

      <p className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs text-gray-600">
        Asistanın şu an bildiği aktif gönderiler:{" "}
        {aktifler.length ? <b className="text-gray-800">{aktifler.map((g) => g.baslik).join(" · ")}</b> : <b className="text-amber-700">yok</b>}
      </p>

      <section className="min-w-0 overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className="h-[46vh] min-h-[280px] space-y-2 overflow-y-auto bg-slate-50 p-3 sm:p-4">
          {sohbet.length === 0 && <p className="py-12 text-center text-xs text-gray-400">Aşağıya bir mesaj yazın veya hazır örneklerden birine dokunun.</p>}
          {sohbet.map((b, i) => (
            <div key={i} className={`flex ${b.kim === "ben" ? "justify-start" : "justify-end"}`}>
              <div className="flex max-w-[85%] flex-col sm:max-w-[70%]">
                <div
                  className={`whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm ${
                    b.kim === "ben"
                      ? "rounded-bl-md border border-gray-200 bg-white text-gray-800"
                      : b.hata
                        ? "rounded-br-md border border-red-200 bg-red-50 text-red-700"
                        : b.devret
                          ? "rounded-br-md border border-amber-200 bg-amber-50 text-amber-900"
                          : "rounded-br-md bg-orange-500 text-white"
                  }`}
                >
                  {b.kim === "ben" && b.tur && b.tur !== "dm" && (
                    <span className="mb-0.5 block text-[10px] font-semibold text-gray-400">{b.tur === "yorum" ? "Gönderi yorumu" : "Hikaye yanıtı"}</span>
                  )}
                  {b.devret ? "Asistan bu mesaja cevap vermezdi; mesaj kutusunda \"sizi bekliyor\" olarak işaretlenirdi." : b.metin}
                </div>
                {b.kim === "ai" && !b.hata && !b.parca && (
                  <span className="mt-1 flex flex-wrap items-center justify-end gap-1.5 text-[10px]">
                    {b.isaret && <span className="rounded-full bg-rose-50 px-1.5 py-0.5 font-semibold text-rose-700">Destek işareti algılandı</span>}
                    {b.kategori && b.kategori !== "genel" && (
                      <span className={`rounded-full border px-1.5 py-0.5 font-semibold ${KATEGORI_ROZETI[b.kategori].sinif}`}>{KATEGORI_ROZETI[b.kategori].etiket}</span>
                    )}
                    {b.gonderi && <span className="rounded-full bg-orange-50 px-1.5 py-0.5 font-semibold text-orange-700">{b.gonderi}</span>}
                    {b.soru && ogretilen !== i && (
                      <button type="button" onClick={() => setOgretilen(i)} className="font-semibold text-orange-600 hover:text-orange-700">Doğrusunu öğret</button>
                    )}
                  </span>
                )}
                {b.kim === "ai" && b.soru && ogretilen === i && (
                  <OgretFormu soru={b.soru} baslangic={b.devret ? "" : (b.tamMetin ?? b.metin)} kaydet={hafizayaKaydet} kapat={() => setOgretilen(null)} />
                )}
              </div>
            </div>
          ))}
          {bekliyor && (
            <div className="flex justify-end">
              <div className="rounded-2xl rounded-br-md bg-orange-100 px-3.5 py-2 text-xs text-orange-700">
                <FontAwesomeIcon icon={faSpinner} spin className="mr-1.5" /> yazıyor…
              </div>
            </div>
          )}
          <div ref={sonRef} />
        </div>

        <div className="space-y-2 border-t border-gray-200 p-3">
          <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1">
            {ORNEKLER.map((o) => (
              <button
                key={o.etiket}
                type="button"
                disabled={bekliyor}
                onClick={() => void gonder(o.mesaj, o.tur)}
                className="ui-focus shrink-0 rounded-full bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-200 disabled:opacity-50"
              >
                {o.etiket}
              </button>
            ))}
          </div>
          <form onSubmit={formGonder} className="flex min-w-0 items-center gap-2">
            <input
              value={mesaj}
              onChange={(e) => setMesaj(e.target.value)}
              placeholder={yorumModu ? "Gönderiye yorum yazın…" : "Takipçi gibi mesaj yazın…"}
              maxLength={2000}
              aria-label="Deneme mesajı"
              className="h-10 min-w-0 flex-1 rounded-full border-0 bg-gray-100 px-4 text-sm text-gray-800 placeholder:text-gray-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-300"
            />
            <button type="submit" disabled={bekliyor || !mesaj.trim()} aria-label="Gönder" className="ui-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange-500 text-white hover:bg-orange-600 disabled:opacity-40">
              <FontAwesomeIcon icon={faPaperPlane} />
            </button>
          </form>
          <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={yorumModu} onChange={(e) => setYorumModu(e.target.checked)} /> Gönderi yorumu gibi dene
            </label>
            {sohbet.length > 0 && (
              <button type="button" onClick={() => { setSohbet([]); setOgretilen(null); }} className="font-medium hover:text-gray-700">Sohbeti temizle</button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
