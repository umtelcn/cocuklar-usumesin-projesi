"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faFloppyDisk, faPaperPlane, faSpinner } from "@fortawesome/free-solid-svg-icons";
import { erisimAnahtari, hataMesaji } from "@/lib/adminApi";
import { BUTON, Dugme, ETIKET_SINIFI, METIN_ALANI_SINIFI, ALAN_SINIFI } from "@/components/admin/ortak";
import { OgretFormu } from "@/components/admin/dm/parcalar";
import { KATEGORI_ROZETI, type AyarKaydet, type Ayarlar, type Kampanya, type Kategori } from "@/components/admin/dm/tipler";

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
}: {
  ayar: Ayarlar;
  kampanyalar: Kampanya[];
  ayarKaydet: AyarKaydet;
  hafizayaKaydet: (soru: string, cevap: string) => Promise<boolean>;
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
    <div className="min-w-0 space-y-3">
      <form onSubmit={kaydet} className="donation-panel min-w-0 space-y-4 p-4">
        <h3 className="text-sm font-bold text-gray-800">📲 Aktif Hikaye / Gönderi</h3>
        <div>
          <label htmlFor="dm-hikaye" className={ETIKET_SINIFI}>Şu an yayında olan hikaye / gönderi</label>
          <textarea
            id="dm-hikaye"
            rows={3}
            value={konu}
            onChange={(e) => setKonu(e.target.value)}
            maxLength={3000}
            placeholder="Örn: Yırtık Galatasaray formalı çocuğumuz ve hasta dedesi için yatak isteyen kızımız"
            className={METIN_ALANI_SINIFI}
          />
          <p className="mt-1 text-[11px] text-gray-500">Hikayeye gelen yanıtlar ve &quot;ne yapıyorsunuz&quot; soruları bu bilgiyle cevaplanır.</p>
        </div>
        <div>
          <label htmlFor="dm-akt-kmp" className={ETIKET_SINIFI}>Bu hikayenin kampanyası (yeni bağışçılar buraya eklenir)</label>
          <select id="dm-akt-kmp" value={kampanyaId} onChange={(e) => setKampanyaId(e.target.value)} className={ALAN_SINIFI}>
            <option value="">— Kampanya seçilmedi —</option>
            {kampanyalar.map((k) => (
              <option key={k.id} value={k.id}>{k.baslik}{k.durum === "tamamlandi" ? " (tamamlandı)" : ""}</option>
            ))}
          </select>
        </div>
        <button type="submit" disabled={kaydediliyor} className={`${BUTON.ana} w-full`}>
          <FontAwesomeIcon icon={kaydediliyor ? faSpinner : faFloppyDisk} spin={kaydediliyor} /> Hikaye Bilgisini Kaydet
        </button>

        <div className="flex min-w-0 items-start justify-between gap-3 rounded-xl border border-rose-100 bg-rose-50/60 p-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-800">Hikayeye ❤️ / İşaret Bırakanları Bağış İsteği Olarak Algıla</p>
            <p className="text-[11px] text-gray-600">
              Açıkken takipçi yalnızca kalp (❤️ 🤍 🌸 🙌), emoji veya &quot;ben&quot;, &quot;destek&quot;, &quot;+&quot; yazarsa AI bunu hikayedeki
              çocuğa destek isteği sayar; samimi teşekkür + bağış linki + Ziraat IBAN gönderir ve kişiyi aktif kampanyaya ekler.
            </p>
          </div>
          <Dugme acik={ayar.hikaye_isaret_modu} degistir={(v) => void ayarKaydet({ hikaye_isaret_modu: v }, v ? "İşaret algılama açıldı." : "İşaret algılama kapatıldı.")} etiket="Hikaye işaret modu" />
        </div>

        <div className="flex min-w-0 items-start justify-between gap-3 rounded-xl border border-gray-200 p-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-800">💬 Yorum Cevaplayıcı</p>
            <p className="text-[11px] text-gray-600">Gönderilerimize gelen yorumlara kısa, herkese açık cevap verir (IBAN yazmaz, DM&apos;e yönlendirir).</p>
          </div>
          <Dugme acik={ayar.yorum_cevapla_aktif} degistir={(v) => void ayarKaydet({ yorum_cevapla_aktif: v }, v ? "Yorum cevaplayıcı başlatıldı." : "Yorum cevaplayıcı durduruldu.")} etiket="Yorum cevaplayıcı" />
        </div>
      </form>

      <section className="donation-panel min-w-0 space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-gray-800">🧪 Canlı Simülasyon Test Sohbeti</h3>
          {sohbet.length > 0 && (
            <button type="button" onClick={() => setSohbet([])} className="text-xs text-gray-500 hover:text-gray-700">Temizle</button>
          )}
        </div>
        <p className="text-[11px] text-gray-500">Kayıtlı ayarlarla çalışır; Instagram&apos;a mesaj gönderilmez, CRM&apos;e kayıt yazılmaz.</p>
        <div className="max-h-96 min-h-[140px] space-y-2 overflow-y-auto rounded-xl bg-gray-50 p-3">
          {sohbet.length === 0 && <p className="py-6 text-center text-xs text-gray-400">Bir takipçi gibi yazın veya ❤️ hikaye yanıtı gönderin…</p>}
          {sohbet.map((b, i) => (
            <div key={i} className={`flex ${b.kim === "ben" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
                  b.kim === "ben"
                    ? "rounded-br-sm bg-gradient-to-r from-orange-500 to-red-500 text-white"
                    : b.hata
                      ? "rounded-bl-sm border border-red-100 bg-red-50 text-red-600"
                      : "rounded-bl-sm border border-gray-200 bg-white text-gray-800"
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
                {b.devret && <span className="mt-1 block text-[10px] font-semibold text-amber-600">Gerçekte cevap gönderilmez, ⚠️ yöneticiye bırakılır.</span>}
                {b.kim === "ai" && !b.hata && b.soru && ogretilen !== i && (
                  <button type="button" onClick={() => setOgretilen(i)} className="mt-1.5 block text-[11px] font-semibold text-orange-600 hover:text-orange-700">
                    ✏️ Doğrusunu Öğret
                  </button>
                )}
                {b.kim === "ai" && b.soru && ogretilen === i && (
                  <OgretFormu soru={b.soru} baslangic={b.devret ? "" : b.metin} kaydet={hafizayaKaydet} kapat={() => setOgretilen(null)} />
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

        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={bekliyor} onClick={() => void testGonder("❤️", "hikaye_yaniti")} className={BUTON.ikincil}>❤️ Hikaye Yanıtı Gönder</button>
          <button type="button" disabled={bekliyor} onClick={() => void testGonder("ben", "hikaye_yaniti")} className={BUTON.ikincil}>&quot;ben&quot; yanıtı</button>
          <button type="button" disabled={bekliyor} onClick={() => void testGonder("🙌🤍", "dm")} className={BUTON.ikincil}>🙌🤍 DM</button>
          <label className="ml-auto flex items-center gap-1.5 text-[11px] text-gray-600">
            <input type="checkbox" checked={yorumModu} onChange={(e) => setYorumModu(e.target.checked)} /> Yorum olarak test et
          </label>
        </div>
        <form onSubmit={formGonder} className="flex min-w-0 gap-2">
          <input value={testMesaj} onChange={(e) => setTestMesaj(e.target.value)} placeholder={yorumModu ? "Gönderiye yorum yazın…" : "Mesaj yazın…"} maxLength={2000} aria-label="Test mesajı" className={ALAN_SINIFI} />
          <button type="submit" disabled={bekliyor || !testMesaj.trim()} aria-label="Gönder" className={`${BUTON.ana} shrink-0`}>
            <FontAwesomeIcon icon={faPaperPlane} />
          </button>
        </form>
      </section>
    </div>
  );
}
