"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowLeft,
  faCheck,
  faMagnifyingGlass,
  faPause,
  faPaperPlane,
  faPlay,
  faRotate,
  faSpinner,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import { adminIstek, hataMesaji } from "@/lib/adminApi";
import { ALAN_SINIFI, BUTON, FiltreCipleri, METIN_ALANI_SINIFI, tarihBicimle, useBildirim } from "@/components/admin/ortak";
import { OgretFormu } from "@/components/admin/dm/parcalar";
import {
  KATEGORI_ROZETI,
  TUR_ETIKETI,
  kisiAdi,
  type Kampanya,
  type Kategori,
  type Kisi,
  type Mesaj,
} from "@/components/admin/dm/tipler";

type Filtre = "tumu" | "bekleyen" | "bagisci" | "yardim";

const FILTRELER: { deger: Filtre; etiket: string }[] = [
  { deger: "tumu", etiket: "Tümü" },
  { deger: "bekleyen", etiket: "⚠️ Yönetici Bekleyenler" },
  { deger: "bagisci", etiket: "🤍 Bağışçılar" },
  { deger: "yardim", etiket: "🆘 Yardım İsteyenler" },
];

const YON_STILI: Record<Mesaj["yon"], string> = {
  gelen: "rounded-bl-sm border border-gray-200 bg-white text-gray-800",
  ai_giden: "rounded-br-sm bg-gradient-to-r from-orange-500 to-red-500 text-white",
  admin_giden: "rounded-br-sm bg-violet-600 text-white",
};

export default function SohbetlerSekmesi({
  kisiler,
  setKisiler,
  kampanyalar,
  hafizayaKaydet,
  kampanyalariYenile,
}: {
  kisiler: Kisi[];
  setKisiler: (fn: (k: Kisi[]) => Kisi[]) => void;
  kampanyalar: Kampanya[];
  hafizayaKaydet: (soru: string, cevap: string) => Promise<boolean>;
  kampanyalariYenile: () => void;
}) {
  const bildir = useBildirim();
  const [filtre, setFiltre] = useState<Filtre>("tumu");
  const [arama, setArama] = useState("");
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [mesajlar, setMesajlar] = useState<Mesaj[]>([]);
  const [yukleniyor, setYukleniyor] = useState(false);
  const [mesgul, setMesgul] = useState(false);
  const [yazi, setYazi] = useState("");
  const [ogretilen, setOgretilen] = useState<string | null>(null);
  const [ozetAcik, setOzetAcik] = useState(false);
  const [ozet, setOzet] = useState("");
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

  const listeyiYenile = useCallback(async () => {
    try {
      const veri = await adminIstek<{ kisiler: Kisi[] }>("dm-kisiler");
      setKisiler(() => veri.kisiler);
    } catch {
      // sessiz yenileme
    }
  }, [setKisiler]);

  const kisiSec = (id: string) => {
    setSeciliId(id);
    setMesajlar([]);
    setOgretilen(null);
    setOzetAcik(false);
    void konusmaGetir(id);
  };

  // Canlı görünüm: sekme açıkken 20 sn'de bir liste ve açık konuşma tazelenir.
  useEffect(() => {
    const zamanlayici = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void listeyiYenile();
      if (seciliId) void konusmaGetir(seciliId, true);
    }, 20_000);
    return () => clearInterval(zamanlayici);
  }, [seciliId, listeyiYenile, konusmaGetir]);

  useEffect(() => {
    sonRef.current?.scrollIntoView({ block: "end" });
  }, [mesajlar]);

  const filtreli = useMemo(() => {
    const terim = arama.trim().toLocaleLowerCase("tr");
    return kisiler.filter((k) => {
      if (filtre === "bekleyen" && !k.insan_bekliyor) return false;
      if (filtre === "bagisci" && k.kategori !== "bagisci") return false;
      if (filtre === "yardim" && k.kategori !== "yardim_isteyen") return false;
      if (!terim) return true;
      return [k.username, k.ad_soyad, k.son_mesaj, k.id].some((d) => d.toLocaleLowerCase("tr").includes(terim));
    });
  }, [kisiler, filtre, arama]);

  const bekleyenSayisi = kisiler.filter((k) => k.insan_bekliyor).length;

  const islem = async (govde: Record<string, unknown>, basari?: string) => {
    if (!secili) return;
    setMesgul(true);
    try {
      const veri = await adminIstek<{ kisi?: Kisi; mesaj?: Mesaj }>("dm-kisiler", {
        method: "POST",
        body: { id: secili.id, ...govde },
      });
      kisiYerlestir(veri.kisi);
      if (veri.mesaj) setMesajlar((m) => [...m, veri.mesaj!]);
      if (basari) bildir(basari, "basari");
      return true;
    } catch (err) {
      bildir(hataMesaji(err), "hata");
      return false;
    } finally {
      setMesgul(false);
    }
  };

  const mesajGonder = async (e: FormEvent) => {
    e.preventDefault();
    const metin = yazi.trim();
    if (!metin) return;
    if (await islem({ islem: "mesaj_gonder", mesaj: metin }, "Mesaj gönderildi; bu kişi için bot durduruldu.")) setYazi("");
  };

  const kisiyiSil = async () => {
    if (!secili || !window.confirm(`${kisiAdi(secili)} ve tüm konuşma geçmişi silinsin mi?`)) return;
    if (await islem({ islem: "sil" }, "Kişi silindi.")) {
      setKisiler((l) => l.filter((k) => k.id !== secili.id));
      setSeciliId(null);
    }
  };

  const kampanyaDegistir = async (kampanyaId: string, ekle: boolean) => {
    if (await islem({ islem: ekle ? "kampanyaya_ekle" : "kampanyadan_cikar", kampanya_id: kampanyaId }, ekle ? "Kampanyaya eklendi." : "Kampanyadan çıkarıldı.")) {
      kampanyalariYenile();
    }
  };

  /** Bir mesaj için "Doğrusunu Öğret" sorusu ve başlangıç cevabı. */
  const ogretBilgisi = (i: number): { soru: string; cevap: string } | null => {
    const m = mesajlar[i];
    if (m.yon === "gelen") {
      if (!m.mesaj || m.tur === "ek" || m.tur === "tepki") return null;
      const sonraki = mesajlar.slice(i + 1).find((x) => x.yon !== "gelen" && x.mesaj);
      return { soru: m.mesaj, cevap: sonraki?.mesaj ?? "" };
    }
    if (!m.mesaj || m.tur === "kampanya_tesekkur") return null;
    const onceki = [...mesajlar.slice(0, i)].reverse().find((x) => x.yon === "gelen" && x.mesaj && x.tur !== "ek");
    return onceki ? { soru: onceki.mesaj, cevap: m.mesaj } : null;
  };

  const kampanyaAdi = (id: string) => kampanyalar.find((k) => k.id === id)?.baslik ?? id;

  return (
    <div className="donation-panel min-w-0 overflow-hidden">
      <div className="grid min-h-[560px] min-w-0 md:grid-cols-[300px_minmax(0,1fr)]">
        {/* Kişi listesi */}
        <aside className={`min-w-0 border-gray-100 md:border-r ${secili ? "hidden md:block" : "block"}`}>
          <div className="space-y-2 border-b border-gray-100 p-3">
            <div className="relative">
              <FontAwesomeIcon icon={faMagnifyingGlass} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-gray-400" />
              <input value={arama} onChange={(e) => setArama(e.target.value)} placeholder="Kişi veya mesaj ara…" aria-label="Kişi ara" className={`${ALAN_SINIFI} pl-8`} />
            </div>
            <FiltreCipleri
              secenekler={FILTRELER.map((f) => (f.deger === "bekleyen" && bekleyenSayisi ? { ...f, etiket: `${f.etiket} (${bekleyenSayisi})` } : f))}
              secili={filtre}
              sec={setFiltre}
            />
          </div>
          <ul className="max-h-[620px] overflow-y-auto">
            {filtreli.length === 0 && <li className="p-6 text-center text-xs text-gray-400">Kişi yok.</li>}
            {filtreli.map((k) => (
              <li key={k.id}>
                <button
                  type="button"
                  onClick={() => kisiSec(k.id)}
                  className={`ui-focus flex w-full min-w-0 flex-col gap-0.5 border-b border-gray-50 px-3 py-2.5 text-left hover:bg-orange-50/50 ${k.id === seciliId ? "bg-orange-50" : ""}`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-gray-800">{kisiAdi(k)}</span>
                    {k.insan_bekliyor && <span title="Yönetici bekliyor">⚠️</span>}
                    {k.bot_durduruldu && <span title="Bot durduruldu" className="text-[10px] text-gray-400">⏸️</span>}
                    <span className="ml-auto shrink-0 text-[10px] text-gray-400">{tarihBicimle(k.son_mesaj_tarihi)}</span>
                  </span>
                  <span className="truncate text-xs text-gray-500">{k.son_mesaj || "—"}</span>
                  {k.kategori !== "genel" && (
                    <span className={`w-fit rounded-full border px-1.5 text-[9px] font-semibold ${KATEGORI_ROZETI[k.kategori].sinif}`}>
                      {KATEGORI_ROZETI[k.kategori].etiket}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </aside>

        {/* Konuşma */}
        <section className={`min-w-0 flex-col ${secili ? "flex" : "hidden md:flex"}`}>
          {!secili ? (
            <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-gray-400">
              Soldan bir kişi seçin. Instagram ve ManyChat&apos;ten gelen tüm konuşmalar burada.
            </div>
          ) : (
            <>
              <header className="space-y-2 border-b border-gray-100 p-3">
                <div className="flex min-w-0 items-center gap-2">
                  <button type="button" onClick={() => setSeciliId(null)} aria-label="Listeye dön" className={`${BUTON.ikincil} md:hidden`}>
                    <FontAwesomeIcon icon={faArrowLeft} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-gray-800">{kisiAdi(secili)}</p>
                    <p className="truncate text-[11px] text-gray-500">
                      {secili.ad_soyad && secili.username ? `${secili.ad_soyad} · ` : ""}
                      {secili.kanal === "manychat" ? "ManyChat" : "Instagram"} · {secili.bot_durduruldu ? "⏸️ Bot durduruldu" : "▶️ Bot aktif"}
                    </p>
                  </div>
                  <button type="button" onClick={() => void konusmaGetir(secili.id)} aria-label="Yenile" className={BUTON.ikincil}>
                    <FontAwesomeIcon icon={faRotate} spin={yukleniyor} />
                  </button>
                  <button
                    type="button"
                    disabled={mesgul}
                    onClick={() => void islem({ islem: "bot_durumu", durduruldu: !secili.bot_durduruldu }, secili.bot_durduruldu ? "Bot bu kişi için yeniden başlatıldı." : "Bot bu kişi için durduruldu.")}
                    className={secili.bot_durduruldu ? BUTON.basari : BUTON.tehlike}
                  >
                    <FontAwesomeIcon icon={secili.bot_durduruldu ? faPlay : faPause} />
                    {secili.bot_durduruldu ? "Botu Başlat" : "Botu Durdur"}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {secili.insan_bekliyor && (
                    <button type="button" disabled={mesgul} onClick={() => void islem({ islem: "insan_tamam" }, "İlgilenildi olarak işaretlendi.")} className={`${BUTON.ikincil} h-7 border-amber-200 bg-amber-50 text-amber-700`}>
                      <FontAwesomeIcon icon={faCheck} /> ⚠️ Yönetici bekliyor · İlgilendim
                    </button>
                  )}
                  <select
                    value={secili.kategori}
                    disabled={mesgul}
                    onChange={(e) => void islem({ islem: "kategori", kategori: e.target.value as Kategori })}
                    aria-label="Kategori"
                    className="h-7 rounded-lg border border-gray-200 bg-white px-2 text-[11px] font-semibold text-gray-700"
                  >
                    <option value="genel">Genel</option>
                    <option value="bagisci">🤍 Bağışçı</option>
                    <option value="yardim_isteyen">🆘 Yardım İsteyen</option>
                  </select>
                  {secili.ilgili_kampanyalar.map((id) => (
                    <span key={id} className="inline-flex items-center gap-1 rounded-full border border-orange-100 bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-700">
                      🎁 {kampanyaAdi(id)}
                      <button type="button" onClick={() => void kampanyaDegistir(id, false)} aria-label="Kampanyadan çıkar" className="text-orange-400 hover:text-orange-700">×</button>
                    </span>
                  ))}
                  <select
                    value=""
                    disabled={mesgul}
                    onChange={(e) => e.target.value && void kampanyaDegistir(e.target.value, true)}
                    aria-label="Kampanyaya ekle"
                    className="h-7 rounded-lg border border-dashed border-gray-300 bg-white px-2 text-[11px] text-gray-600"
                  >
                    <option value="">+ Kampanyaya ekle</option>
                    {kampanyalar.filter((k) => !secili.ilgili_kampanyalar.includes(k.id)).map((k) => (
                      <option key={k.id} value={k.id}>{k.baslik}</option>
                    ))}
                  </select>
                  <button type="button" onClick={() => { setOzet(secili.ozet_hafiza); setOzetAcik((a) => !a); }} className="text-[11px] font-semibold text-orange-600 hover:text-orange-700">
                    🧠 Kişi hafızası
                  </button>
                  <button type="button" onClick={() => void kisiyiSil()} aria-label="Kişiyi sil" className="ml-auto text-[11px] text-red-500 hover:text-red-700">
                    <FontAwesomeIcon icon={faTrash} />
                  </button>
                </div>

                {ozetAcik ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (await islem({ islem: "ozet", ozet_hafiza: ozet }, "Kişi hafızası kaydedildi.")) setOzetAcik(false);
                    }}
                    className="space-y-1.5"
                  >
                    <textarea value={ozet} onChange={(e) => setOzet(e.target.value)} rows={3} maxLength={1500} aria-label="Kişi hafızası" placeholder="Bu kişi hakkında AI'nın bilmesi gerekenler…" className={`${METIN_ALANI_SINIFI} text-xs`} />
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setOzetAcik(false)} className={BUTON.ikincil}>Vazgeç</button>
                      <button type="submit" disabled={mesgul} className={`${BUTON.ana} h-9`}>Kaydet</button>
                    </div>
                  </form>
                ) : (
                  secili.ozet_hafiza && <p className="line-clamp-2 break-words text-[11px] italic text-gray-500">🧠 {secili.ozet_hafiza}</p>
                )}
              </header>

              <div className="max-h-[480px] min-h-[300px] flex-1 space-y-2 overflow-y-auto bg-gray-50 p-3">
                {yukleniyor && mesajlar.length === 0 && (
                  <p className="py-6 text-center text-xs text-gray-400"><FontAwesomeIcon icon={faSpinner} spin className="mr-1" /> Yükleniyor…</p>
                )}
                {!yukleniyor && mesajlar.length === 0 && <p className="py-6 text-center text-xs text-gray-400">Mesaj yok.</p>}
                {mesajlar.map((m, i) => {
                  const ogret = ogretBilgisi(i);
                  const giden = m.yon !== "gelen";
                  return (
                    <div key={m.id} className={`flex ${giden ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${m.durum === "hata" ? "rounded-br-sm border border-red-100 bg-red-50 text-red-600" : YON_STILI[m.yon]}`}>
                        {TUR_ETIKETI[m.tur] && <span className="mb-0.5 block text-[10px] font-semibold opacity-75">{TUR_ETIKETI[m.tur]}</span>}
                        {m.gorsel_url && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.gorsel_url} alt="" className="mb-1 max-h-48 rounded-lg object-cover" loading="lazy" />
                        )}
                        {m.durum === "hata" ? `⚠️ Cevap gönderilemedi: ${m.not ?? ""}` : m.mesaj}
                        <span className={`mt-1 block text-[10px] ${giden && m.durum !== "hata" ? "text-white/75" : "text-gray-400"}`}>
                          {m.yon === "ai_giden" ? "🤖 AI · " : m.yon === "admin_giden" ? "👤 Yönetici · " : ""}
                          {tarihBicimle(m.tarih)}
                        </span>
                        {ogret && ogretilen !== m.id && (
                          <button type="button" onClick={() => setOgretilen(m.id)} className={`mt-1 block text-[11px] font-semibold ${giden ? "text-white hover:text-white/80" : "text-orange-600 hover:text-orange-700"}`}>
                            ✏️ Doğrusunu Öğret
                          </button>
                        )}
                        {ogret && ogretilen === m.id && (
                          <div className="text-gray-800">
                            <OgretFormu soru={ogret.soru} baslangic={ogret.cevap.includes("[INSANA_DEVRET]") ? "" : ogret.cevap} kaydet={hafizayaKaydet} kapat={() => setOgretilen(null)} />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={sonRef} />
              </div>

              <form onSubmit={mesajGonder} className="flex min-w-0 gap-2 border-t border-gray-100 p-3">
                <input value={yazi} onChange={(e) => setYazi(e.target.value)} maxLength={2000} placeholder="Yönetici olarak cevap yaz (bot bu kişi için durur)…" aria-label="Cevap yaz" className={ALAN_SINIFI} />
                <button type="submit" disabled={mesgul || !yazi.trim()} aria-label="Gönder" className={`${BUTON.ana} shrink-0`}>
                  <FontAwesomeIcon icon={mesgul ? faSpinner : faPaperPlane} spin={mesgul} />
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
