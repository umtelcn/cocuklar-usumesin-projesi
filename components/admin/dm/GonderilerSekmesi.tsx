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
import { ALAN_SINIFI, BUTON, Dugme, ETIKET_SINIFI, METIN_ALANI_SINIFI, useBildirim } from "@/components/admin/ortak";
import { kisiAdi, type Gonderi, type GonderiTuru, type Kisi } from "@/components/admin/dm/tipler";

type Sonuc = { kisi_id: string; username: string; basarili: boolean; mesaj?: string; hata?: string };
type Taslak = Pick<Gonderi, "baslik" | "tur" | "aciklama" | "cocuk_bilgisi" | "ozel_talimat">;

const BOS_TASLAK: Taslak = { baslik: "", tur: "bilgi", aciklama: "", cocuk_bilgisi: "", ozel_talimat: "" };
const tarihFormati = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" });

const TUR_BILGISI: Record<GonderiTuru, { etiket: string; aciklama: string }> = {
  bilgi: { etiket: "Paylaşım", aciklama: "Yalnızca bilgi veriyoruz. Sorulara cevap verilir, bağış istenmez." },
  bagis: { etiket: "Bağış çağrısı", aciklama: "Destek istiyoruz. Kalp ❤️ veya \"ben\" yazan, bağış yapmak istiyor sayılır." },
};

function Kart({ baslik, aciklama, no, tamam, children }: { baslik: string; aciklama?: string; no?: number; tamam?: boolean; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <div className="mb-4 flex gap-3">
        {no !== undefined && (
          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${tamam ? "bg-emerald-500 text-white" : "bg-orange-100 text-orange-700"}`}>
            {tamam ? <FontAwesomeIcon icon={faCheck} /> : no}
          </span>
        )}
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-gray-900">{baslik}</h3>
          {aciklama && <p className="text-xs text-gray-500">{aciklama}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

/** Gönderi bilgisi alanları: yeni gönderi ve düzenleme formlarında ortak. */
function GonderiAlanlari({ taslak, degistir, onEk }: { taslak: Taslak; degistir: (t: Taslak) => void; onEk: string }) {
  return (
    <div className="space-y-4">
      <div>
        <label className={ETIKET_SINIFI} htmlFor={`${onEk}-baslik`}>Kısa ad</label>
        <input id={`${onEk}-baslik`} value={taslak.baslik} onChange={(e) => degistir({ ...taslak, baslik: e.target.value })} maxLength={200} placeholder="Örn: Yırtık formalı çocuğumuz" className={ALAN_SINIFI} />
        <p className="mt-1 text-[11px] text-gray-500">Yalnızca sizin göreceğiniz, gönderiyi tanımanızı sağlayan ad.</p>
      </div>

      <div>
        <span className={ETIKET_SINIFI}>Bu gönderi ne için?</span>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(TUR_BILGISI) as GonderiTuru[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => degistir({ ...taslak, tur: t })}
              aria-pressed={taslak.tur === t}
              className={`ui-focus rounded-xl border p-3 text-left transition-colors ${taslak.tur === t ? "border-orange-300 bg-orange-50 ring-1 ring-orange-200" : "border-gray-200 bg-white hover:bg-gray-50"}`}
            >
              <span className="block text-sm font-semibold text-gray-800">{t === "bagis" ? "❤️ " : "📷 "}{TUR_BILGISI[t].etiket}</span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-gray-500">{TUR_BILGISI[t].aciklama}</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className={ETIKET_SINIFI} htmlFor={`${onEk}-aciklama`}>Instagram açıklaması</label>
        <textarea id={`${onEk}-aciklama`} value={taslak.aciklama} onChange={(e) => degistir({ ...taslak, aciklama: e.target.value })} rows={4} maxLength={5000} placeholder="Gönderinin altına yazdığınız metni buraya yapıştırın." className={METIN_ALANI_SINIFI} />
      </div>

      <div>
        <label className={ETIKET_SINIFI} htmlFor={`${onEk}-bilgi`}>İhtiyaç sahipleri hakkında ayrıntılar</label>
        <textarea id={`${onEk}-bilgi`} value={taslak.cocuk_bilgisi} onChange={(e) => degistir({ ...taslak, cocuk_bilgisi: e.target.value })} rows={5} maxLength={5000} placeholder={"Takipçilerin sorabileceği her şey: kaç yaşında, hangi şehirde, kim bakıyor, neye ihtiyacı var, şu ana kadar ne yapıldı…"} className={METIN_ALANI_SINIFI} />
        <p className="mt-1 text-[11px] text-gray-500">Asistan yalnızca burada yazanları bilir. Yazmadığınız bir şey sorulursa uydurmaz, size bırakır.</p>
      </div>

      <div>
        <label className={ETIKET_SINIFI} htmlFor={`${onEk}-talimat`}>Bu gönderiye özel talimatlar (isteğe bağlı)</label>
        <textarea id={`${onEk}-talimat`} value={taslak.ozel_talimat} onChange={(e) => degistir({ ...taslak, ozel_talimat: e.target.value })} rows={3} maxLength={3000} placeholder={"Örn: Adresini ve okulunu paylaşma. Ziyaret etmek isteyenlere derneğimiz aracılığıyla ulaştırabileceğimizi söyle."} className={METIN_ALANI_SINIFI} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Gönderi detayı                                                      */
/* ------------------------------------------------------------------ */

function GonderiDetayi({
  gonderi,
  kisiler,
  listeyiAyarla,
  yerlestir,
  geri,
}: {
  gonderi: Gonderi;
  kisiler: Kisi[];
  listeyiAyarla: (k: Gonderi[]) => void;
  yerlestir: (k: Gonderi) => void;
  geri: () => void;
}) {
  const bildir = useBildirim();
  const kayitli: Taslak = { baslik: gonderi.baslik, tur: gonderi.tur, aciklama: gonderi.aciklama, cocuk_bilgisi: gonderi.cocuk_bilgisi, ozel_talimat: gonderi.ozel_talimat };
  const [taslak, setTaslak] = useState<Taslak>(kayitli);
  const [sablon, setSablon] = useState(gonderi.tesekkur_mesaji_sablonu);
  const [mesgul, setMesgul] = useState<string | null>(null);
  const [ilerleme, setIlerleme] = useState<{ islenen: number; toplam: number } | null>(null);
  const [sonuclar, setSonuclar] = useState<Sonuc[]>([]);
  const [onizleme, setOnizleme] = useState<string | null>(null);

  const kisiBul = (id: string) => kisiler.find((k) => k.id === id);
  const bekleyen = gonderi.bagisci_id_listesi.filter((id) => !gonderi.tesekkur_gonderilenler.includes(id));
  const degisti = (Object.keys(kayitli) as (keyof Taslak)[]).some((a) => taslak[a] !== kayitli[a]);

  const istek = async (govde: Record<string, unknown>, basari?: string) => {
    try {
      const veri = await adminIstek<{ kampanyalar: Gonderi[] }>("dm-kampanyalar", { method: "POST", body: { id: gonderi.id, ...govde } });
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
    if (!taslak.baslik.trim()) return;
    setMesgul("kaydet");
    await istek({ islem: "guncelle", ...taslak }, "Gönderi kaydedildi.");
    setMesgul(null);
  };

  const gorselYukle = async (dosyalar: FileList | null) => {
    if (!dosyalar?.length) return;
    setMesgul("yukle");
    try {
      const urller: string[] = [];
      for (const dosya of Array.from(dosyalar).slice(0, 10 - gonderi.teslimat_gorselleri.length)) {
        urller.push(await dosyaYukle("dm-teslimat", dosya));
      }
      await istek({ islem: "guncelle", teslimat_gorselleri: [...gonderi.teslimat_gorselleri, ...urller] }, `${urller.length} fotoğraf eklendi.`);
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    } finally {
      setMesgul(null);
    }
  };

  /** Şablon değiştiyse göndermeden / önizlemeden önce kaydedilir. */
  const sablonuKaydet = async () =>
    sablon === gonderi.tesekkur_mesaji_sablonu || (await istek({ islem: "guncelle", tesekkur_mesaji_sablonu: sablon }));

  const onizle = async () => {
    setMesgul("onizle");
    try {
      if (!(await sablonuKaydet())) return;
      const veri = await adminIstek<{ onizleme: string }>("dm-campaign-notify", { method: "POST", body: { kampanya_id: gonderi.id, onizleme: true } });
      setOnizleme(veri.onizleme);
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    } finally {
      setMesgul(null);
    }
  };

  const gonder = async () => {
    if (bekleyen.length === 0) return;
    if (!window.confirm(`${bekleyen.length} kişiye kişisel bir teşekkür mesajı ve ${gonderi.teslimat_gorselleri.length} fotoğraf gönderilecek. Onaylıyor musunuz?`)) return;
    setMesgul("gonder");
    setSonuclar([]);
    const toplam = bekleyen.length;
    const atla: string[] = [];
    let islenen = 0;
    setIlerleme({ islenen, toplam });
    try {
      if (!(await sablonuKaydet())) return;
      // Sunucu her çağrıda birkaç kişi işler; bitene kadar tekrar çağrılır.
      for (let tur = 0; tur < 500; tur++) {
        const veri = await adminIstek<{ sonuclar: Sonuc[]; kalan: number; kampanya: Gonderi }>("dm-campaign-notify", {
          method: "POST",
          body: { kampanya_id: gonderi.id, atla },
        });
        veri.sonuclar.forEach((s) => !s.basarili && atla.push(s.kisi_id));
        islenen += veri.sonuclar.length;
        setSonuclar((s) => [...s, ...veri.sonuclar]);
        setIlerleme({ islenen, toplam });
        yerlestir(veri.kampanya);
        if (veri.kalan === 0 || veri.sonuclar.length === 0) break;
      }
      bildir(atla.length ? `Bitti. ${atla.length} kişiye gönderilemedi.` : "Herkese gönderildi 🤍", atla.length ? "hata" : "basari");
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
          <FontAwesomeIcon icon={faArrowLeft} /> Hikaye / Gönderiler
        </button>
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-gray-900">{gonderi.baslik}</h2>
            <p className="text-xs text-gray-500">
              {gonderi.aktif ? "Yayında: gelen mesajlar bu gönderiyle ilişkilendiriliyor." : "Pasif: asistan bu gönderiyi artık gündemde saymıyor."}
            </p>
          </div>
          <label className="flex shrink-0 items-center gap-2 text-xs font-semibold text-gray-700">
            {gonderi.aktif ? "Aktif" : "Pasif"}
            <Dugme acik={gonderi.aktif} degistir={(v) => void istek({ islem: "guncelle", aktif: v }, v ? "Gönderi aktif." : "Gönderi pasif yapıldı.")} etiket="Gönderi aktif" />
          </label>
        </div>
      </div>

      <Kart baslik="Gönderi bilgileri" aciklama="Asistan takipçilerin sorularını bu bilgilerle cevaplar.">
        <form onSubmit={kaydet} className="space-y-4">
          <GonderiAlanlari taslak={taslak} degistir={setTaslak} onEk="d" />
          {degisti && (
            <button type="submit" disabled={mesgul !== null || !taslak.baslik.trim()} className={BUTON.ana}>
              {mesgul === "kaydet" && <FontAwesomeIcon icon={faSpinner} spin />} Değişiklikleri kaydet
            </button>
          )}
        </form>
      </Kart>

      <div className="pt-2">
        <h2 className="text-base font-bold text-gray-900">Yardım ulaşınca: fotoğraflı teşekkür</h2>
        <p className="text-xs text-gray-500">Bu gönderi için destek olanlara, günler sonra bile, teslimat fotoğraflarını ve kişisel bir teşekkür mesajını gönderin.</p>
      </div>

      <Kart no={1} baslik={`Destek olanlar (${gonderi.bagisci_id_listesi.length})`} aciklama="Destek olmak isteyenler asistan tarafından kendiliğinden eklenir. Elle de ekleyebilirsiniz." tamam={gonderi.bagisci_id_listesi.length > 0}>
        {gonderi.bagisci_id_listesi.length === 0 ? (
          <p className="rounded-xl bg-gray-50 p-3 text-xs text-gray-500">Henüz kimse yok.</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {gonderi.bagisci_id_listesi.map((id) => {
              const k = kisiBul(id);
              const gitti = gonderi.tesekkur_gonderilenler.includes(id);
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
          onChange={(e) => e.target.value && void istek({ islem: "bagisci_ekle", kisi_id: e.target.value }, "Eklendi.")}
          aria-label="Kişi ekle"
          className="mt-3 h-10 w-full rounded-xl border border-dashed border-gray-300 bg-white px-3 text-sm text-gray-600 sm:max-w-xs"
        >
          <option value="">+ Mesaj kutusundan kişi ekle</option>
          {kisiler.filter((k) => !gonderi.bagisci_id_listesi.includes(k.id)).slice(0, 300).map((k) => (
            <option key={k.id} value={k.id}>{kisiAdi(k)}{k.kategori === "bagisci" ? " (bağışçı)" : ""}</option>
          ))}
        </select>
      </Kart>

      <Kart no={2} baslik="Teslimat fotoğrafları" aciklama="Yardımın ulaştığını gösteren fotoğraflar (JPG veya PNG, en fazla 10)." tamam={gonderi.teslimat_gorselleri.length > 0}>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {gonderi.teslimat_gorselleri.map((url) => (
            <div key={url} className="relative aspect-square overflow-hidden rounded-xl bg-gray-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="Teslimat fotoğrafı" className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => void istek({ islem: "guncelle", teslimat_gorselleri: gonderi.teslimat_gorselleri.filter((u) => u !== url) })}
                aria-label="Fotoğrafı kaldır"
                className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-xs text-white hover:bg-black/80"
              >
                <FontAwesomeIcon icon={faXmark} />
              </button>
            </div>
          ))}
          {gonderi.teslimat_gorselleri.length < 10 && (
            <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-gray-300 text-xs font-medium text-gray-500 hover:border-orange-300 hover:bg-orange-50/50 hover:text-orange-600">
              <FontAwesomeIcon icon={mesgul === "yukle" ? faSpinner : faCamera} spin={mesgul === "yukle"} className="text-xl" />
              Ekle
              <input type="file" accept="image/jpeg,image/png" multiple className="hidden" disabled={mesgul !== null} onChange={(e) => { void gorselYukle(e.target.files); e.target.value = ""; }} />
            </label>
          )}
        </div>
      </Kart>

      <Kart no={3} baslik="Teşekkür et ve gönder" aciklama="Her kişiye, kendi konuşmasına göre kişiselleştirilmiş mesaj ve fotoğraflar DM olarak gider." tamam={gonderi.bagisci_id_listesi.length > 0 && bekleyen.length === 0}>
        <div className="space-y-3">
          <div>
            <label className={ETIKET_SINIFI} htmlFor="d-sablon">Teşekkür mesajı (asistan her kişiye göre uyarlar)</label>
            <textarea id="d-sablon" value={sablon} onChange={(e) => setSablon(e.target.value)} rows={3} maxLength={2000} placeholder="Örn: Allah razı olsun 🤍 Desteğinizle yardımımız ulaştı, fotoğrafları sizinle paylaşmak istedik." className={METIN_ALANI_SINIFI} />
          </div>

          {onizleme && (
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
              <p className="mb-1 text-[11px] font-semibold text-gray-500">Örnek mesaj</p>
              <p className="whitespace-pre-wrap break-words text-sm text-gray-800">{onizleme}</p>
            </div>
          )}
          {gonderi.teslimat_gorselleri.length === 0 && (
            <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">Göndermek için önce 2. adımda fotoğraf ekleyin.</p>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => void onizle()} disabled={mesgul !== null} className={`${BUTON.ikincil} h-11`}>
              <FontAwesomeIcon icon={mesgul === "onizle" ? faSpinner : faEye} spin={mesgul === "onizle"} /> Örnek mesajı gör
            </button>
            <button
              type="button"
              onClick={() => void gonder()}
              disabled={mesgul !== null || bekleyen.length === 0 || gonderi.teslimat_gorselleri.length === 0}
              className={`${BUTON.ana} h-11 flex-1`}
            >
              <FontAwesomeIcon icon={mesgul === "gonder" ? faSpinner : faPaperPlane} spin={mesgul === "gonder"} />
              {bekleyen.length ? `${bekleyen.length} kişiye gönder` : gonderi.bagisci_id_listesi.length ? "Herkese gönderildi" : "Gönderilecek kişi yok"}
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
                <li key={s.kisi_id} className="break-words"><b>{s.username}:</b> {s.hata}</li>
              ))}
            </ul>
          )}
          <p className="text-[11px] leading-relaxed text-gray-400">
            Instagram kuralı: kişi size son yazdığından bu yana 24 saat geçtiyse mesaj, yönetici gönderimi olarak en fazla 7 güne kadar iletilebilir.
            Süresi geçenler burada kırmızı listelenir; o kişi yeniden yazdığında tekrar gönderebilirsiniz.
          </p>
          {gonderi.tesekkur_gonderilenler.length > 0 && (
            <button
              type="button"
              onClick={() => window.confirm("Gönderim kaydı sıfırlansın mı? Herkese yeniden gönderilebilir.") && void istek({ islem: "gonderimi_sifirla" }, "Sıfırlandı.")}
              className="text-[11px] text-gray-500 underline hover:text-gray-700"
            >
              Gönderim kaydını sıfırla
            </button>
          )}
        </div>
      </Kart>

      <button
        type="button"
        onClick={async () => {
          if (window.confirm(`"${gonderi.baslik}" silinsin mi? Destek olanların listesi de silinir.`) && (await istek({ islem: "sil" }, "Gönderi silindi."))) geri();
        }}
        className="w-full py-2 text-xs font-medium text-red-500 hover:text-red-700"
      >
        Gönderiyi sil
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Liste                                                               */
/* ------------------------------------------------------------------ */

export default function GonderilerSekmesi({
  gonderiler,
  setGonderiler,
  kisiler,
}: {
  gonderiler: Gonderi[];
  setGonderiler: Dispatch<SetStateAction<Gonderi[]>>;
  kisiler: Kisi[];
}) {
  const bildir = useBildirim();
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [formAcik, setFormAcik] = useState(false);
  const [yeni, setYeni] = useState<Taslak>(BOS_TASLAK);
  const [ekleniyor, setEkleniyor] = useState(false);
  const [degisen, setDegisen] = useState<string | null>(null);

  const secili = gonderiler.find((k) => k.id === seciliId);
  if (secili) {
    return (
      <GonderiDetayi
        key={secili.id}
        gonderi={secili}
        kisiler={kisiler}
        listeyiAyarla={setGonderiler}
        yerlestir={(g) => setGonderiler((l) => l.map((k) => (k.id === g.id ? g : k)))}
        geri={() => setSeciliId(null)}
      />
    );
  }

  const ekle = async (e: FormEvent) => {
    e.preventDefault();
    if (!yeni.baslik.trim()) return;
    setEkleniyor(true);
    try {
      const veri = await adminIstek<{ kampanyalar: Gonderi[] }>("dm-kampanyalar", { method: "POST", body: { islem: "ekle", ...yeni } });
      setGonderiler(veri.kampanyalar);
      setYeni(BOS_TASLAK);
      setFormAcik(false);
      bildir("Gönderi eklendi ve aktif. Asistan artık bu gönderiyi biliyor.", "basari");
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    } finally {
      setEkleniyor(false);
    }
  };

  const aktifDegistir = async (g: Gonderi, aktif: boolean) => {
    setDegisen(g.id);
    try {
      const veri = await adminIstek<{ kampanyalar: Gonderi[] }>("dm-kampanyalar", { method: "POST", body: { islem: "guncelle", id: g.id, aktif } });
      setGonderiler(veri.kampanyalar);
      bildir(aktif ? `"${g.baslik}" aktif.` : `"${g.baslik}" pasif yapıldı.`, "basari");
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    } finally {
      setDegisen(null);
    }
  };

  const aktifler = gonderiler.filter((g) => g.aktif);
  const pasifler = gonderiler.filter((g) => !g.aktif);

  const satir = (g: Gonderi) => {
    const toplam = g.bagisci_id_listesi.length;
    const giden = g.tesekkur_gonderilenler.length;
    return (
      <li key={g.id} className={`flex items-stretch rounded-2xl border bg-white transition-colors ${g.aktif ? "border-gray-200" : "border-gray-200 opacity-75"}`}>
        <button type="button" onClick={() => setSeciliId(g.id)} className="ui-focus flex min-w-0 flex-1 items-center gap-3 rounded-l-2xl p-3.5 text-left hover:bg-gray-50 sm:p-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-orange-50 text-xl">
            {g.teslimat_gorselleri[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={g.teslimat_gorselleri[0]} alt="" className="h-full w-full object-cover" />
            ) : g.tur === "bagis" ? (
              "❤️"
            ) : (
              "📷"
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold text-gray-900">{g.baslik}</span>
            <span className="mt-0.5 block truncate text-xs text-gray-500">{g.aciklama || g.cocuk_bilgisi || "Bilgi girilmemiş. Dokunup ekleyin."}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-gray-400">
              <span className={`rounded-full px-1.5 py-0.5 font-semibold ${g.tur === "bagis" ? "bg-rose-50 text-rose-700" : "bg-sky-50 text-sky-700"}`}>{TUR_BILGISI[g.tur].etiket}</span>
              <span>{tarihFormati.format(new Date(g.created_at))}</span>
              {toplam > 0 && <span>· {toplam} destekçi{giden ? `, ${giden} teşekkür gönderildi` : ""}</span>}
            </span>
          </span>
        </button>
        <label className="flex shrink-0 flex-col items-center justify-center gap-1 border-l border-gray-100 px-3 text-[10px] font-semibold text-gray-500 sm:px-4">
          <Dugme acik={g.aktif} mesgul={degisen === g.id} degistir={(v) => void aktifDegistir(g, v)} etiket={`${g.baslik} aktif`} />
          {g.aktif ? "Aktif" : "Pasif"}
        </label>
      </li>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-gray-900">Hikaye / Gönderiler</h2>
          <p className="text-xs text-gray-500">Paylaştığınız her gönderiyi buraya ekleyin. Siz pasif yapana kadar asistan gelen mesajları aktif gönderilerle ilişkilendirir.</p>
        </div>
        {!formAcik && (
          <button type="button" onClick={() => setFormAcik(true)} className={BUTON.ana}>
            <FontAwesomeIcon icon={faPlus} /> Yeni gönderi
          </button>
        )}
      </div>

      {formAcik && (
        <form onSubmit={ekle} className="space-y-4 rounded-2xl border border-orange-200 bg-white p-4 sm:p-5">
          <p className="text-sm font-bold text-gray-900">Yeni gönderi</p>
          <GonderiAlanlari taslak={yeni} degistir={setYeni} onEk="y" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormAcik(false)} className={BUTON.ikincil}>Vazgeç</button>
            <button type="submit" disabled={ekleniyor || !yeni.baslik.trim()} className={BUTON.ana}>
              {ekleniyor && <FontAwesomeIcon icon={faSpinner} spin />} Ekle ve aktif yap
            </button>
          </div>
        </form>
      )}

      <section className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Yayında ({aktifler.length})</h3>
        {aktifler.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-400">
            Aktif gönderi yok. Asistan gönderilerle ilgili sorulara cevap veremez, size bırakır.
          </p>
        ) : (
          <ul className="space-y-2">{aktifler.map(satir)}</ul>
        )}
      </section>

      {pasifler.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Geçmiş ({pasifler.length})</h3>
          <ul className="space-y-2">{pasifler.map(satir)}</ul>
        </section>
      )}
    </div>
  );
}
