"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { supabase } from "@/lib/supabaseClient";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import GradyenIkon, { GradyanTanimi } from "@/components/ui/GradyenIkon";
import {
  faCamera,
  faCheck,
  faCircleExclamation,
  faClipboardList,
  faHandHoldingHeart,
  faLocationDot,
  faLock,
  faShieldHalved,
  faSpinner,
  faUser,
  faXmark,
  type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { IHTIYAC_TURLERI, talepMetniOlustur, telefonBicimle, telefonNormallestir } from "@/lib/talepBicimi";

interface Il {
  id: number;
  ad: string;
}

interface Ilce {
  id: number;
  il_id: number;
  ad: string;
}

type Alan =
  | "adSoyad"
  | "telefon"
  | "il"
  | "ilce"
  | "adres"
  | "ihtiyaclar"
  | "hane"
  | "cocuk"
  | "aciklama"
  | "dosyalar"
  | "kvkk";

const FOTOGRAF_SINIRI = 3;
const DOSYA_BOYUT_SINIRI = 8 * 1024 * 1024;
const ACIKLAMA_SINIRI = 1200;
const ACIKLAMA_EN_AZ = 20;

const GIRIS_SINIFI =
  "h-11 w-full rounded-xl border bg-white px-3.5 text-base text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-orange-200 sm:text-sm";
const kenar = (hatali: boolean) => (hatali ? "border-red-300 focus:border-red-400" : "border-gray-300 focus:border-orange-400");

const tarihFormati = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Numaralı bölüm kartı. */
function Bolum({ no, ikon, baslik, aciklama, gradyanId, children }: { no: number; ikon: IconDefinition; baslik: string; aciklama: string; gradyanId: string; children: ReactNode }) {
  return (
    <fieldset className="donation-panel min-w-0 p-4">
      <legend className="sr-only">{baslik}</legend>
      <div className="mb-4 flex items-center gap-3 border-b border-gray-100 pb-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-orange-100 bg-orange-50">
          <GradyenIkon icon={ikon} className="h-4 w-4" gradyanId={gradyanId} />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">Bölüm {no} / 4</p>
          <h2 className="text-sm font-bold leading-tight text-gray-900">{baslik}</h2>
          <p className="text-[11px] text-gray-500">{aciklama}</p>
        </div>
      </div>
      <div className="space-y-4">{children}</div>
    </fieldset>
  );
}

/** Etiket + giriş + yardım/hata metni. */
function AlanKutusu({ id, etiket, zorunlu = true, hata, ipucu, children }: { id: string; etiket: string; zorunlu?: boolean; hata?: string; ipucu?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-gray-700">
        {etiket} {zorunlu ? <span className="text-red-500" aria-hidden="true">*</span> : <span className="font-normal text-gray-400">(isteğe bağlı)</span>}
      </label>
      {children}
      {hata ? (
        <p id={`${id}-hata`} role="alert" className="mt-1 flex items-start gap-1 text-[11px] font-medium text-red-600">
          <FontAwesomeIcon icon={faCircleExclamation} className="mt-0.5 shrink-0" /> {hata}
        </p>
      ) : (
        ipucu && <p className="mt-1 text-[11px] text-gray-500">{ipucu}</p>
      )}
    </div>
  );
}

export default function TalepFormu() {
  const [iller, setIller] = useState<Il[]>([]);
  const [ilceler, setIlceler] = useState<Ilce[]>([]);

  const [adSoyad, setAdSoyad] = useState("");
  const [telefon, setTelefon] = useState("");
  const [seciliIlId, setSeciliIlId] = useState<number | "">("");
  const [seciliIlAdi, setSeciliIlAdi] = useState("");
  const [seciliIlceAdi, setSeciliIlceAdi] = useState("");
  const [adres, setAdres] = useState("");
  const [ihtiyaclar, setIhtiyaclar] = useState<string[]>([]);
  const [hane, setHane] = useState("");
  const [cocuk, setCocuk] = useState("");
  const [cocukYaslari, setCocukYaslari] = useState("");
  const [aciklama, setAciklama] = useState("");
  const [dosyalar, setDosyalar] = useState<File[]>([]);
  const [kvkk, setKvkk] = useState(false);
  const [paylasim, setPaylasim] = useState(false);
  /** Botlara karşı gizli alan: insanlar göremez, doldurulursa başvuru kaydedilmez. */
  const [tuzak, setTuzak] = useState("");

  const [hatalar, setHatalar] = useState<Partial<Record<Alan, string>>>({});
  const [genelHata, setGenelHata] = useState<string | null>(null);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [sonuc, setSonuc] = useState<{ tarih: Date; yuklenemeyen: number } | null>(null);

  const dosyaInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const kok = useId().replace(/:/g, "");
  const gradyanId = `talep-gradyan-${kok}`;
  const id = (ad: string) => `talep-${ad}-${kok}`;

  useEffect(() => {
    let iptal = false;
    supabase
      .from("iller")
      .select("id, ad")
      .order("ad", { ascending: true })
      .then(({ data }) => {
        if (!iptal && data) setIller(data);
      });
    return () => {
      iptal = true;
    };
  }, []);

  // Seçilen ile göre ilçeler (liste, il değişince ilDegistir'de boşaltılır).
  useEffect(() => {
    if (!seciliIlId) return;
    let iptal = false;
    supabase
      .from("ilceler")
      .select("id, il_id, ad")
      .eq("il_id", seciliIlId)
      .order("ad", { ascending: true })
      .then(({ data }) => {
        // Hızlı il değişiminde eski isteğin yanıtı yenisinin üzerine yazmasın.
        if (!iptal && data) setIlceler(data);
      });
    return () => {
      iptal = true;
    };
  }, [seciliIlId]);

  // Seçilen fotoğrafların önizleme adresleri (bileşen kapanınca serbest bırakılır).
  const onizlemeler = useMemo(() => dosyalar.map((d) => URL.createObjectURL(d)), [dosyalar]);
  useEffect(() => () => onizlemeler.forEach((u) => URL.revokeObjectURL(u)), [onizlemeler]);

  const hataSil = (alan: Alan) => setHatalar((h) => (h[alan] ? { ...h, [alan]: undefined } : h));

  const ilDegistir = (deger: string) => {
    const secilen = Number(deger);
    setSeciliIlId(secilen || "");
    setSeciliIlAdi(iller.find((i) => i.id === secilen)?.ad ?? "");
    setSeciliIlceAdi("");
    setIlceler([]);
    hataSil("il");
  };

  const ihtiyacDegistir = (tur: string) => {
    setIhtiyaclar((l) => (l.includes(tur) ? l.filter((x) => x !== tur) : [...l, tur]));
    hataSil("ihtiyaclar");
  };

  const dosyaSec = (secilenler: FileList | null) => {
    if (!secilenler) return;
    const uygun: File[] = [];
    let uyari = "";
    for (const d of Array.from(secilenler)) {
      if (!d.type.startsWith("image/")) uyari = "Yalnızca fotoğraf dosyası ekleyebilirsiniz.";
      else if (d.size > DOSYA_BOYUT_SINIRI) uyari = "Her fotoğraf en fazla 8 MB olabilir.";
      else uygun.push(d);
    }
    if (dosyalar.length + uygun.length > FOTOGRAF_SINIRI) uyari = `En fazla ${FOTOGRAF_SINIRI} fotoğraf ekleyebilirsiniz.`;
    setDosyalar((onceki) => [...onceki, ...uygun].slice(0, FOTOGRAF_SINIRI));
    setHatalar((h) => ({ ...h, dosyalar: uyari || undefined }));
  };

  const dogrula = (): Partial<Record<Alan, string>> => {
    const h: Partial<Record<Alan, string>> = {};
    if (adSoyad.trim().split(/\s+/).filter((p) => p.length > 1).length < 2) h.adSoyad = "Adınızı ve soyadınızı yazınız.";
    if (!telefonNormallestir(telefon)) h.telefon = "Geçerli bir cep telefonu yazınız (05XX XXX XX XX).";
    if (!seciliIlAdi) h.il = "İl seçiniz.";
    if (!seciliIlceAdi) h.ilce = "İlçe seçiniz.";
    if (adres.trim().length < 10) h.adres = "Mahalle, sokak ve kapı numarasıyla açık adresinizi yazınız.";
    if (ihtiyaclar.length === 0) h.ihtiyaclar = "En az bir ihtiyaç türü seçiniz.";
    const haneSayi = Number(hane);
    const cocukSayi = Number(cocuk);
    if (!hane || !Number.isInteger(haneSayi) || haneSayi < 1 || haneSayi > 30) h.hane = "Evde yaşayan kişi sayısını yazınız.";
    if (cocuk === "" || !Number.isInteger(cocukSayi) || cocukSayi < 0 || cocukSayi > 20) h.cocuk = "Çocuk sayısını yazınız (yoksa 0).";
    else if (!h.hane && cocukSayi >= haneSayi) h.cocuk = "Çocuk sayısı, evdeki kişi sayısından az olmalıdır.";
    if (aciklama.trim().length < ACIKLAMA_EN_AZ) h.aciklama = `Durumunuzu en az ${ACIKLAMA_EN_AZ} karakterle açıklayınız.`;
    if (!kvkk) h.kvkk = "Devam etmek için bu onayı vermeniz gerekir.";
    return h;
  };

  const formuGonder = async (e: FormEvent) => {
    e.preventDefault();
    if (gonderiliyor) return;
    setGenelHata(null);

    const h = dogrula();
    setHatalar(h);
    const ilkHata = (Object.keys(h) as Alan[])[0];
    if (ilkHata) {
      setGenelHata("Lütfen işaretli alanları kontrol ediniz.");
      formRef.current?.querySelector<HTMLElement>(`[data-alan="${ilkHata}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    // Gizli alan doluysa (bot) başvuru kaydedilmeden başarılı gibi gösterilir.
    if (tuzak) {
      setSonuc({ tarih: new Date(), yuklenemeyen: 0 });
      return;
    }

    setGonderiliyor(true);
    try {
      const yuklenenYollar: string[] = [];
      let yuklenemeyen = 0;
      for (const dosya of dosyalar) {
        const uzanti = (dosya.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const dosyaYolu = `talepler/${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${uzanti}`;
        const { data, error } = await supabase.storage.from("talep-gorselleri").upload(dosyaYolu, dosya);
        if (error || !data) {
          yuklenemeyen += 1;
          continue;
        }
        yuklenenYollar.push(supabase.storage.from("talep-gorselleri").getPublicUrl(data.path).data.publicUrl);
      }

      const { error } = await supabase.from("yardim_talepleri").insert([
        {
          ad_soyad: adSoyad.trim().replace(/\s+/g, " "),
          telefon: telefonBicimle(telefonNormallestir(telefon) ?? telefon),
          il: seciliIlAdi,
          ilce: seciliIlceAdi,
          mesaj: talepMetniOlustur({
            ihtiyaclar,
            haneSayisi: Number(hane),
            cocukSayisi: Number(cocuk),
            cocukYaslari,
            aciklama,
            adres,
            paylasimOnayi: paylasim,
          }),
          gorsel_yollari: yuklenenYollar,
          durum: "beklemede",
        },
      ]);
      if (error) throw error;

      setSonuc({ tarih: new Date(), yuklenemeyen });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      console.error("Talep gönderme hatası:", err);
      setGenelHata("Başvurunuz kaydedilemedi. İnternet bağlantınızı kontrol edip tekrar deneyiniz.");
    } finally {
      setGonderiliyor(false);
    }
  };

  const yeniBasvuru = () => {
    setSonuc(null);
    setAdSoyad("");
    setTelefon("");
    setSeciliIlId("");
    setSeciliIlAdi("");
    setSeciliIlceAdi("");
    setIlceler([]);
    setAdres("");
    setIhtiyaclar([]);
    setHane("");
    setCocuk("");
    setCocukYaslari("");
    setAciklama("");
    setDosyalar([]);
    setKvkk(false);
    setPaylasim(false);
    setHatalar({});
    setGenelHata(null);
  };

  /* ------------------------------ Başvuru alındı ------------------------------ */
  if (sonuc) {
    return (
      <section aria-label="Başvurunuz alındı" className="w-full space-y-2.5">
        <div className="donation-panel relative overflow-hidden p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-100 bg-emerald-50 text-emerald-600">
              <FontAwesomeIcon icon={faCheck} className="text-xl" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-gray-900">Başvurunuz alınmıştır</h2>
              <p className="text-xs text-gray-500">{tarihFormati.format(sonuc.tarih)}</p>
            </div>
          </div>

          <dl className="mt-4 divide-y divide-gray-100 rounded-xl border border-gray-100 bg-gray-50 text-xs">
            {[
              ["Başvuru sahibi", adSoyad.trim()],
              ["İl / İlçe", `${seciliIlAdi} / ${seciliIlceAdi}`],
              ["Talep edilen", ihtiyaclar.join(", ")],
            ].map(([k, v]) => (
              <div key={k} className="flex gap-3 px-3 py-2">
                <dt className="w-28 shrink-0 text-gray-500">{k}</dt>
                <dd className="min-w-0 break-words font-medium text-gray-800">{v}</dd>
              </div>
            ))}
          </dl>

          {sonuc.yuklenemeyen > 0 && (
            <p className="mt-3 rounded-xl bg-amber-50 p-3 text-[11px] text-amber-800">
              {sonuc.yuklenemeyen} fotoğraf yüklenemedi; başvurunuz fotoğrafsız olarak kaydedildi.
            </p>
          )}

          <h3 className="mt-4 text-xs font-bold text-gray-800">Bundan sonra ne olacak?</h3>
          <ol className="mt-2 space-y-2">
            {[
              "Başvurunuz gönüllü ekibimiz tarafından sırayla incelenir.",
              "Gerekli görülürse verdiğiniz telefon numarasından aranırsınız.",
              "Uygun bulunan başvurulara, imkânlarımız ölçüsünde yardım ulaştırılır.",
            ].map((adim, i) => (
              <li key={adim} className="flex gap-2.5 text-xs leading-relaxed text-gray-600">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-orange-100 text-[10px] font-bold text-orange-700">{i + 1}</span>
                {adim}
              </li>
            ))}
          </ol>
          <p className="mt-3 text-[11px] leading-relaxed text-gray-500">
            Başvurular yoğunluğa göre değerlendirilir; başvuru yapılması yardımın kesinleştiği anlamına gelmez. Aynı ihtiyaç için tekrar
            başvurmanıza gerek yoktur.
          </p>

          <button type="button" onClick={yeniBasvuru} className="ui-focus mt-4 inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-gray-300 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50">
            Başka bir kişi için başvuru yap
          </button>
          <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-orange-500 to-red-500" />
        </div>
      </section>
    );
  }

  /* ---------------------------------- Form ---------------------------------- */
  return (
    <section aria-label="Yardım Başvuru Formu" className="w-full">
      <GradyanTanimi id={gradyanId} />

      <form ref={formRef} onSubmit={formuGonder} noValidate className="space-y-2.5">
        {/* Başlık */}
        <header className="donation-panel relative overflow-hidden p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-orange-100 bg-gradient-to-br from-orange-50 to-red-50">
              <GradyenIkon icon={faHandHoldingHeart} className="h-5 w-5" gradyanId={gradyanId} />
            </span>
            <div className="min-w-0">
              <h1 className="text-[17px] font-bold leading-6 tracking-tight text-gray-900">Yardım Başvuru Formu</h1>
              <p className="mt-0.5 text-xs leading-relaxed text-gray-600">
                Çocuklar Üşümesin Yardımlaşma ve Dayanışma Derneği&apos;ne ihtiyaç başvurunuzu bu form üzerinden iletebilirsiniz.
              </p>
            </div>
          </div>
          <ul className="mt-3 grid gap-1.5 border-t border-gray-100 pt-3 text-[11px] text-gray-600">
            <li className="flex items-center gap-2"><FontAwesomeIcon icon={faCheck} className="w-3 text-emerald-600" /> Başvuru tamamen ücretsizdir; hiçbir aşamada ücret talep edilmez.</li>
            <li className="flex items-center gap-2"><FontAwesomeIcon icon={faLock} className="w-3 text-emerald-600" /> Bilgileriniz yalnızca başvurunuzun değerlendirilmesi için kullanılır.</li>
            <li className="flex items-center gap-2"><FontAwesomeIcon icon={faClipboardList} className="w-3 text-emerald-600" /> Doldurmanız yaklaşık 3 dakika sürer. <span className="text-red-500">*</span> işaretli alanlar zorunludur.</li>
          </ul>
        </header>

        {/* 1. Kişisel bilgiler */}
        <Bolum no={1} ikon={faUser} baslik="Başvuru Sahibi" aciklama="Size ulaşabilmemiz için iletişim bilgileriniz" gradyanId={gradyanId}>
          <div data-alan="adSoyad">
            <AlanKutusu id={id("ad")} etiket="Ad Soyad" hata={hatalar.adSoyad}>
              <input
                id={id("ad")}
                type="text"
                maxLength={80}
                autoComplete="name"
                placeholder="Adınız ve soyadınız"
                value={adSoyad}
                onChange={(e) => { setAdSoyad(e.target.value); hataSil("adSoyad"); }}
                aria-invalid={Boolean(hatalar.adSoyad)}
                className={`${GIRIS_SINIFI} ${kenar(Boolean(hatalar.adSoyad))}`}
              />
            </AlanKutusu>
          </div>
          <div data-alan="telefon">
            <AlanKutusu id={id("telefon")} etiket="Cep Telefonu" hata={hatalar.telefon} ipucu="Ekibimiz size bu numaradan ulaşacaktır.">
              <input
                id={id("telefon")}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="05XX XXX XX XX"
                value={telefon}
                onChange={(e) => { setTelefon(telefonBicimle(e.target.value)); hataSil("telefon"); }}
                aria-invalid={Boolean(hatalar.telefon)}
                className={`${GIRIS_SINIFI} ${kenar(Boolean(hatalar.telefon))}`}
              />
            </AlanKutusu>
          </div>
        </Bolum>

        {/* 2. Adres */}
        <Bolum no={2} ikon={faLocationDot} baslik="Adres Bilgileri" aciklama="Yardımın ulaştırılacağı adres" gradyanId={gradyanId}>
          <div className="grid grid-cols-2 gap-2.5">
            <div data-alan="il">
              <AlanKutusu id={id("il")} etiket="İl" hata={hatalar.il}>
                <select id={id("il")} value={seciliIlId} onChange={(e) => ilDegistir(e.target.value)} aria-invalid={Boolean(hatalar.il)} className={`${GIRIS_SINIFI} px-2.5 ${kenar(Boolean(hatalar.il))}`}>
                  <option value="">Seçiniz</option>
                  {iller.map((il) => (
                    <option key={il.id} value={il.id}>{il.ad}</option>
                  ))}
                </select>
              </AlanKutusu>
            </div>
            <div data-alan="ilce">
              <AlanKutusu id={id("ilce")} etiket="İlçe" hata={hatalar.ilce}>
                <select
                  id={id("ilce")}
                  disabled={!seciliIlId}
                  value={seciliIlceAdi}
                  onChange={(e) => { setSeciliIlceAdi(e.target.value); hataSil("ilce"); }}
                  aria-invalid={Boolean(hatalar.ilce)}
                  className={`${GIRIS_SINIFI} px-2.5 disabled:bg-gray-100 disabled:text-gray-400 ${kenar(Boolean(hatalar.ilce))}`}
                >
                  <option value="">{seciliIlId ? "Seçiniz" : "Önce il seçiniz"}</option>
                  {ilceler.map((ilce) => (
                    <option key={ilce.id} value={ilce.ad}>{ilce.ad}</option>
                  ))}
                </select>
              </AlanKutusu>
            </div>
          </div>
          <div data-alan="adres">
            <AlanKutusu id={id("adres")} etiket="Açık Adres" hata={hatalar.adres} ipucu="Adresiniz yalnızca dernek yetkilileri tarafından görülür.">
              <textarea
                id={id("adres")}
                rows={2}
                maxLength={300}
                autoComplete="street-address"
                placeholder="Mahalle, cadde / sokak, bina ve daire no"
                value={adres}
                onChange={(e) => { setAdres(e.target.value); hataSil("adres"); }}
                aria-invalid={Boolean(hatalar.adres)}
                className={`${GIRIS_SINIFI} h-auto resize-none py-2.5 ${kenar(Boolean(hatalar.adres))}`}
              />
            </AlanKutusu>
          </div>
        </Bolum>

        {/* 3. İhtiyaç */}
        <Bolum no={3} ikon={faClipboardList} baslik="İhtiyaç Bilgileri" aciklama="Başvurunuzu doğru değerlendirebilmemiz için" gradyanId={gradyanId}>
          <div data-alan="ihtiyaclar">
            <p id={id("ihtiyac-etiket")} className="mb-1.5 block text-xs font-semibold text-gray-700">
              İhtiyaç Türü <span className="text-red-500" aria-hidden="true">*</span> <span className="font-normal text-gray-400">(birden fazla seçebilirsiniz)</span>
            </p>
            <div role="group" aria-labelledby={id("ihtiyac-etiket")} className="flex flex-wrap gap-1.5">
              {IHTIYAC_TURLERI.map((tur) => {
                const secili = ihtiyaclar.includes(tur);
                return (
                  <button
                    key={tur}
                    type="button"
                    onClick={() => ihtiyacDegistir(tur)}
                    aria-pressed={secili}
                    className={`ui-focus inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                      secili ? "border-orange-400 bg-orange-50 text-orange-800" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    {secili && <FontAwesomeIcon icon={faCheck} className="text-[10px]" />}
                    {tur}
                  </button>
                );
              })}
            </div>
            {hatalar.ihtiyaclar && (
              <p role="alert" className="mt-1.5 flex items-start gap-1 text-[11px] font-medium text-red-600">
                <FontAwesomeIcon icon={faCircleExclamation} className="mt-0.5 shrink-0" /> {hatalar.ihtiyaclar}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div data-alan="hane">
              <AlanKutusu id={id("hane")} etiket="Evde yaşayan kişi" hata={hatalar.hane}>
                <input id={id("hane")} type="number" inputMode="numeric" min={1} max={30} placeholder="Örn: 5" value={hane} onChange={(e) => { setHane(e.target.value); hataSil("hane"); }} aria-invalid={Boolean(hatalar.hane)} className={`${GIRIS_SINIFI} donation-amount ${kenar(Boolean(hatalar.hane))}`} />
              </AlanKutusu>
            </div>
            <div data-alan="cocuk">
              <AlanKutusu id={id("cocuk")} etiket="Çocuk sayısı" hata={hatalar.cocuk}>
                <input id={id("cocuk")} type="number" inputMode="numeric" min={0} max={20} placeholder="Örn: 3" value={cocuk} onChange={(e) => { setCocuk(e.target.value); hataSil("cocuk"); }} aria-invalid={Boolean(hatalar.cocuk)} className={`${GIRIS_SINIFI} donation-amount ${kenar(Boolean(hatalar.cocuk))}`} />
              </AlanKutusu>
            </div>
          </div>

          {Number(cocuk) > 0 && (
            <AlanKutusu id={id("yas")} etiket="Çocukların yaşları" zorunlu={false} ipucu="Kıyafet ve ayakkabı bedenleri için bize yol gösterir.">
              <input id={id("yas")} type="text" maxLength={80} placeholder="Örn: 4, 7 ve 9" value={cocukYaslari} onChange={(e) => setCocukYaslari(e.target.value)} className={`${GIRIS_SINIFI} ${kenar(false)}`} />
            </AlanKutusu>
          )}

          <div data-alan="aciklama">
            <AlanKutusu id={id("aciklama")} etiket="Durumunuz ve İhtiyacınız" hata={hatalar.aciklama} ipucu={`${aciklama.length} / ${ACIKLAMA_SINIRI} karakter`}>
              <textarea
                id={id("aciklama")}
                rows={5}
                maxLength={ACIKLAMA_SINIRI}
                placeholder="Ailenizin durumunu ve neye ihtiyaç duyduğunuzu kısaca anlatınız. Örn: Eşim çalışamıyor, üç çocuğumun kışlık montu ve botu yok."
                value={aciklama}
                onChange={(e) => { setAciklama(e.target.value); hataSil("aciklama"); }}
                aria-invalid={Boolean(hatalar.aciklama)}
                className={`${GIRIS_SINIFI} h-auto resize-none py-2.5 ${kenar(Boolean(hatalar.aciklama))}`}
              />
            </AlanKutusu>
          </div>

          <div data-alan="dosyalar">
            <p className="mb-1.5 block text-xs font-semibold text-gray-700">
              Fotoğraf <span className="font-normal text-gray-400">(isteğe bağlı, en fazla {FOTOGRAF_SINIRI} adet)</span>
            </p>
            <input ref={dosyaInputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { dosyaSec(e.target.files); e.target.value = ""; }} />
            <div className="grid grid-cols-4 gap-2">
              {dosyalar.map((d, i) => (
                <div key={`${d.name}-${i}`} className="relative aspect-square overflow-hidden rounded-xl border border-gray-200 bg-gray-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={onizlemeler[i]} alt={`Seçilen fotoğraf ${i + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setDosyalar((l) => l.filter((_, x) => x !== i))}
                    aria-label={`${i + 1}. fotoğrafı kaldır`}
                    className="absolute right-1 top-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-black/60 text-[11px] text-white hover:bg-black/80"
                  >
                    <FontAwesomeIcon icon={faXmark} />
                  </button>
                </div>
              ))}
              {dosyalar.length < FOTOGRAF_SINIRI && (
                <button
                  type="button"
                  onClick={() => dosyaInputRef.current?.click()}
                  className="ui-focus flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-gray-300 text-[11px] font-medium text-gray-500 hover:border-orange-300 hover:bg-orange-50/40 hover:text-orange-700"
                >
                  <FontAwesomeIcon icon={faCamera} className="text-lg" />
                  Ekle
                </button>
              )}
            </div>
            {hatalar.dosyalar ? (
              <p role="alert" className="mt-1.5 flex items-start gap-1 text-[11px] font-medium text-red-600">
                <FontAwesomeIcon icon={faCircleExclamation} className="mt-0.5 shrink-0" /> {hatalar.dosyalar}
              </p>
            ) : (
              <p className="mt-1.5 text-[11px] text-gray-500">Durumunuzu gösteren fotoğraflar değerlendirmeyi hızlandırır.</p>
            )}
          </div>
        </Bolum>

        {/* 4. Onaylar */}
        <Bolum no={4} ikon={faShieldHalved} baslik="Onay ve Gönderim" aciklama="Kişisel verileriniz hakkında bilgilendirme" gradyanId={gradyanId}>
          <p className="rounded-xl bg-gray-50 p-3 text-[11px] leading-relaxed text-gray-600">
            Bu formda paylaştığınız ad, telefon, adres ve durum bilgileri; 6698 sayılı Kişisel Verilerin Korunması Kanunu kapsamında yalnızca
            yardım başvurunuzun değerlendirilmesi ve size yardım ulaştırılması amacıyla Çocuklar Üşümesin Yardımlaşma ve Dayanışma Derneği
            tarafından işlenir.
          </p>

          <div data-alan="kvkk">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-gray-700">
              <input type="checkbox" checked={kvkk} onChange={(e) => { setKvkk(e.target.checked); hataSil("kvkk"); }} aria-invalid={Boolean(hatalar.kvkk)} className="mt-0.5 h-4 w-4 shrink-0 accent-orange-600" />
              <span>
                Verdiğim bilgilerin doğru olduğunu beyan ediyor, kişisel verilerimin yukarıda belirtilen amaçla işlenmesini kabul ediyorum.{" "}
                <span className="text-red-500" aria-hidden="true">*</span>
              </span>
            </label>
            {hatalar.kvkk && (
              <p role="alert" className="mt-1 flex items-start gap-1 pl-6 text-[11px] font-medium text-red-600">
                <FontAwesomeIcon icon={faCircleExclamation} className="mt-0.5 shrink-0" /> {hatalar.kvkk}
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-gray-700">
            <input type="checkbox" checked={paylasim} onChange={(e) => setPaylasim(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-orange-600" />
            <span>
              Bulunduğum şehirde bana doğrudan elden yardım ulaştırmak isteyen bağışçılarla adımın, ilçemin, ihtiyacımın ve telefon numaramın
              paylaşılmasına izin veriyorum. <span className="text-gray-400">(İsteğe bağlı; açık adresiniz paylaşılmaz.)</span>
            </span>
          </label>

          {/* Botlara karşı gizli alan */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>
              Web siteniz
              <input type="text" tabIndex={-1} autoComplete="off" value={tuzak} onChange={(e) => setTuzak(e.target.value)} />
            </label>
          </div>

          {genelHata && (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
              <FontAwesomeIcon icon={faCircleExclamation} className="mt-0.5 shrink-0" /> {genelHata}
            </p>
          )}

          <button
            type="submit"
            disabled={gonderiliyor}
            className="ui-focus flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-red-500 text-sm font-semibold text-white shadow-sm shadow-orange-500/20 transition-colors hover:from-orange-600 hover:to-red-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <FontAwesomeIcon icon={gonderiliyor ? faSpinner : faCheck} spin={gonderiliyor} className="text-xs" />
            {gonderiliyor ? "Başvurunuz gönderiliyor…" : "Başvuruyu Gönder"}
          </button>
        </Bolum>
      </form>
    </section>
  );
}
