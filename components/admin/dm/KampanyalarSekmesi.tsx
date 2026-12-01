"use client";

import { useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowLeft,
  faCamera,
  faCheck,
  faEye,
  faPaperPlane,
  faPlus,
  faSpinner,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { adminIstek, dosyaYukle, hataMesaji } from "@/lib/adminApi";
import { ALAN_SINIFI, BUTON, ETIKET_SINIFI, METIN_ALANI_SINIFI, useBildirim } from "@/components/admin/ortak";
import { kisiAdi, type AyarKaydet, type Ayarlar, type Kampanya, type Kisi } from "@/components/admin/dm/tipler";

type Sonuc = { kisi_id: string; username: string; basarili: boolean; mesaj?: string; hata?: string };

function Adim({ no, baslik, aciklama, tamam, children }: { no: number; baslik: string; aciklama: string; tamam?: boolean; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="mb-4 flex gap-3">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${tamam ? "bg-emerald-500 text-white" : "bg-orange-100 text-orange-700"}`}>
          {tamam ? <FontAwesomeIcon icon={faCheck} /> : no}
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-gray-900">{baslik}</h3>
          <p className="text-xs text-gray-500">{aciklama}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function DurumRozeti({ kampanya, aktif }: { kampanya: Kampanya; aktif: boolean }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${kampanya.durum === "tamamlandi" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
        {kampanya.durum === "tamamlandi" ? "Tamamlandı" : "Devam ediyor"}
      </span>
      {aktif && <span className="rounded-full bg-orange-500 px-2 py-0.5 text-[11px] font-semibold text-white">Yayındaki hikaye</span>}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Kampanya detayı                                                     */
/* ------------------------------------------------------------------ */

function KampanyaDetayi({
  kampanya,
  aktif,
  kisiler,
  listeyiAyarla,
  yerlestir,
  aktifYap,
  geri,
}: {
  kampanya: Kampanya;
  aktif: boolean;
  kisiler: Kisi[];
  listeyiAyarla: (k: Kampanya[]) => void;
  yerlestir: (k: Kampanya) => void;
  aktifYap: () => void;
  geri: () => void;
}) {
  const bildir = useBildirim();
  const [taslak, setTaslak] = useState({
    baslik: kampanya.baslik,
    cocuk_bilgisi: kampanya.cocuk_bilgisi,
    tesekkur_mesaji_sablonu: kampanya.tesekkur_mesaji_sablonu,
  });
  const [mesgul, setMesgul] = useState<string | null>(null);
  const [ilerleme, setIlerleme] = useState<{ islenen: number; toplam: number } | null>(null);
  const [sonuclar, setSonuclar] = useState<Sonuc[]>([]);
  const [onizleme, setOnizleme] = useState<string | null>(null);

  const kisiBul = (id: string) => kisiler.find((k) => k.id === id);
  const bekleyen = kampanya.bagisci_id_listesi.filter((id) => !kampanya.tesekkur_gonderilenler.includes(id));
  const degisti =
    taslak.baslik !== kampanya.baslik ||
    taslak.cocuk_bilgisi !== kampanya.cocuk_bilgisi ||
    taslak.tesekkur_mesaji_sablonu !== kampanya.tesekkur_mesaji_sablonu;

  const istek = async (govde: Record<string, unknown>, basari?: string) => {
    try {
      const veri = await adminIstek<{ kampanyalar: Kampanya[] }>("dm-kampanyalar", { method: "POST", body: { id: kampanya.id, ...govde } });
      listeyiAyarla(veri.kampanyalar);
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
    await istek({ islem: "guncelle", ...taslak }, "Kaydedildi.");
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
      await istek({ islem: "guncelle", teslimat_gorselleri: [...kampanya.teslimat_gorselleri, ...urller] }, `${urller.length} fotoğraf eklendi.`);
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
      setOnizleme(veri.onizleme);
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    } finally {
      setMesgul(null);
    }
  };

  const gonder = async () => {
    if (bekleyen.length === 0) return;
    if (!window.confirm(`${bekleyen.length} bağışçıya kişisel bir teşekkür mesajı ve ${kampanya.teslimat_gorselleri.length} fotoğraf gönderilecek. Onaylıyor musunuz?`)) return;
    setMesgul("gonder");
    setSonuclar([]);
    const toplam = bekleyen.length;
    const atla: string[] = [];
    let islenen = 0;
    setIlerleme({ islenen, toplam });
    try {
      // Sunucu her çağrıda birkaç kişi işler; bitene kadar tekrar çağrılır.
      for (let tur = 0; tur < 500; tur++) {
        const veri = await adminIstek<{ sonuclar: Sonuc[]; kalan: number; kampanya: Kampanya }>("dm-campaign-notify", {
          method: "POST",
          body: { kampanya_id: kampanya.id, atla },
        });
        veri.sonuclar.forEach((s) => !s.basarili && atla.push(s.kisi_id));
        islenen += veri.sonuclar.length;
        setSonuclar((s) => [...s, ...veri.sonuclar]);
        setIlerleme({ islenen, toplam });
        yerlestir(veri.kampanya);
        if (veri.kalan === 0 || veri.sonuclar.length === 0) break;
      }
      bildir(atla.length ? `Bitti. ${atla.length} kişiye gönderilemedi.` : "Tüm bağışçılara gönderildi 🤍", atla.length ? "hata" : "basari");
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    } finally {
      setMesgul(null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <button type="button" onClick={geri} className="ui-focus mb-3 inline-flex items-center gap-2 rounded-lg text-sm font-medium text-gray-600 hover:text-gray-900">
          <FontAwesomeIcon icon={faArrowLeft} /> Kampanyalar
        </button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-gray-900">{kampanya.baslik}</h2>
            <div className="mt-1"><DurumRozeti kampanya={kampanya} aktif={aktif} /></div>
          </div>
          <div className="flex flex-wrap gap-2">
            {!aktif && <button type="button" onClick={aktifYap} className={BUTON.ikincil}>Yayındaki hikaye yap</button>}
            <button
              type="button"
              onClick={() => void istek({ islem: "guncelle", durum: kampanya.durum === "tamamlandi" ? "hazirlik" : "tamamlandi" })}
              className={BUTON.ikincil}
            >
              {kampanya.durum === "tamamlandi" ? "Devam ediyor yap" : "Tamamlandı yap"}
            </button>
          </div>
        </div>
      </div>

      <Adim no={1} baslik="Kampanya bilgileri" aciklama="Asistan bu bilgiyle takipçilere çocuğu anlatır.">
        <form onSubmit={kaydet} className="space-y-3">
          <div>
            <label className={ETIKET_SINIFI} htmlFor="k-baslik">Başlık</label>
            <input id="k-baslik" value={taslak.baslik} onChange={(e) => setTaslak({ ...taslak, baslik: e.target.value })} maxLength={200} className={ALAN_SINIFI} />
          </div>
          <div>
            <label className={ETIKET_SINIFI} htmlFor="k-cocuk">Çocuk ve ihtiyacı</label>
            <textarea id="k-cocuk" value={taslak.cocuk_bilgisi} onChange={(e) => setTaslak({ ...taslak, cocuk_bilgisi: e.target.value })} rows={3} maxLength={3000} className={METIN_ALANI_SINIFI} />
          </div>
          <div>
            <label className={ETIKET_SINIFI} htmlFor="k-sablon">Teşekkür mesajı</label>
            <textarea id="k-sablon" value={taslak.tesekkur_mesaji_sablonu} onChange={(e) => setTaslak({ ...taslak, tesekkur_mesaji_sablonu: e.target.value })} rows={3} maxLength={2000} className={METIN_ALANI_SINIFI} />
            <p className="mt-1 text-[11px] text-gray-500">Asistan bu metni her bağışçıya göre kişiselleştirir.</p>
          </div>
          {degisti && (
            <button type="submit" disabled={mesgul !== null} className={BUTON.ana}>
              {mesgul === "kaydet" && <FontAwesomeIcon icon={faSpinner} spin />} Değişiklikleri kaydet
            </button>
          )}
        </form>
      </Adim>

      <Adim no={2} baslik="Teslimat fotoğrafları" aciklama="Yardım ulaştığında çekilen fotoğraflar (JPG veya PNG, en fazla 10)." tamam={kampanya.teslimat_gorselleri.length > 0}>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {kampanya.teslimat_gorselleri.map((url) => (
            <div key={url} className="relative aspect-square overflow-hidden rounded-xl bg-gray-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="Teslimat fotoğrafı" className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => void istek({ islem: "guncelle", teslimat_gorselleri: kampanya.teslimat_gorselleri.filter((u) => u !== url) })}
                aria-label="Fotoğrafı kaldır"
                className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-xs text-white hover:bg-black/80"
              >
                <FontAwesomeIcon icon={faXmark} />
              </button>
            </div>
          ))}
          {kampanya.teslimat_gorselleri.length < 10 && (
            <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-gray-300 text-xs font-medium text-gray-500 hover:border-orange-300 hover:bg-orange-50/50 hover:text-orange-600">
              <FontAwesomeIcon icon={mesgul === "yukle" ? faSpinner : faCamera} spin={mesgul === "yukle"} className="text-xl" />
              Ekle
              <input type="file" accept="image/jpeg,image/png" multiple className="hidden" disabled={mesgul !== null} onChange={(e) => { void gorselYukle(e.target.files); e.target.value = ""; }} />
            </label>
          )}
        </div>
      </Adim>

      <Adim no={3} baslik={`Bağışçılar (${kampanya.bagisci_id_listesi.length})`} aciklama="Destek olmak isteyenler asistan tarafından otomatik eklenir. Elle de ekleyebilirsiniz." tamam={kampanya.bagisci_id_listesi.length > 0}>
        {kampanya.bagisci_id_listesi.length === 0 ? (
          <p className="rounded-xl bg-gray-50 p-3 text-xs text-gray-500">Henüz bağışçı yok.</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {kampanya.bagisci_id_listesi.map((id) => {
              const k = kisiBul(id);
              const gitti = kampanya.tesekkur_gonderilenler.includes(id);
              return (
                <li key={id} className={`inline-flex items-center gap-1.5 rounded-full py-1 pl-3 pr-1.5 text-xs ${gitti ? "bg-emerald-50 text-emerald-800" : "bg-gray-100 text-gray-700"}`}>
                  {gitti && <FontAwesomeIcon icon={faCheck} className="text-[10px]" />}
                  {k ? kisiAdi(k) : id}
                  <button type="button" onClick={() => void istek({ islem: "bagisci_cikar", kisi_id: id })} aria-label="Çıkar" className="flex h-5 w-5 items-center justify-center rounded-full text-gray-400 hover:bg-white hover:text-red-600">
                    <FontAwesomeIcon icon={faXmark} className="text-[10px]" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <select
          value=""
          onChange={(e) => e.target.value && void istek({ islem: "bagisci_ekle", kisi_id: e.target.value }, "Bağışçı eklendi.")}
          aria-label="Bağışçı ekle"
          className="mt-3 h-10 w-full rounded-xl border border-dashed border-gray-300 bg-white px-3 text-sm text-gray-600 sm:max-w-xs"
        >
          <option value="">+ Kişi listesinden ekle</option>
          {kisiler.filter((k) => !kampanya.bagisci_id_listesi.includes(k.id)).slice(0, 300).map((k) => (
            <option key={k.id} value={k.id}>{kisiAdi(k)}{k.kategori === "bagisci" ? " (bağışçı)" : ""}</option>
          ))}
        </select>
      </Adim>

      <Adim no={4} baslik="Teşekkür gönder" aciklama="Her bağışçıya kendi adına özel bir teşekkür mesajı ve fotoğraflar DM olarak gider." tamam={kampanya.bagisci_id_listesi.length > 0 && bekleyen.length === 0}>
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              { e: "Bağışçı", d: kampanya.bagisci_id_listesi.length },
              { e: "Gönderildi", d: kampanya.tesekkur_gonderilenler.length },
              { e: "Bekliyor", d: bekleyen.length },
            ].map((x) => (
              <div key={x.e} className="rounded-xl bg-gray-50 p-2.5">
                <p className="text-lg font-bold text-gray-900">{x.d}</p>
                <p className="text-[11px] text-gray-500">{x.e}</p>
              </div>
            ))}
          </div>

          {onizleme && (
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
              <p className="mb-1 text-[11px] font-semibold text-gray-500">Örnek mesaj</p>
              <p className="whitespace-pre-wrap break-words text-sm text-gray-800">{onizleme}</p>
            </div>
          )}

          {kampanya.teslimat_gorselleri.length === 0 && (
            <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Göndermek için önce 2. adımda fotoğraf ekleyin.</p>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => void onizle()} disabled={mesgul !== null} className={`${BUTON.ikincil} h-11`}>
              <FontAwesomeIcon icon={mesgul === "onizle" ? faSpinner : faEye} spin={mesgul === "onizle"} /> Örnek mesajı gör
            </button>
            <button
              type="button"
              onClick={() => void gonder()}
              disabled={mesgul !== null || bekleyen.length === 0 || kampanya.teslimat_gorselleri.length === 0}
              className={`${BUTON.ana} h-11 flex-1`}
            >
              <FontAwesomeIcon icon={mesgul === "gonder" ? faSpinner : faPaperPlane} spin={mesgul === "gonder"} />
              {bekleyen.length ? `${bekleyen.length} bağışçıya gönder` : "Herkese gönderildi"}
            </button>
          </div>

          {ilerleme && (
            <div>
              <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                <div className="h-full bg-orange-500 transition-all" style={{ width: `${ilerleme.toplam ? (ilerleme.islenen / ilerleme.toplam) * 100 : 100}%` }} />
              </div>
              <p className="mt-1 text-[11px] text-gray-500">{ilerleme.islenen} / {ilerleme.toplam}</p>
            </div>
          )}
          {sonuclar.some((s) => !s.basarili) && (
            <ul className="max-h-40 space-y-1 overflow-y-auto rounded-xl bg-red-50 p-3 text-[11px] text-red-700">
              {sonuclar.filter((s) => !s.basarili).map((s) => (
                <li key={s.kisi_id} className="break-words">{s.username}: {s.hata}</li>
              ))}
            </ul>
          )}
          <p className="text-[11px] leading-relaxed text-gray-400">
            Instagram yalnızca son 24 saatte size yazmış kişilere mesaj göndermeye izin verir. Daha eskiler için gönderim başarısız olabilir.
          </p>
          {kampanya.tesekkur_gonderilenler.length > 0 && (
            <button
              type="button"
              onClick={() => window.confirm("Gönderim kaydı sıfırlansın mı? Herkese yeniden gönderilebilir.") && void istek({ islem: "gonderimi_sifirla" }, "Sıfırlandı.")}
              className="text-[11px] text-gray-500 underline hover:text-gray-700"
            >
              Gönderim kaydını sıfırla
            </button>
          )}
        </div>
      </Adim>

      <button
        type="button"
        onClick={async () => {
          if (window.confirm(`"${kampanya.baslik}" silinsin mi?`) && (await istek({ islem: "sil" }, "Kampanya silindi."))) geri();
        }}
        className="w-full py-2 text-xs font-medium text-red-500 hover:text-red-700"
      >
        Kampanyayı sil
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Liste                                                               */
/* ------------------------------------------------------------------ */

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
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [formAcik, setFormAcik] = useState(false);
  const [yeni, setYeni] = useState({ baslik: "", cocuk_bilgisi: "", tesekkur_mesaji_sablonu: "" });
  const [ekleniyor, setEkleniyor] = useState(false);

  const secili = kampanyalar.find((k) => k.id === seciliId);
  if (secili) {
    return (
      <KampanyaDetayi
        key={secili.id}
        kampanya={secili}
        aktif={ayar.aktif_kampanya_id === secili.id}
        kisiler={kisiler}
        listeyiAyarla={setKampanyalar}
        yerlestir={(g) => setKampanyalar((l) => l.map((k) => (k.id === g.id ? g : k)))}
        aktifYap={() => void ayarKaydet({ aktif_kampanya_id: secili.id }, "Yayındaki hikaye kampanyası değişti.")}
        geri={() => setSeciliId(null)}
      />
    );
  }

  const ekle = async (e: FormEvent) => {
    e.preventDefault();
    if (!yeni.baslik.trim()) return;
    setEkleniyor(true);
    try {
      const veri = await adminIstek<{ kampanyalar: Kampanya[] }>("dm-kampanyalar", { method: "POST", body: { islem: "ekle", ...yeni } });
      setKampanyalar(veri.kampanyalar);
      setYeni({ baslik: "", cocuk_bilgisi: "", tesekkur_mesaji_sablonu: "" });
      setFormAcik(false);
      bildir("Kampanya eklendi.", "basari");
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    } finally {
      setEkleniyor(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-gray-900">Kampanyalar</h2>
          <p className="text-xs text-gray-500">Her çocuk için bir kampanya. Yardım ulaşınca bağışçılara fotoğraflı teşekkür gönderin.</p>
        </div>
        {!formAcik && (
          <button type="button" onClick={() => setFormAcik(true)} className={BUTON.ana}>
            <FontAwesomeIcon icon={faPlus} /> Yeni kampanya
          </button>
        )}
      </div>

      {formAcik && (
        <form onSubmit={ekle} className="space-y-3 rounded-2xl border border-orange-200 bg-white p-4 sm:p-5">
          <p className="text-sm font-bold text-gray-900">Yeni kampanya</p>
          <input value={yeni.baslik} onChange={(e) => setYeni({ ...yeni, baslik: e.target.value })} maxLength={200} placeholder="Başlık, örn: Kışlık bot bekleyen kardeşler" aria-label="Başlık" autoFocus className={ALAN_SINIFI} />
          <textarea value={yeni.cocuk_bilgisi} onChange={(e) => setYeni({ ...yeni, cocuk_bilgisi: e.target.value })} rows={2} maxLength={3000} placeholder="Çocuk ve ihtiyacı" aria-label="Çocuk bilgisi" className={METIN_ALANI_SINIFI} />
          <textarea value={yeni.tesekkur_mesaji_sablonu} onChange={(e) => setYeni({ ...yeni, tesekkur_mesaji_sablonu: e.target.value })} rows={2} maxLength={2000} placeholder="Teşekkür mesajı (isteğe bağlı)" aria-label="Teşekkür mesajı" className={METIN_ALANI_SINIFI} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormAcik(false)} className={BUTON.ikincil}>Vazgeç</button>
            <button type="submit" disabled={ekleniyor || !yeni.baslik.trim()} className={BUTON.ana}>
              {ekleniyor && <FontAwesomeIcon icon={faSpinner} spin />} Ekle
            </button>
          </div>
        </form>
      )}

      {kampanyalar.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-300 p-10 text-center text-sm text-gray-400">Henüz kampanya yok.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {kampanyalar.map((k) => {
            const toplam = k.bagisci_id_listesi.length;
            const giden = k.tesekkur_gonderilenler.length;
            return (
              <li key={k.id}>
                <button
                  type="button"
                  onClick={() => setSeciliId(k.id)}
                  className="ui-focus flex h-full w-full flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-4 text-left transition-colors hover:border-orange-300 hover:shadow-sm"
                >
                  <div className="flex w-full gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-orange-50 text-xl">
                      {k.teslimat_gorselleri[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={k.teslimat_gorselleri[0]} alt="" className="h-full w-full object-cover" />
                      ) : (
                        "🎁"
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block text-sm font-bold text-gray-900">{k.baslik}</span>
                      <span className="mt-1 block"><DurumRozeti kampanya={k} aktif={ayar.aktif_kampanya_id === k.id} /></span>
                    </span>
                  </div>
                  <div className="w-full">
                    <div className="flex justify-between text-[11px] text-gray-500">
                      <span>{toplam} bağışçı · {k.teslimat_gorselleri.length} fotoğraf</span>
                      <span>{toplam ? `${giden}/${toplam} teşekkür` : ""}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-100">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${toplam ? (giden / toplam) * 100 : 0}%` }} />
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
