"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowLeft,
  faCircleInfo,
  faInbox,
  faMagnifyingGlass,
  faPaperPlane,
  faSpinner,
  faTrash,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { adminIstek, hataMesaji } from "@/lib/adminApi";
import { BUTON, Dugme, METIN_ALANI_SINIFI, useBildirim } from "@/components/admin/ortak";
import { OgretFormu } from "@/components/admin/dm/parcalar";
import {
  KATEGORI_ROZETI,
  TUR_ETIKETI,
  kisiAdi,
  type Gonderi,
  type Hafiza,
  type Kategori,
  type Kisi,
  type Mesaj,
} from "@/components/admin/dm/tipler";

export type SohbetFiltresi = "tumu" | "bekleyen" | "bagisci" | "yardim";

const FILTRELER: { deger: SohbetFiltresi; etiket: string }[] = [
  { deger: "tumu", etiket: "Tümü" },
  { deger: "bekleyen", etiket: "Sizi bekleyen" },
  { deger: "bagisci", etiket: "Bağışçılar" },
  { deger: "yardim", etiket: "Yardım isteyen" },
];

const saatFormati = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" });
const gunFormati = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" });
const tamFormat = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" });

/** Liste için kısa zaman: bugünse saat, değilse gün. */
function kisaZaman(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "";
  return t.toDateString() === new Date().toDateString() ? saatFormati.format(t) : gunFormati.format(t);
}

const AVATAR_RENKLERI = ["bg-orange-100 text-orange-700", "bg-rose-100 text-rose-700", "bg-sky-100 text-sky-700", "bg-violet-100 text-violet-700", "bg-emerald-100 text-emerald-700", "bg-amber-100 text-amber-700"];

function Avatar({ kisi, buyuk = false }: { kisi: Kisi; buyuk?: boolean }) {
  const harf = (kisi.username || kisi.ad_soyad || "?").replace(/^@/, "").charAt(0).toLocaleUpperCase("tr");
  const renk = AVATAR_RENKLERI[[...kisi.id].reduce((t, c) => t + c.charCodeAt(0), 0) % AVATAR_RENKLERI.length];
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-full font-bold ${renk} ${buyuk ? "h-16 w-16 text-2xl" : "h-10 w-10 text-sm"}`}>
      {harf}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Kişi bilgisi paneli                                                 */
/* ------------------------------------------------------------------ */

function KisiDetayi({
  kisi,
  kampanyalar,
  mesgul,
  islem,
  kampanyaDegistir,
  sil,
  kapat,
}: {
  kisi: Kisi;
  kampanyalar: Gonderi[];
  mesgul: boolean;
  islem: (govde: Record<string, unknown>, basari?: string) => Promise<unknown>;
  kampanyaDegistir: (id: string, ekle: boolean) => void;
  sil: () => void;
  kapat: () => void;
}) {
  const [ozet, setOzet] = useState(kisi.ozet_hafiza);
  const kampanyaAdi = (id: string) => kampanyalar.find((k) => k.id === id)?.baslik ?? id;
  const eklenebilir = kampanyalar.filter((k) => !kisi.ilgili_kampanyalar.includes(k.id));

  return (
    <aside className="fixed inset-0 z-[70] flex flex-col bg-white xl:static xl:z-auto xl:w-80 xl:shrink-0 xl:border-l xl:border-gray-200">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-gray-100 px-4">
        <h3 className="text-sm font-bold text-gray-900">Kişi bilgisi</h3>
        <button type="button" onClick={kapat} aria-label="Kapat" className="ui-focus flex h-9 w-9 items-center justify-center rounded-xl text-gray-500 hover:bg-gray-100">
          <FontAwesomeIcon icon={faXmark} />
        </button>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex flex-col items-center text-center">
          <Avatar kisi={kisi} buyuk />
          <p className="mt-2 text-base font-bold text-gray-900">{kisiAdi(kisi)}</p>
          {kisi.ad_soyad && kisi.username && <p className="text-xs text-gray-500">{kisi.ad_soyad}</p>}
          <p className="mt-1 text-[11px] text-gray-400">
            {kisi.kanal === "manychat" ? "ManyChat" : "Instagram"} · İlk mesaj {tamFormat.format(new Date(kisi.created_at))}
          </p>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold text-gray-700">Kategori</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-gray-100 p-1">
            {(["genel", "bagisci", "yardim_isteyen"] as Kategori[]).map((k) => (
              <button
                key={k}
                type="button"
                disabled={mesgul}
                onClick={() => kisi.kategori !== k && void islem({ islem: "kategori", kategori: k })}
                className={`ui-focus rounded-lg px-1 py-1.5 text-[11px] font-semibold ${kisi.kategori === k ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}
              >
                {k === "genel" ? "Genel" : k === "bagisci" ? "Bağışçı" : "Yardım ist."}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold text-gray-700">Destek olduğu gönderiler</p>
          {kisi.ilgili_kampanyalar.length === 0 ? (
            <p className="text-xs text-gray-400">Yok</p>
          ) : (
            <ul className="space-y-1.5">
              {kisi.ilgili_kampanyalar.map((id) => (
                <li key={id} className="flex items-center justify-between gap-2 rounded-xl border border-orange-100 bg-orange-50 px-3 py-2 text-xs text-orange-800">
                  <span className="min-w-0 truncate">🎁 {kampanyaAdi(id)}</span>
                  <button type="button" onClick={() => kampanyaDegistir(id, false)} aria-label="Kampanyadan çıkar" className="shrink-0 text-orange-400 hover:text-orange-700">
                    <FontAwesomeIcon icon={faXmark} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {eklenebilir.length > 0 && (
            <select
              value=""
              disabled={mesgul}
              onChange={(e) => e.target.value && kampanyaDegistir(e.target.value, true)}
              aria-label="Gönderiye ekle"
              className="mt-2 h-9 w-full rounded-xl border border-dashed border-gray-300 bg-white px-2 text-xs text-gray-600"
            >
              <option value="">+ Gönderiye destekçi olarak ekle</option>
              {eklenebilir.map((k) => (
                <option key={k.id} value={k.id}>{k.baslik}</option>
              ))}
            </select>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void islem({ islem: "ozet", ozet_hafiza: ozet }, "Not kaydedildi.");
          }}
        >
          <p className="mb-1 text-xs font-semibold text-gray-700">Asistanın bu kişi hakkındaki notu</p>
          <p className="mb-2 text-[11px] text-gray-400">Asistan konuştukça kendisi günceller; siz de düzeltebilirsiniz.</p>
          <textarea value={ozet} onChange={(e) => setOzet(e.target.value)} rows={4} maxLength={1500} aria-label="Kişi notu" className={`${METIN_ALANI_SINIFI} text-xs`} />
          {ozet !== kisi.ozet_hafiza && (
            <button type="submit" disabled={mesgul} className={`${BUTON.ana} mt-2 h-9 w-full`}>Notu kaydet</button>
          )}
        </form>

        <button type="button" onClick={sil} className={`${BUTON.tehlike} w-full`}>
          <FontAwesomeIcon icon={faTrash} /> Kişiyi ve konuşmayı sil
        </button>
      </div>
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Ana bileşen                                                         */
/* ------------------------------------------------------------------ */

export default function SohbetlerSekmesi({
  kisiler,
  setKisiler,
  kampanyalar,
  asistanAcik,
  hafizayaKaydet,
  hafizaGuncelle,
  kampanyalariYenile,
  sohbetAcikDegisti,
}: {
  kisiler: Kisi[];
  asistanAcik: boolean;
  hafizaGuncelle: (h: Hafiza[]) => void;
  setKisiler: (fn: (k: Kisi[]) => Kisi[]) => void;
  kampanyalar: Gonderi[];
  hafizayaKaydet: (soru: string, cevap: string) => Promise<boolean>;
  kampanyalariYenile: () => void;
  sohbetAcikDegisti: (acik: boolean) => void;
}) {
  const bildir = useBildirim();
  const [filtre, setFiltre] = useState<SohbetFiltresi>("tumu");
  const [arama, setArama] = useState("");
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [mesajlar, setMesajlar] = useState<Mesaj[]>([]);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [mesgul, setMesgul] = useState(false);
  const [yazi, setYazi] = useState("");
  const [ogretilen, setOgretilen] = useState<string | null>(null);
  const [detayAcik, setDetayAcik] = useState(false);
  /** Gönderilen cevabı asistan öğrensin mi? Kişi "sizi bekliyor" ise açık başlar. */
  const [ogren, setOgren] = useState(false);
  const sonRef = useRef<HTMLDivElement>(null);

  const secili = kisiler.find((k) => k.id === seciliId) ?? null;

  const kisiYerlestir = useCallback(
    (kisi: Kisi | undefined) => {
      if (kisi) setKisiler((l) => l.map((k) => (k.id === kisi.id ? kisi : k)));
    },
    [setKisiler]
  );

  const konusmaGetir = useCallback(
    async (id: string, sessiz = false) => {
      if (!sessiz) setYukleniyor(true);
      try {
        const veri = await adminIstek<{ kisi: Kisi; mesajlar: Mesaj[] }>("dm-kisiler", { sorgu: { id } });
        setMesajlar(veri.mesajlar);
        kisiYerlestir(veri.kisi);
      } catch (err) {
        if (!sessiz) bildir(hataMesaji(err), "hata");
      } finally {
        if (!sessiz) setYukleniyor(false);
      }
    },
    [bildir, kisiYerlestir]
  );

  const kisiSec = (id: string | null) => {
    setSeciliId(id);
    setMesajlar([]);
    setOgretilen(null);
    setDetayAcik(false);
    setYazi("");
    setOgren(Boolean(kisiler.find((k) => k.id === id)?.insan_bekliyor));
    sohbetAcikDegisti(id !== null);
    if (id) void konusmaGetir(id);
  };

  // Canlı görünüm: ekran açıkken 20 sn'de bir liste ve açık konuşma tazelenir.
  useEffect(() => {
    const zamanlayici = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      adminIstek<{ kisiler: Kisi[] }>("dm-kisiler").then(
        (v) => setKisiler(() => v.kisiler),
        () => {}
      );
      if (seciliId) void konusmaGetir(seciliId, true);
    }, 20_000);
    return () => clearInterval(zamanlayici);
  }, [seciliId, konusmaGetir, setKisiler]);

  // Ekrandan çıkılırsa alt menü yeniden görünsün.
  useEffect(() => () => sohbetAcikDegisti(false), [sohbetAcikDegisti]);

  useEffect(() => {
    sonRef.current?.scrollIntoView({ block: "end" });
  }, [mesajlar]);

  const sayilar: Record<SohbetFiltresi, number> = {
    tumu: kisiler.length,
    bekleyen: kisiler.filter((k) => k.insan_bekliyor).length,
    bagisci: kisiler.filter((k) => k.kategori === "bagisci").length,
    yardim: kisiler.filter((k) => k.kategori === "yardim_isteyen").length,
  };

  const filtreli = useMemo(() => {
    const terim = arama.trim().toLocaleLowerCase("tr");
    return kisiler.filter((k) => {
      if (filtre === "bekleyen" && !k.insan_bekliyor) return false;
      if (filtre === "bagisci" && k.kategori !== "bagisci") return false;
      if (filtre === "yardim" && k.kategori !== "yardim_isteyen") return false;
      if (!terim) return true;
      return [k.username, k.ad_soyad, k.son_mesaj].some((d) => d.toLocaleLowerCase("tr").includes(terim));
    });
  }, [kisiler, filtre, arama]);

  const islem = async (govde: Record<string, unknown>, basari?: string) => {
    if (!secili) return;
    setMesgul(true);
    try {
      const veri = await adminIstek<{ kisi?: Kisi; mesaj?: Mesaj; ogrenildi?: boolean; hafiza?: Hafiza[] }>("dm-kisiler", {
        method: "POST",
        body: { id: secili.id, ...govde },
      });
      kisiYerlestir(veri.kisi);
      if (veri.mesaj) setMesajlar((m) => [...m, veri.mesaj!]);
      if (veri.hafiza) hafizaGuncelle(veri.hafiza);
      if (basari) bildir(veri.ogrenildi ? `${basari} Asistan bu cevabı öğrendi.` : basari, "basari");
      return veri;
    } catch (err) {
      bildir(hataMesaji(err), "hata");
      return null;
    } finally {
      setMesgul(false);
    }
  };

  const mesajGonder = async (e: FormEvent) => {
    e.preventDefault();
    const metin = yazi.trim();
    if (!metin) return;
    if (await islem({ islem: "mesaj_gonder", mesaj: metin, ogren }, "Cevabınız gönderildi.")) {
      setYazi("");
      setOgren(false);
    }
  };

  const kisiyiSil = async () => {
    if (!secili || !window.confirm(`${kisiAdi(secili)} ve tüm konuşması silinsin mi? Bu geri alınamaz.`)) return;
    const id = secili.id;
    if (await islem({ islem: "sil" }, "Kişi silindi.")) {
      setKisiler((l) => l.filter((k) => k.id !== id));
      kisiSec(null);
    }
  };

  const kampanyaDegistir = async (kampanyaId: string, ekle: boolean) => {
    if (await islem({ islem: ekle ? "kampanyaya_ekle" : "kampanyadan_cikar", kampanya_id: kampanyaId }, ekle ? "Destekçi olarak eklendi." : "Gönderiden çıkarıldı.")) {
      kampanyalariYenile();
    }
  };

  /** "Doğrusunu öğret": yalnızca giden cevaplarda, cevapladığı soru ile. */
  const ogretBilgisi = (i: number): { soru: string; cevap: string } | null => {
    const m = mesajlar[i];
    if (m.yon === "gelen" || !m.mesaj || m.tur === "kampanya_tesekkur" || m.durum === "hata") return null;
    const onceki = [...mesajlar.slice(0, i)].reverse().find((x) => x.yon === "gelen" && x.mesaj && x.tur !== "ek");
    return onceki ? { soru: onceki.mesaj, cevap: m.mesaj } : null;
  };

  return (
    <div className="flex h-full min-h-0">
      {/* Kişi listesi */}
      <aside className={`min-h-0 w-full flex-col border-r border-gray-200 bg-white md:flex md:w-80 lg:w-96 ${secili ? "hidden" : "flex"}`}>
        <div className="shrink-0 space-y-3 border-b border-gray-100 p-3">
          <div className="relative">
            <FontAwesomeIcon icon={faMagnifyingGlass} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-xs text-gray-400" />
            <input
              value={arama}
              onChange={(e) => setArama(e.target.value)}
              placeholder="Ara"
              aria-label="Kişi veya mesaj ara"
              className="h-10 w-full rounded-xl border-0 bg-gray-100 pl-9 pr-3 text-sm text-gray-800 placeholder:text-gray-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-300"
            />
          </div>
          <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3">
            {FILTRELER.map((f) => (
              <button
                key={f.deger}
                type="button"
                onClick={() => setFiltre(f.deger)}
                className={`ui-focus shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                  filtre === f.deger ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {f.etiket}
                {sayilar[f.deger] > 0 && (
                  <span className={`ml-1.5 ${filtre === f.deger ? "text-white/70" : f.deger === "bekleyen" ? "font-bold text-amber-600" : "text-gray-400"}`}>
                    {sayilar[f.deger]}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <ul className="min-h-0 flex-1 overflow-y-auto">
          {filtreli.length === 0 && (
            <li className="flex flex-col items-center gap-2 p-10 text-center text-sm text-gray-400">
              <FontAwesomeIcon icon={faInbox} className="text-2xl text-gray-300" />
              {kisiler.length === 0 ? "Henüz mesaj yok. Instagram'dan mesaj geldiğinde burada görünecek." : "Bu filtrede kişi yok."}
            </li>
          )}
          {filtreli.map((k) => (
            <li key={k.id}>
              <button
                type="button"
                onClick={() => kisiSec(k.id)}
                className={`ui-focus flex w-full min-w-0 items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-gray-50 ${k.id === seciliId ? "bg-orange-50/70" : ""}`}
              >
                <Avatar kisi={k} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate text-sm font-semibold text-gray-900">{kisiAdi(k)}</span>
                    <span className={`ml-auto shrink-0 text-[11px] ${k.insan_bekliyor ? "font-semibold text-amber-600" : "text-gray-400"}`}>{kisaZaman(k.son_mesaj_tarihi)}</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5">
                    <span className="truncate text-xs text-gray-500">{k.son_mesaj || "—"}</span>
                    <span className="ml-auto flex shrink-0 items-center gap-1">
                      {k.bot_durduruldu && <span className="rounded bg-gray-100 px-1 text-[9px] font-semibold text-gray-500">BOT KAPALI</span>}
                      {k.insan_bekliyor && <span className="h-2.5 w-2.5 rounded-full bg-amber-500" title="Sizi bekliyor" />}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {/* Konuşma */}
      <section className={`min-h-0 min-w-0 flex-1 flex-col bg-slate-50 ${secili ? "flex" : "hidden md:flex"}`}>
        {!secili ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
            <FontAwesomeIcon icon={faInbox} className="text-4xl text-gray-300" />
            <p className="text-sm font-semibold text-gray-600">Bir konuşma seçin</p>
            <p className="max-w-xs text-xs text-gray-400">Instagram ve ManyChat&apos;ten gelen tüm mesajlar soldaki listede.</p>
          </div>
        ) : (
          <>
            <header className="flex h-16 shrink-0 items-center gap-2 border-b border-gray-200 bg-white px-2 sm:px-4">
              <button type="button" onClick={() => kisiSec(null)} aria-label="Listeye dön" className="ui-focus flex h-9 w-9 items-center justify-center rounded-xl text-gray-600 hover:bg-gray-100 md:hidden">
                <FontAwesomeIcon icon={faArrowLeft} />
              </button>
              <button type="button" onClick={() => setDetayAcik(true)} className="ui-focus flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 text-left">
                <Avatar kisi={secili} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-gray-900">{kisiAdi(secili)}</span>
                  <span className="block truncate text-[11px] text-gray-500">
                    {secili.kategori !== "genel" ? `${KATEGORI_ROZETI[secili.kategori].etiket} · ` : ""}
                    {secili.kanal === "manychat" ? "ManyChat" : "Instagram"}
                  </span>
                </span>
              </button>
              <label className="flex shrink-0 items-center gap-2 text-xs font-semibold text-gray-600">
                <span className="hidden sm:inline">Bot</span>
                <Dugme
                  acik={!secili.bot_durduruldu}
                  mesgul={mesgul}
                  degistir={(acik) => void islem({ islem: "bot_durumu", durduruldu: !acik }, acik ? "Bot bu kişiye yeniden cevap verecek." : "Bot bu kişiye artık cevap vermeyecek.")}
                  etiket="Bu kişi için bot"
                />
              </label>
              <button type="button" onClick={() => setDetayAcik((a) => !a)} aria-label="Kişi bilgisi" className={`ui-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-xl hover:bg-gray-100 ${detayAcik ? "text-orange-600" : "text-gray-500"}`}>
                <FontAwesomeIcon icon={faCircleInfo} />
              </button>
            </header>

            {secili.insan_bekliyor && (
              <div className="flex shrink-0 items-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2.5">
                <p className="min-w-0 flex-1 text-xs text-amber-800">
                  <b>Asistan bu mesaja nasıl cevap vereceğini bilemedi.</b> Cevabı aşağıya yazın: takipçiye gider, asistan da öğrenir.
                </p>
                <button type="button" disabled={mesgul} onClick={() => void islem({ islem: "insan_tamam" }, "Tamamlandı olarak işaretlendi.")} className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600">
                  İlgilendim
                </button>
              </div>
            )}
            {secili.bot_durduruldu && !secili.insan_bekliyor && (
              <div className="shrink-0 border-b border-gray-200 bg-gray-100 px-4 py-2 text-center text-[11px] text-gray-600">
                Asistan bu kişiye cevap vermiyor. Yeniden başlatmak için sağ üstteki <b>Bot</b> düğmesini açın.
              </div>
            )}
            {!asistanAcik && !secili.bot_durduruldu && !secili.insan_bekliyor && (
              <div className="shrink-0 border-b border-gray-200 bg-gray-100 px-4 py-2 text-center text-[11px] text-gray-600">
                Asistan genel olarak kapalı; kimseye otomatik cevap gitmiyor.
              </div>
            )}

            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-4 sm:px-6">
              {yukleniyor && mesajlar.length === 0 && (
                <p className="py-10 text-center text-xs text-gray-400"><FontAwesomeIcon icon={faSpinner} spin className="mr-1.5" />Yükleniyor…</p>
              )}
              {mesajlar.map((m, i) => {
                const ogret = ogretBilgisi(i);
                const giden = m.yon !== "gelen";
                const yeniGun = i === 0 || new Date(mesajlar[i - 1].tarih).toDateString() !== new Date(m.tarih).toDateString();
                const bilinmiyor = m.yon === "gelen" && m.durum === "insana_devredildi";
                const balon =
                  m.durum === "hata"
                    ? "border border-red-200 bg-red-50 text-red-700"
                    : bilinmiyor
                      ? "border-2 border-amber-300 bg-amber-50 text-gray-800"
                    : m.yon === "gelen"
                      ? "border border-gray-200 bg-white text-gray-800"
                      : m.yon === "ai_giden"
                        ? "bg-orange-500 text-white"
                        : "bg-gray-800 text-white";
                return (
                  <div key={m.id}>
                    {yeniGun && (
                      <p className="my-3 text-center text-[11px] font-medium text-gray-400">{tamFormat.format(new Date(m.tarih))}</p>
                    )}
                    <div className={`flex ${giden ? "justify-end" : "justify-start"}`}>
                      <div className="flex max-w-[85%] flex-col sm:max-w-[70%]">
                        <div className={`whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm ${giden ? "rounded-br-md" : "rounded-bl-md"} ${balon}`}>
                          {TUR_ETIKETI[m.tur] && <span className="mb-1 block text-[10px] font-semibold opacity-70">{TUR_ETIKETI[m.tur]}</span>}
                          {m.gorsel_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={m.gorsel_url} alt="" loading="lazy" className="mb-1 max-h-60 rounded-xl object-cover" />
                          )}
                          {m.durum === "hata" ? `Cevap gönderilemedi. ${m.not ?? ""}` : m.mesaj}
                        </div>
                        <span className={`mt-0.5 px-1 text-[10px] text-gray-400 ${giden ? "text-right" : ""}`}>
                          {bilinmiyor && <span className="font-semibold text-amber-600">Asistan cevap veremedi · </span>}
                          {m.yon === "ai_giden" ? "Asistan · " : m.yon === "admin_giden" ? "Siz · " : ""}
                          {saatFormati.format(new Date(m.tarih))}
                          {ogret && ogretilen !== m.id && (
                            <button type="button" onClick={() => setOgretilen(m.id)} className="ml-2 font-semibold text-orange-600 hover:text-orange-700">
                              Doğrusunu öğret
                            </button>
                          )}
                        </span>
                        {ogret && ogretilen === m.id && (
                          <OgretFormu soru={ogret.soru} baslangic={ogret.cevap} kaydet={hafizayaKaydet} kapat={() => setOgretilen(null)} />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={sonRef} />
            </div>

            <label className="flex shrink-0 items-center gap-2 border-t border-gray-200 bg-white px-3 pt-2 text-[11px] text-gray-600 sm:px-4">
              <input type="checkbox" checked={ogren} onChange={(e) => setOgren(e.target.checked)} />
              Asistan bu cevabı öğrensin (benzer sorulara kendisi cevap versin)
            </label>
            <form onSubmit={mesajGonder} className="flex shrink-0 items-end gap-2 bg-white p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:p-3">
              <textarea
                value={yazi}
                onChange={(e) => setYazi(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                rows={1}
                maxLength={2000}
                placeholder="Cevabınızı yazın…"
                aria-label="Cevap yazın"
                className="max-h-32 min-h-[40px] flex-1 resize-none rounded-2xl border-0 bg-gray-100 px-4 py-2.5 text-sm text-gray-800 placeholder:text-gray-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-300"
              />
              <button type="submit" disabled={mesgul || !yazi.trim()} aria-label="Gönder" className="ui-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-orange-500 text-white hover:bg-orange-600 disabled:opacity-40">
                <FontAwesomeIcon icon={mesgul ? faSpinner : faPaperPlane} spin={mesgul} />
              </button>
            </form>
          </>
        )}
      </section>

      {secili && detayAcik && (
        <KisiDetayi
          key={secili.id}
          kisi={secili}
          kampanyalar={kampanyalar}
          mesgul={mesgul}
          islem={islem}
          kampanyaDegistir={(id, ekle) => void kampanyaDegistir(id, ekle)}
          sil={() => void kisiyiSil()}
          kapat={() => setDetayAcik(false)}
        />
      )}
    </div>
  );
}
