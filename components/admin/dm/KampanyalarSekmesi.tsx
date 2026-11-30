"use client";

import { useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faChevronDown,
  faEye,
  faFloppyDisk,
  faImage,
  faPaperPlane,
  faPlus,
  faSpinner,
  faTrash,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { adminIstek, dosyaYukle, hataMesaji } from "@/lib/adminApi";
import { ALAN_SINIFI, BUTON, ETIKET_SINIFI, METIN_ALANI_SINIFI, tarihBicimle, useBildirim } from "@/components/admin/ortak";
import { kisiAdi, type AyarKaydet, type Ayarlar, type Kampanya, type Kisi } from "@/components/admin/dm/tipler";

type Sonuc = { kisi_id: string; username: string; basarili: boolean; mesaj?: string; hata?: string };

function KampanyaKarti({
  kampanya,
  aktif,
  kisiler,
  kampanyalariAyarla,
  kampanyaYerlestir,
  aktifYap,
}: {
  kampanya: Kampanya;
  aktif: boolean;
  kisiler: Kisi[];
  kampanyalariAyarla: (k: Kampanya[]) => void;
  kampanyaYerlestir: (k: Kampanya) => void;
  aktifYap: () => void;
}) {
  const bildir = useBildirim();
  const [acik, setAcik] = useState(false);
  const [taslak, setTaslak] = useState({
    baslik: kampanya.baslik,
    cocuk_bilgisi: kampanya.cocuk_bilgisi,
    tesekkur_mesaji_sablonu: kampanya.tesekkur_mesaji_sablonu,
  });
  const [mesgul, setMesgul] = useState<string | null>(null);
  const [ilerleme, setIlerleme] = useState<{ gonderilen: number; toplam: number } | null>(null);
  const [sonuclar, setSonuclar] = useState<Sonuc[]>([]);
  const [onizleme, setOnizleme] = useState<string | null>(null);

  const kisiBul = (id: string) => kisiler.find((k) => k.id === id);
  const bekleyen = kampanya.bagisci_id_listesi.filter((id) => !kampanya.tesekkur_gonderilenler.includes(id));

  const istek = async (govde: Record<string, unknown>, basari?: string) => {
    try {
      const veri = await adminIstek<{ kampanyalar: Kampanya[] }>("dm-kampanyalar", { method: "POST", body: { id: kampanya.id, ...govde } });
      kampanyalariAyarla(veri.kampanyalar);
      if (basari) bildir(basari, "basari");
      return true;
    } catch (err) {
      bildir(hataMesaji(err), "hata");
      return false;
    }
  };

  const kaydet = async (e: FormEvent) => {
    e.preventDefault();
    setMesgul("kaydet");
    await istek({ islem: "guncelle", ...taslak }, "Kampanya kaydedildi.");
    setMesgul(null);
  };

  const gorselYukle = async (dosyalar: FileList | null) => {
    if (!dosyalar?.length) return;
    setMesgul("yukle");
    try {
      const urller: string[] = [];
      for (const dosya of Array.from(dosyalar).slice(0, 10 - kampanya.teslimat_gorselleri.length)) {
        urller.push(await dosyaYukle("dm-teslimat", dosya));
      }
      await istek({ islem: "guncelle", teslimat_gorselleri: [...kampanya.teslimat_gorselleri, ...urller] }, `${urller.length} fotoğraf yüklendi.`);
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    } finally {
      setMesgul(null);
    }
  };

  const onizle = async () => {
    setMesgul("onizle");
    try {
      const veri = await adminIstek<{ onizleme: string; kisi: string | null }>("dm-campaign-notify", {
        method: "POST",
        body: { kampanya_id: kampanya.id, onizleme: true },
      });
      setOnizleme(`${veri.kisi ? `(${veri.kisi} için örnek)\n` : ""}${veri.onizleme}`);
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    } finally {
      setMesgul(null);
    }
  };

  const gonder = async () => {
    if (bekleyen.length === 0) return;
    if (!window.confirm(`${bekleyen.length} bağışçıya kişisel teşekkür mesajı ve ${kampanya.teslimat_gorselleri.length} fotoğraf DM olarak gönderilecek. Onaylıyor musunuz?`)) return;
    setMesgul("gonder");
    setSonuclar([]);
    const toplam = bekleyen.length;
    const atla: string[] = [];
    let gonderilen = 0;
    setIlerleme({ gonderilen, toplam });
    try {
      // Sunucu her çağrıda birkaç kişi işler; kalan bitene kadar tekrar çağrılır.
      for (let tur = 0; tur < 500; tur++) {
        const veri = await adminIstek<{ sonuclar: Sonuc[]; kalan: number; kampanya: Kampanya }>("dm-campaign-notify", {
          method: "POST",
          body: { kampanya_id: kampanya.id, atla },
        });
        veri.sonuclar.forEach((s) => !s.basarili && atla.push(s.kisi_id));
        gonderilen += veri.sonuclar.length;
        setSonuclar((s) => [...s, ...veri.sonuclar]);
        setIlerleme({ gonderilen, toplam });
        kampanyaYerlestir(veri.kampanya);
        if (veri.kalan === 0 || veri.sonuclar.length === 0) break;
      }
      bildir(atla.length ? `Gönderim bitti, ${atla.length} kişide hata oluştu.` : "Tüm bağışçılara teşekkür ve fotoğraflar gönderildi 🤍", atla.length ? "hata" : "basari");
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    } finally {
      setMesgul(null);
    }
  };

  return (
    <li className={`min-w-0 rounded-2xl border bg-white ${aktif ? "border-orange-300 ring-1 ring-orange-200" : "border-gray-200"}`}>
      <button type="button" onClick={() => setAcik((a) => !a)} aria-expanded={acik} className="ui-focus flex w-full min-w-0 items-center gap-3 p-3.5 text-left">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-bold text-gray-800">{kampanya.baslik}</span>
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${kampanya.durum === "tamamlandi" ? "border-emerald-100 bg-emerald-50 text-emerald-700" : "border-amber-100 bg-amber-50 text-amber-700"}`}>
              {kampanya.durum === "tamamlandi" ? "✅ Tamamlandı" : "⏳ Hazırlık"}
            </span>
            {aktif && <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[10px] font-semibold text-white">Aktif hikaye</span>}
          </span>
          <span className="mt-0.5 block text-[11px] text-gray-500">
            🤍 {kampanya.bagisci_id_listesi.length} bağışçı · 📤 {kampanya.tesekkur_gonderilenler.length} teşekkür gönderildi · 📷 {kampanya.teslimat_gorselleri.length} fotoğraf
          </span>
        </span>
        <FontAwesomeIcon icon={faChevronDown} className={`shrink-0 text-xs text-gray-400 transition-transform ${acik ? "rotate-180" : ""}`} />
      </button>

      {acik && (
        <div className="space-y-4 border-t border-gray-100 p-3.5">
          <div className="flex flex-wrap gap-2">
            {!aktif && (
              <button type="button" onClick={aktifYap} className={BUTON.ikincil}>⭐ Aktif hikaye kampanyası yap</button>
            )}
            <button
              type="button"
              onClick={() => void istek({ islem: "guncelle", durum: kampanya.durum === "tamamlandi" ? "hazirlik" : "tamamlandi" })}
              className={BUTON.ikincil}
            >
              {kampanya.durum === "tamamlandi" ? "⏳ Hazırlığa al" : "✅ Tamamlandı olarak işaretle"}
            </button>
            <button
              type="button"
              onClick={() => window.confirm("Bu kampanya silinsin mi?") && void istek({ islem: "sil" }, "Kampanya silindi.")}
              className={BUTON.tehlike}
            >
              <FontAwesomeIcon icon={faTrash} /> Sil
            </button>
          </div>

          <form onSubmit={kaydet} className="space-y-2.5">
            <div>
              <label className={ETIKET_SINIFI} htmlFor={`b-${kampanya.id}`}>Başlık</label>
              <input id={`b-${kampanya.id}`} value={taslak.baslik} onChange={(e) => setTaslak({ ...taslak, baslik: e.target.value })} maxLength={200} className={ALAN_SINIFI} />
            </div>
            <div>
              <label className={ETIKET_SINIFI} htmlFor={`c-${kampanya.id}`}>Çocuk / ihtiyaç bilgisi (AI bunu bilir)</label>
              <textarea id={`c-${kampanya.id}`} value={taslak.cocuk_bilgisi} onChange={(e) => setTaslak({ ...taslak, cocuk_bilgisi: e.target.value })} rows={2} maxLength={3000} className={METIN_ALANI_SINIFI} />
            </div>
            <div>
              <label className={ETIKET_SINIFI} htmlFor={`t-${kampanya.id}`}>Teşekkür mesajı şablonu (AI kişiye özel hale getirir)</label>
              <textarea id={`t-${kampanya.id}`} value={taslak.tesekkur_mesaji_sablonu} onChange={(e) => setTaslak({ ...taslak, tesekkur_mesaji_sablonu: e.target.value })} rows={3} maxLength={2000} className={METIN_ALANI_SINIFI} />
            </div>
            <button type="submit" disabled={mesgul !== null} className={`${BUTON.ana} h-9`}>
              <FontAwesomeIcon icon={mesgul === "kaydet" ? faSpinner : faFloppyDisk} spin={mesgul === "kaydet"} /> Kaydet
            </button>
          </form>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-gray-700">📷 Teslimat fotoğrafları (yardım ulaştığında)</p>
            <div className="flex flex-wrap gap-2">
              {kampanya.teslimat_gorselleri.map((url) => (
                <div key={url} className="relative h-20 w-20 overflow-hidden rounded-xl border border-gray-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="Teslimat fotoğrafı" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => void istek({ islem: "guncelle", teslimat_gorselleri: kampanya.teslimat_gorselleri.filter((u) => u !== url) })}
                    aria-label="Fotoğrafı kaldır"
                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-[10px] text-white"
                  >
                    <FontAwesomeIcon icon={faXmark} />
                  </button>
                </div>
              ))}
              {kampanya.teslimat_gorselleri.length < 10 && (
                <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-gray-300 text-[10px] text-gray-500 hover:bg-gray-50">
                  <FontAwesomeIcon icon={mesgul === "yukle" ? faSpinner : faImage} spin={mesgul === "yukle"} className="text-base" />
                  Fotoğraf ekle
                  <input type="file" accept="image/jpeg,image/png" multiple className="hidden" disabled={mesgul !== null} onChange={(e) => { void gorselYukle(e.target.files); e.target.value = ""; }} />
                </label>
              )}
            </div>
            <p className="text-[11px] text-gray-500">JPG veya PNG. Instagram yalnızca son 24 saatte size yazmış kişilere mesaj göndermeye izin verir; daha eski konuşmalarda gönderim hata verebilir.</p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-gray-700">🤍 Bağışçılar ({kampanya.bagisci_id_listesi.length})</p>
            {kampanya.bagisci_id_listesi.length === 0 ? (
              <p className="text-[11px] text-gray-400">Henüz bağışçı yok. Hikaye işareti bırakanlar ve bağış niyeti gösterenler aktif kampanyaya otomatik eklenir.</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {kampanya.bagisci_id_listesi.map((id) => {
                  const k = kisiBul(id);
                  const gitti = kampanya.tesekkur_gonderilenler.includes(id);
                  return (
                    <li key={id} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${gitti ? "border-emerald-100 bg-emerald-50 text-emerald-700" : "border-gray-200 bg-gray-50 text-gray-700"}`}>
                      {gitti && "✓ "}
                      {k ? kisiAdi(k) : id}
                      <button type="button" onClick={() => void istek({ islem: "bagisci_cikar", kisi_id: id })} aria-label="Bağışçıyı çıkar" className="text-gray-400 hover:text-red-600">×</button>
                    </li>
                  );
                })}
              </ul>
            )}
            <select
              value=""
              onChange={(e) => e.target.value && void istek({ islem: "bagisci_ekle", kisi_id: e.target.value }, "Bağışçı eklendi.")}
              aria-label="Bağışçı ekle"
              className="h-8 w-full max-w-xs rounded-lg border border-dashed border-gray-300 bg-white px-2 text-xs text-gray-600"
            >
              <option value="">+ Kişi listesinden bağışçı ekle</option>
              {kisiler.filter((k) => !kampanya.bagisci_id_listesi.includes(k.id)).slice(0, 300).map((k) => (
                <option key={k.id} value={k.id}>{kisiAdi(k)}{k.kategori === "bagisci" ? " 🤍" : ""}</option>
              ))}
            </select>
          </div>

          <div className="space-y-2 rounded-xl border border-orange-100 bg-orange-50/50 p-3">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void onizle()} disabled={mesgul !== null} className={BUTON.ikincil}>
                <FontAwesomeIcon icon={mesgul === "onizle" ? faSpinner : faEye} spin={mesgul === "onizle"} /> Mesajı Önizle
              </button>
              <button
                type="button"
                onClick={() => void gonder()}
                disabled={mesgul !== null || bekleyen.length === 0 || kampanya.teslimat_gorselleri.length === 0}
                className={BUTON.ana}
              >
                <FontAwesomeIcon icon={mesgul === "gonder" ? faSpinner : faPaperPlane} spin={mesgul === "gonder"} />
                📤 Bağışçılara Görselleri Gönder ve Teşekkür Et ({bekleyen.length})
              </button>
              {kampanya.tesekkur_gonderilenler.length > 0 && (
                <button
                  type="button"
                  onClick={() => window.confirm("Gönderim kaydı sıfırlansın mı? Herkese yeniden gönderilebilir hale gelir.") && void istek({ islem: "gonderimi_sifirla" }, "Gönderim kaydı sıfırlandı.")}
                  className="text-[11px] text-gray-500 underline"
                >
                  Gönderim kaydını sıfırla
                </button>
              )}
            </div>
            {kampanya.teslimat_gorselleri.length === 0 && <p className="text-[11px] text-amber-700">Göndermek için önce teslimat fotoğrafı yükleyin.</p>}
            {onizleme && <p className="whitespace-pre-wrap break-words rounded-xl bg-white p-2.5 text-xs text-gray-700">{onizleme}</p>}
            {ilerleme && (
              <div>
                <div className="h-2 overflow-hidden rounded-full bg-white">
                  <div className="h-full bg-gradient-to-r from-orange-500 to-red-500 transition-all" style={{ width: `${ilerleme.toplam ? (ilerleme.gonderilen / ilerleme.toplam) * 100 : 100}%` }} />
                </div>
                <p className="mt-1 text-[11px] text-gray-600">{ilerleme.gonderilen} / {ilerleme.toplam} işlendi</p>
              </div>
            )}
            {sonuclar.length > 0 && (
              <ul className="max-h-48 space-y-1 overflow-y-auto text-[11px]">
                {sonuclar.map((s) => (
                  <li key={s.kisi_id} className={`break-words ${s.basarili ? "text-emerald-700" : "text-red-600"}`}>
                    {s.basarili ? "✓" : "✗"} {s.username}{s.hata ? ` — ${s.hata}` : ""}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-[10px] text-gray-400">Oluşturulma: {tarihBicimle(kampanya.created_at)} · Kimlik: {kampanya.id}</p>
        </div>
      )}
    </li>
  );
}

export default function KampanyalarSekmesi({
  kampanyalar,
  setKampanyalar,
  kisiler,
  ayar,
  ayarKaydet,
}: {
  kampanyalar: Kampanya[];
  setKampanyalar: Dispatch<SetStateAction<Kampanya[]>>;
  kisiler: Kisi[];
  ayar: Ayarlar;
  ayarKaydet: AyarKaydet;
}) {
  const bildir = useBildirim();
  const [yeni, setYeni] = useState({ baslik: "", cocuk_bilgisi: "", tesekkur_mesaji_sablonu: "" });
  const [ekleniyor, setEkleniyor] = useState(false);

  const kampanyaYerlestir = (gelen: Kampanya) =>
    setKampanyalar((liste) => liste.map((k) => (k.id === gelen.id ? gelen : k)));

  const ekle = async (e: FormEvent) => {
    e.preventDefault();
    if (!yeni.baslik.trim()) return;
    setEkleniyor(true);
    try {
      const veri = await adminIstek<{ kampanyalar: Kampanya[] }>("dm-kampanyalar", { method: "POST", body: { islem: "ekle", ...yeni } });
      setKampanyalar(veri.kampanyalar);
      setYeni({ baslik: "", cocuk_bilgisi: "", tesekkur_mesaji_sablonu: "" });
      bildir("Yeni çocuk etkinliği eklendi.", "basari");
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    } finally {
      setEkleniyor(false);
    }
  };

  return (
    <div className="min-w-0 space-y-3">
      <section className="donation-panel space-y-2 p-4">
        <h3 className="text-sm font-bold text-gray-800">🎁 Çocuk Kampanyaları & Fotoğraflı Teşekkür</h3>
        <p className="text-[11px] text-gray-500">
          Bağış niyeti gösteren veya hikayeye işaret bırakan takipçiler, AI tarafından ilgili kampanyaya (yoksa &quot;aktif hikaye&quot;
          kampanyasına) otomatik eklenir. Yardım ulaştığında fotoğrafları yükleyip tek tuşla tüm bağışçılara kişisel teşekkür gönderin.
        </p>
      </section>

      <ul className="space-y-2">
        {kampanyalar.map((k) => (
          <KampanyaKarti
            key={k.id}
            kampanya={k}
            aktif={ayar.aktif_kampanya_id === k.id}
            kisiler={kisiler}
            kampanyalariAyarla={setKampanyalar}
            kampanyaYerlestir={kampanyaYerlestir}
            aktifYap={() => void ayarKaydet({ aktif_kampanya_id: k.id }, `"${k.baslik}" aktif hikaye kampanyası yapıldı.`)}
          />
        ))}
      </ul>

      <form onSubmit={ekle} className="donation-panel space-y-2 p-4">
        <p className="text-sm font-bold text-gray-800">➕ Yeni Çocuk Etkinliği</p>
        <input value={yeni.baslik} onChange={(e) => setYeni({ ...yeni, baslik: e.target.value })} maxLength={200} placeholder="Başlık (örn: Kışlık Bot Bekleyen Kardeşler)" aria-label="Başlık" className={ALAN_SINIFI} />
        <textarea value={yeni.cocuk_bilgisi} onChange={(e) => setYeni({ ...yeni, cocuk_bilgisi: e.target.value })} rows={2} maxLength={3000} placeholder="Çocuk / ihtiyaç bilgisi" aria-label="Çocuk bilgisi" className={METIN_ALANI_SINIFI} />
        <textarea value={yeni.tesekkur_mesaji_sablonu} onChange={(e) => setYeni({ ...yeni, tesekkur_mesaji_sablonu: e.target.value })} rows={2} maxLength={2000} placeholder="Teşekkür mesajı şablonu" aria-label="Teşekkür şablonu" className={METIN_ALANI_SINIFI} />
        <button type="submit" disabled={ekleniyor || !yeni.baslik.trim()} className={`${BUTON.ana} w-full`}>
          <FontAwesomeIcon icon={ekleniyor ? faSpinner : faPlus} spin={ekleniyor} /> Etkinlik Ekle
        </button>
      </form>
    </div>
  );
}
