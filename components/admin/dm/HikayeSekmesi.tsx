"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFloppyDisk, faPaperPlane, faSpinner } from "@fortawesome/free-solid-svg-icons";
import { erisimAnahtari, hataMesaji } from "@/lib/adminApi";
import { ALAN_SINIFI, BUTON, ETIKET_SINIFI, METIN_ALANI_SINIFI } from "@/components/admin/ortak";
import { OgretFormu } from "@/components/admin/dm/parcalar";
import { KATEGORI_ROZETI, type AyarKaydet, type Ayarlar, type Kampanya, type Kategori } from "@/components/admin/dm/tipler";
import type { Sekme } from "@/components/admin/dm/DmAsistaniEkrani";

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
  kampanya?: string | null;
};

const TUR_ON_EKI: Record<TestTuru, string> = { dm: "", hikaye_yaniti: "📲 Hikaye yanıtı · ", yorum: "💬 Yorum · " };

export default function HikayeSekmesi({
  ayar,
  kampanyalar,
  ayarKaydet,
  hafizayaKaydet,
  sekmeAc,
}: {
  ayar: Ayarlar;
  kampanyalar: Kampanya[];
  ayarKaydet: AyarKaydet;
  hafizayaKaydet: (soru: string, cevap: string) => Promise<boolean>;
  sekmeAc: (s: Sekme) => void;
}) {
  const [konu, setKonu] = useState(ayar.aktif_hikaye_konusu);
  const [kampanyaId, setKampanyaId] = useState(ayar.aktif_kampanya_id);
  const [kaydediliyor, setKaydediliyor] = useState(false);

  const [sohbet, setSohbet] = useState<Balon[]>([]);
  const [testMesaj, setTestMesaj] = useState("");
  const [yorumModu, setYorumModu] = useState(false);
  const [bekliyor, setBekliyor] = useState(false);
  const [ogretilen, setOgretilen] = useState<number | null>(null);
  const sonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    sonRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [sohbet]);

  const kaydet = async (e: FormEvent) => {
    e.preventDefault();
    setKaydediliyor(true);
    await ayarKaydet({ aktif_hikaye_konusu: konu, aktif_kampanya_id: kampanyaId }, "Aktif hikaye bilgisi kaydedildi.");
    setKaydediliyor(false);
  };

  const testGonder = async (mesaj: string, tur: TestTuru) => {
    if (!mesaj.trim() || bekliyor) return;
    // Ekrandaki önceki DM konuşması, modelin aynı bilgileri tekrar etmemesi için gönderilir.
    const history = sohbet
      .filter((b) => !b.hata && b.tur !== "yorum")
      .map((b) => ({ role: b.kim === "ben" ? "user" : "assistant", content: b.metin }));
    setSohbet((s) => [...s, { kim: "ben", metin: mesaj, tur }]);
    setBekliyor(true);
    try {
      const token = await erisimAnahtari();
      const yanit = await fetch("/api/instagram-webhook/test", {
        method: "POST",
        cache: "no-store",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ mesaj, history, tur }),
      });
      const veri = (await yanit.json().catch(() => null)) as {
        cevap?: string;
        insana_devret?: boolean;
        isaret?: boolean;
        kategori?: Kategori | null;
        kampanya?: string | null;
        error?: string;
      } | null;
      if (!yanit.ok || !veri?.cevap) throw new Error(veri?.error || "Cevap alınamadı.");
      setSohbet((s) => [
        ...s,
        { kim: "ai", metin: veri.cevap!, tur, devret: veri.insana_devret, soru: mesaj, isaret: veri.isaret, kategori: veri.kategori, kampanya: veri.kampanya },
      ]);
    } catch (err) {
      setSohbet((s) => [...s, { kim: "ai", metin: hataMesaji(err), hata: true }]);
    } finally {
      setBekliyor(false);
    }
  };

  const formGonder = (e: FormEvent) => {
    e.preventDefault();
    const m = testMesaj.trim();
    setTestMesaj("");
    void testGonder(m, yorumModu ? "yorum" : "dm");
  };

  return (
    <div className="min-w-0 space-y-4">
      <form onSubmit={kaydet} className="min-w-0 space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
        <div>
          <h2 className="text-sm font-bold text-gray-900">Yayındaki hikaye</h2>
          <p className="text-xs text-gray-500">Hikayeye gelen yanıtları asistan bu bilgiyle anlar.</p>
        </div>
        <div>
          <label htmlFor="dm-hikaye" className={ETIKET_SINIFI}>Hikayede ne anlatılıyor?</label>
          <textarea
            id="dm-hikaye"
            rows={3}
            value={konu}
            onChange={(e) => setKonu(e.target.value)}
            maxLength={3000}
            placeholder="Örn: Yırtık Galatasaray formalı çocuğumuz ve hasta dedesi için yatak isteyen kızımız"
            className={METIN_ALANI_SINIFI}
          />
        </div>
        <div>
          <label htmlFor="dm-akt-kmp" className={ETIKET_SINIFI}>Hangi kampanyaya ait?</label>
          <select id="dm-akt-kmp" value={kampanyaId} onChange={(e) => setKampanyaId(e.target.value)} className={ALAN_SINIFI}>
            <option value="">Seçilmedi</option>
            {kampanyalar.map((k) => (
              <option key={k.id} value={k.id}>{k.baslik}{k.durum === "tamamlandi" ? " (tamamlandı)" : ""}</option>
            ))}
          </select>
          <p className="mt-1 text-[11px] text-gray-500">Destek olmak isteyenler bu kampanyanın bağışçılarına eklenir.</p>
        </div>
        {(konu !== ayar.aktif_hikaye_konusu || kampanyaId !== ayar.aktif_kampanya_id) && (
          <button type="submit" disabled={kaydediliyor} className={`${BUTON.ana} w-full`}>
            <FontAwesomeIcon icon={kaydediliyor ? faSpinner : faFloppyDisk} spin={kaydediliyor} /> Kaydet
          </button>
        )}

      </form>

      <section className="min-w-0 space-y-3 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-gray-900">Asistanı deneyin</h2>
          {sohbet.length > 0 && (
            <button type="button" onClick={() => setSohbet([])} className="text-xs text-gray-500 hover:text-gray-700">Temizle</button>
          )}
        </div>
        <p className="text-xs text-gray-500">
          Bir takipçi gibi yazın, asistanın ne cevap vereceğini görün. Instagram&apos;a hiçbir şey gönderilmez. Kalp algılama:{" "}
          <b className={ayar.hikaye_isaret_modu ? "text-emerald-600" : "text-gray-600"}>{ayar.hikaye_isaret_modu ? "açık" : "kapalı"}</b>{" "}
          <button type="button" onClick={() => sekmeAc("ozet")} className="font-semibold text-orange-600 hover:text-orange-700">(değiştir)</button>
        </p>
        <div className="h-80 space-y-2 overflow-y-auto rounded-xl bg-slate-50 p-3 sm:h-96">
          {sohbet.length === 0 && <p className="py-10 text-center text-xs text-gray-400">Aşağıya bir mesaj yazın veya hazır örneklerden birine dokunun.</p>}
          {sohbet.map((b, i) => (
            <div key={i} className={`flex ${b.kim === "ben" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
                  b.kim === "ben"
                    ? "rounded-br-md bg-gray-800 text-white"
                    : b.hata
                      ? "rounded-bl-sm border border-red-100 bg-red-50 text-red-600"
                      : "rounded-bl-md bg-orange-500 text-white"
                }`}
              >
                {b.kim === "ben" && b.tur && b.tur !== "dm" && <span className="block text-[10px] font-semibold opacity-80">{TUR_ON_EKI[b.tur]}</span>}
                {b.metin}
                {b.kim === "ai" && !b.hata && (
                  <span className="mt-1 flex flex-wrap gap-1">
                    {b.isaret && <span className="rounded-full bg-rose-50 px-1.5 text-[10px] font-semibold text-rose-700">❤️ İşaret algılandı</span>}
                    {b.kategori && <span className={`rounded-full border px-1.5 text-[10px] font-semibold ${KATEGORI_ROZETI[b.kategori].sinif}`}>{KATEGORI_ROZETI[b.kategori].etiket}</span>}
                    {b.kampanya && <span className="rounded-full bg-orange-50 px-1.5 text-[10px] font-semibold text-orange-700">🎁 {b.kampanya}</span>}
                  </span>
                )}
                {b.devret && <span className="mt-1 block text-[11px] font-semibold text-white/90">Gerçekte cevap gönderilmez; mesaj size bırakılır.</span>}
                {b.kim === "ai" && !b.hata && b.soru && ogretilen !== i && (
                  <button type="button" onClick={() => setOgretilen(i)} className="mt-1.5 block text-[11px] font-semibold text-white/90 underline hover:text-white">
                    Doğrusunu öğret
                  </button>
                )}
                {b.kim === "ai" && b.soru && ogretilen === i && (
                  <div className="text-gray-800"><OgretFormu soru={b.soru} baslangic={b.devret ? "" : b.metin} kaydet={hafizayaKaydet} kapat={() => setOgretilen(null)} /></div>
                )}
              </div>
            </div>
          ))}
          {bekliyor && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-bl-sm border border-gray-200 bg-white px-3 py-2 text-xs text-gray-500">
                <FontAwesomeIcon icon={faSpinner} spin className="mr-1.5 text-orange-500" /> yazıyor…
              </div>
            </div>
          )}
          <div ref={sonRef} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-gray-500">Hazır örnek:</span>
          <button type="button" disabled={bekliyor} onClick={() => void testGonder("❤️", "hikaye_yaniti")} className="rounded-full bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50">❤️ hikayeye kalp</button>
          <button type="button" disabled={bekliyor} onClick={() => void testGonder("ben", "hikaye_yaniti")} className="rounded-full bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-200 disabled:opacity-50">&quot;ben&quot;</button>
          <button type="button" disabled={bekliyor} onClick={() => void testGonder("Nasıl bağış yapabilirim?", "dm")} className="rounded-full bg-gray-100 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-200 disabled:opacity-50">Nasıl bağış yaparım?</button>
          <label className="ml-auto flex items-center gap-1.5 text-[11px] text-gray-600">
            <input type="checkbox" checked={yorumModu} onChange={(e) => setYorumModu(e.target.checked)} /> Yorum gibi dene
          </label>
        </div>
        <form onSubmit={formGonder} className="flex min-w-0 gap-2">
          <input value={testMesaj} onChange={(e) => setTestMesaj(e.target.value)} placeholder={yorumModu ? "Gönderiye yorum yazın…" : "Mesaj yazın…"} maxLength={2000} aria-label="Test mesajı" className={ALAN_SINIFI} />
          <button type="submit" disabled={bekliyor || !testMesaj.trim()} aria-label="Gönder" className="ui-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange-500 text-white hover:bg-orange-600 disabled:opacity-40">
            <FontAwesomeIcon icon={faPaperPlane} />
          </button>
        </form>
      </section>
    </div>
  );
}
