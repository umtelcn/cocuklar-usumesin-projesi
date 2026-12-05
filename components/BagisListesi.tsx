"use client";

import { useState, useEffect, useId, useMemo } from "react";
import { supabase } from "@/lib/supabaseClient";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import GradyenIkon, { GradyanTanimi } from "@/components/ui/GradyenIkon";
import { sonBagisSil, useSonBagislar } from "@/lib/sonBagis";
import { paraFormati } from "@/lib/format";
import type { Urun } from "@/components/bagis/types";
import {
  faChevronDown,
  faComment,
  faHandHoldingHeart,
  faPenToSquare,
  faCheck,
  faXmark,
  faSpinner,
  faShieldHalved,
  faUser,
  faHeart,
} from "@fortawesome/free-solid-svg-icons";
import { faInstagram } from "@fortawesome/free-brands-svg-icons";

/**
 * "urun": `/destek` — ürün bağışları, ürün rozetleriyle (`1 Ayakkabı`, `1 Mont`).
 * "nakdi": `/` — tüm bağışlar, ad/Instagram, TL tutarı, (varsa) ürün rozetleri ve mesajla.
 */
export type BagisListesiGorunumu = "urun" | "nakdi";

interface UrunKalemi {
  adet: number;
  ad: string;
  gorsel: string;
}

interface BagisKisi {
  id: number;
  ad_soyad: string | null;
  instagram_kullanici_adi: string | null;
  mesaj: string | null;
  is_anonymous: boolean | null;
}

interface BagisKaydi extends BagisKisi {
  nakdi_tutar: number | null;
  toplam_tutar: number | null;
}

/** Veritabanından gelen ham kayıt: ürün adları `urunler` prop'undan çözülür. */
interface HamBagis extends BagisKaydi {
  kalemler: { urun_id: number; adet: number }[];
}

interface ListeBagisi extends BagisKaydi {
  urunler: UrunKalemi[];
}

/** İlk açılışta ve "Devamını gör" ile her seferinde eklenen kart sayısı. */
const SAYFA_BOYUTU = 10;
/** Listede gösterilecek en fazla kart (kullanıcının kendi bağışları hariç). */
const EN_FAZLA_KART = 20;
const YENILEME_GECIKMESI_MS = 600;
const BAGIS_ALANLARI =
  "id, ad_soyad, instagram_kullanici_adi, mesaj, is_anonymous, nakdi_tutar, toplam_tutar";
const BOS_URUNLER: Urun[] = [];

/** İsme göre her zaman aynı kalan yumuşak avatar renkleri. */
const AVATAR_RENKLERI = [
  "border-orange-100 bg-orange-50 text-orange-600",
  "border-rose-100 bg-rose-50 text-rose-600",
  "border-amber-100 bg-amber-50 text-amber-700",
  "border-sky-100 bg-sky-50 text-sky-600",
  "border-emerald-100 bg-emerald-50 text-emerald-600",
  "border-violet-100 bg-violet-50 text-violet-600",
];

function avatarRengi(anahtar: string) {
  let h = 0;
  for (const c of anahtar) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return AVATAR_RENKLERI[h % AVATAR_RENKLERI.length];
}

/** "Ahmet Yılmaz" → "AY", "ahmet_yilmaz" → "AY", "zeynep" → "Z". */
function basHarfler(ad: string) {
  const parcalar = ad
    .replace(/^@/, "")
    .split(/[\s._-]+/)
    .filter((p) => /[\p{L}\p{N}]/u.test(p));
  return (
    parcalar
      .slice(0, 2)
      .map((p) => (p.match(/[\p{L}\p{N}]/u)?.[0] ?? "").toLocaleUpperCase("tr-TR"))
      .join("") || "?"
  );
}

/** Eski kayıtlarda kalan genel anonim adlar (baş harf bilgisi yok). */
const GENEL_ANONIM_ADLAR = new Set(["Anonim Bağışçı", "Gizli Kahraman", ""]);

/** Ürün içeren son `sinir` bağışı, kalemleriyle birlikte çeker. */
async function urunBagislariniGetir(sinir: number): Promise<HamBagis[]> {
  // Bir bağışta birden çok kalem olabildiği için kalem satırları bolca çekilir.
  const { data: detayVerisi, error: detayHata } = await supabase
    .from("bagis_detaylari")
    .select("id, bagis_id, urun_id, adet")
    .order("id", { ascending: false })
    .limit(sinir * 6);

  if (detayHata) throw detayHata;
  if (!detayVerisi || detayVerisi.length === 0) return [];

  const bagisIdleri: number[] = [];
  for (const satir of detayVerisi) {
    const bId = Number(satir.bagis_id);
    if (bId && !bagisIdleri.includes(bId)) {
      bagisIdleri.push(bId);
      if (bagisIdleri.length === sinir) break;
    }
  }

  const { data: kisiler, error: kisiHata } = await supabase
    .from("bagislar")
    .select(BAGIS_ALANLARI)
    .in("id", bagisIdleri);
  if (kisiHata) throw kisiHata;

  const kisiHaritasi = new Map<number, BagisKaydi>();
  (kisiler ?? []).forEach((k) =>
    kisiHaritasi.set(Number(k.id), { ...k, id: Number(k.id) })
  );

  const kalemHaritasi = new Map<number, HamBagis["kalemler"]>();
  for (const d of detayVerisi) {
    const bId = Number(d.bagis_id);
    const adet = Number(d.adet);
    if (!bagisIdleri.includes(bId) || !(adet > 0)) continue;
    const mevcut = kalemHaritasi.get(bId) ?? [];
    mevcut.push({ urun_id: Number(d.urun_id), adet });
    kalemHaritasi.set(bId, mevcut);
  }

  const sonuc: HamBagis[] = [];
  for (const bId of bagisIdleri) {
    const kisi = kisiHaritasi.get(bId);
    if (kisi) sonuc.push({ ...kisi, kalemler: kalemHaritasi.get(bId) ?? [] });
  }
  return sonuc;
}

/** Verilen bağışların ürün kalemlerini `bagis_id → kalemler` haritası olarak çeker. */
async function kalemleriGetir(bagisIdleri: number[]) {
  const harita = new Map<number, HamBagis["kalemler"]>();
  if (bagisIdleri.length === 0) return harita;

  const { data, error } = await supabase
    .from("bagis_detaylari")
    .select("bagis_id, urun_id, adet")
    .in("bagis_id", bagisIdleri);
  if (error) throw error;

  for (const d of data ?? []) {
    const adet = Number(d.adet);
    if (!(adet > 0)) continue;
    const bId = Number(d.bagis_id);
    const mevcut = harita.get(bId) ?? [];
    mevcut.push({ urun_id: Number(d.urun_id), adet });
    harita.set(bId, mevcut);
  }
  return harita;
}

/** Ürünlü ya da ürünsüz, en son yapılan `sinir` bağışı kalemleriyle birlikte çeker. */
async function tumBagislariGetir(sinir: number): Promise<HamBagis[]> {
  const { data, error } = await supabase
    .from("bagislar")
    .select(BAGIS_ALANLARI)
    .order("created_at", { ascending: false })
    .limit(sinir);
  if (error) throw error;

  const kisiler = (data ?? []).map((k) => ({ ...k, id: Number(k.id) }));
  const kalemHaritasi = await kalemleriGetir(kisiler.map((k) => k.id));
  return kisiler.map((k) => ({ ...k, kalemler: kalemHaritasi.get(k.id) ?? [] }));
}

/** Kullanıcının kendi bağışlarını (id listesiyle) kalemleriyle birlikte çeker. */
async function kendiBagislariniGetir(bagisIdleri: number[]): Promise<HamBagis[]> {
  if (bagisIdleri.length === 0) return [];

  const [kisiSonucu, kalemHaritasi] = await Promise.all([
    supabase.from("bagislar").select(BAGIS_ALANLARI).in("id", bagisIdleri),
    kalemleriGetir(bagisIdleri),
  ]);
  if (kisiSonucu.error) throw kisiSonucu.error;

  return (kisiSonucu.data ?? []).map((k) => ({
    ...k,
    id: Number(k.id),
    kalemler: kalemHaritasi.get(Number(k.id)) ?? [],
  }));
}

/**
 * Görünüme uygun son `sinir` bağışı çeker. Kullanıcının son 6 saatteki
 * kendi bağışları, listenin dışına düşmüş olsalar bile veritabanından ayrıca
 * çekilip listeye eklenir; böylece her iki sayfada da görünür ve
 * düzenlenebilir kalırlar. `dahaVar`: sınır doldu, daha eski kayıt olabilir.
 * Hata olursa null döner (mevcut liste korunur).
 */
async function sonBagislariGetir(
  gorunum: BagisListesiGorunumu,
  kendiBagisIdleri: number[],
  sinir: number
): Promise<{ liste: HamBagis[]; dahaVar: boolean } | null> {
  try {
    const liste =
      gorunum === "urun"
        ? await urunBagislariniGetir(sinir)
        : await tumBagislariGetir(sinir);
    const dahaVar = liste.length >= sinir;

    const eksikIdler = kendiBagisIdleri.filter(
      (id) => !liste.some((b) => b.id === id)
    );
    liste.push(...(await kendiBagislariniGetir(eksikIdler)));
    return { liste, dahaVar };
  } catch (err) {
    console.warn("Bağışlar çekilirken hata:", err);
    return null;
  }
}

export default function BagisListesi({
  gorunum,
  urunler = BOS_URUNLER,
  urunlerYukleniyor = false,
}: {
  gorunum: BagisListesiGorunumu;
  /** Pasifler dahil tüm ürünler (üst bileşende bir kez çekilir); ürün adlarını çözmek için. */
  urunler?: Urun[];
  urunlerYukleniyor?: boolean;
}) {
  const [hamBagislar, setHamBagislar] = useState<HamBagis[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [sinir, setSinir] = useState(SAYFA_BOYUTU);
  const [dahaVar, setDahaVar] = useState(false);
  const [dahaYukleniyor, setDahaYukleniyor] = useState(false);

  const kendiBagislarim = useSonBagislar();
  // Efekt bağımlılığı için kararlı anahtar: "12,9,4" gibi.
  const kendiIdAnahtari = kendiBagislarim.map((k) => k.id).join(",");
  const kendiBagisIdleri = useMemo(
    () => (kendiIdAnahtari ? kendiIdAnahtari.split(",").map(Number) : []),
    [kendiIdAnahtari]
  );
  const kendiBagisiMi = (id: number) => kendiBagisIdleri.includes(id);

  const [duzenlenenId, setDuzenlenenId] = useState<number | null>(null);
  const [formAdSoyad, setFormAdSoyad] = useState("");
  const [formInstagram, setFormInstagram] = useState("");
  const [formMesaj, setFormMesaj] = useState("");
  const [formAnonim, setFormAnonim] = useState(false);
  const [guncelleniyor, setGuncelleniyor] = useState(false);
  const benzersizId = useId().replace(/:/g, "");
  const gradyanId = `bagis-liste-gradyan-${benzersizId}`;
  const adAlanId = `bagis-duzenle-ad-${benzersizId}`;
  const instagramAlanId = `bagis-duzenle-instagram-${benzersizId}`;
  const mesajAlanId = `bagis-duzenle-mesaj-${benzersizId}`;

  useEffect(() => {
    let iptal = false;
    let zamanlayici: ReturnType<typeof setTimeout> | undefined;

    const getir = () => {
      sonBagislariGetir(gorunum, kendiBagisIdleri, sinir).then((sonuc) => {
        if (iptal) return;
        // Geçici hatada eldeki liste silinmez.
        if (sonuc) {
          setHamBagislar(sonuc.liste);
          setDahaVar(sonuc.dahaVar);
        }
        setYukleniyor(false);
        setDahaYukleniyor(false);
      });
    };

    getir();

    // Art arda gelen INSERT olayları tek bir yenilemede birleştirilir.
    // Nakdi görünüm ürün kalemlerini de gösterdiği için iki tabloyu dinler
    // (kalemler `bagislar` kaydından hemen sonra yazılır).
    const tablolar =
      gorunum === "urun" ? ["bagis_detaylari"] : ["bagislar", "bagis_detaylari"];
    const yenile = () => {
      clearTimeout(zamanlayici);
      zamanlayici = setTimeout(getir, YENILEME_GECIKMESI_MS);
    };
    const kanal = supabase.channel(`public:bagis_listesi_${gorunum}_canli`);
    for (const tablo of tablolar) {
      kanal.on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: tablo },
        yenile
      );
    }
    kanal.subscribe();

    return () => {
      iptal = true;
      clearTimeout(zamanlayici);
      supabase.removeChannel(kanal);
    };
  }, [gorunum, kendiBagisIdleri, sinir]);

  const devaminiGoster = () => {
    setDahaYukleniyor(true);
    setSinir((onceki) => Math.min(onceki + SAYFA_BOYUTU, EN_FAZLA_KART));
  };

  const bagislar = useMemo<ListeBagisi[]>(() => {
    const urunHaritasi = new Map(urunler.map((u) => [Number(u.id), u]));
    const liste: ListeBagisi[] = [];
    for (const { kalemler, ...kisi } of hamBagislar) {
      const kalemListesi: UrunKalemi[] = [];
      for (const kalem of kalemler) {
        const urun = urunHaritasi.get(kalem.urun_id);
        if (urun) kalemListesi.push({ adet: kalem.adet, ad: urun.ad, gorsel: urun.gorsel_yolu });
      }
      // Nakdi görünümde tüm bağışlar (varsa ürün rozetleriyle) listelenir.
      // Ürün görünümünde ürünsüz ve tutarsız kayıtlar gizlenir; kullanıcının
      // kendi bağışı ise hiçbir koşulda gizlenmez.
      if (gorunum === "nakdi") {
        liste.push({ ...kisi, urunler: kalemListesi });
      } else if (
        kalemListesi.length > 0 ||
        (kisi.nakdi_tutar ?? 0) > 0 ||
        kendiBagisIdleri.includes(kisi.id)
      ) {
        liste.push({ ...kisi, urunler: kalemListesi });
      }
    }
    return liste;
  }, [hamBagislar, urunler, gorunum, kendiBagisIdleri]);

  const duzenlemeyiBaslat = (bagis: ListeBagisi) => {
    setDuzenlenenId(bagis.id);
    setFormAdSoyad(
      bagis.is_anonymous || GENEL_ANONIM_ADLAR.has(bagis.ad_soyad ?? "")
        ? ""
        : bagis.ad_soyad || ""
    );
    setFormInstagram(bagis.instagram_kullanici_adi || "");
    setFormMesaj(bagis.mesaj || "");
    setFormAnonim(Boolean(bagis.is_anonymous));
  };

  const degisiklikleriKaydet = async (bagisId: number) => {
    const kayit = kendiBagislarim.find((k) => k.id === bagisId);
    if (!kayit) {
      alert("Bu bağışı düzenleme süreniz dolmuş.");
      setDuzenlenenId(null);
      return;
    }

    setGuncelleniyor(true);
    try {
      const yanit = await fetch("/api/bagis-duzenle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: bagisId,
          token: kayit.token,
          ad_soyad: formAdSoyad,
          instagram_kullanici_adi: formInstagram,
          mesaj: formMesaj,
          is_anonymous: formAnonim,
        }),
      });

      const sonuc: { data?: BagisKisi; error?: string } = await yanit
        .json()
        .catch(() => ({}));

      if (yanit.status === 403) {
        sonBagisSil(bagisId);
        setDuzenlenenId(null);
        alert("Düzenleme süreniz (6 saat) dolmuş.");
        return;
      }
      if (!yanit.ok || !sonuc.data) {
        throw new Error(sonuc.error || "Güncellenemedi");
      }

      const guncel = sonuc.data;
      setHamBagislar((onceki) =>
        onceki.map((b) =>
          b.id === bagisId
            ? {
                ...b,
                ad_soyad: guncel.ad_soyad,
                instagram_kullanici_adi: guncel.instagram_kullanici_adi,
                mesaj: guncel.mesaj,
                is_anonymous: guncel.is_anonymous,
              }
            : b
        )
      );
      setDuzenlenenId(null);
    } catch (err) {
      console.error("Güncelleme hatası:", err);
      alert("Bilgiler güncellenirken bir hata oluştu.");
    } finally {
      setGuncelleniyor(false);
    }
  };

  // Kullanıcının kendi bağışları (yeniden eskiye) her zaman en üstte;
  // diğerleri gelen sırayı korur.
  const siraliBagislar = [
    ...bagislar.filter((b) => kendiBagisiMi(b.id)).sort((a, b) => b.id - a.id),
    ...bagislar.filter((b) => !kendiBagisiMi(b.id)),
  ];

  return (
    <section aria-label="İyilik Hareketimiz" className="w-full pt-8 pb-6">
      {/* Ortak SVG Kırmızı-Turuncu Gradyan Tanımı */}
      <GradyanTanimi id={gradyanId} />

      {/* ORTALI KALKAN İKONLU BÖLÜM BAŞLIĞI (Kutusuz, Ferah Ayrım) */}
      <div className="text-center mb-6">
        <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-r from-orange-500 to-red-500 shadow-lg shadow-orange-500/20">
          <FontAwesomeIcon icon={faShieldHalved} className="text-3xl text-white" />
        </div>
        <h2 className="mt-3.5 text-2xl font-extrabold tracking-tight text-gray-800">
          İyilik Hareketimiz
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-gray-500">
          Desteğinizle hayalleri gerçeğe dönüştürüyoruz.
        </p>
      </div>

      {/* BAĞIŞÇI KARTLARI */}
      {yukleniyor || urunlerYukleniyor ? (
        <div className="space-y-2.5">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="donation-panel h-20 w-full animate-pulse p-3.5"
            />
          ))}
        </div>
      ) : siraliBagislar.length === 0 ? (
        <div className="donation-panel px-4 py-6 text-center text-xs text-gray-500">
          {gorunum === "urun"
            ? "Henüz görüntülenecek ürün desteği bulunmuyor."
            : "Henüz görüntülenecek bağış yok."}
        </div>
      ) : (
        <ul className="space-y-2.5">
          {siraliBagislar.map((bagis) => {
            const igKullanici = bagis.instagram_kullanici_adi
              ?.replace("@", "")
              .trim();
            const instagramVar = !bagis.is_anonymous && Boolean(igKullanici);
            const kullanicininKendiKarti = kendiBagisiMi(bagis.id);
            const duzenlemeAcik = duzenlenenId === bagis.id;
            // Nakdi görünümde ve ürünsüz (yalnızca nakdi) bağışta TL tutarı gösterilir.
            const tutar = bagis.toplam_tutar || bagis.nakdi_tutar || 0;
            // Tutarsız (serbest) bağışta "0 ₺" yerine rozet gizlenir.
            // Ürün alınan bağışta tutar yerine ürün rozetleri öne çıkar.
            const tutarGorunur = gorunum === "nakdi" && tutar > 0 && bagis.urunler.length === 0;
            // Anonim bağışlarda sunucu yalnızca baş harfleri ("A. Y.") yazar.
            const gorunenAd = bagis.is_anonymous
              ? GENEL_ANONIM_ADLAR.has(bagis.ad_soyad?.trim() ?? "")
                ? "Anonim Bağışçı"
                : bagis.ad_soyad!.trim()
              : instagramVar
                ? `@${igKullanici}`
                : bagis.ad_soyad || "Anonim Bağışçı";

            return (
              <li
                key={bagis.id}
                className={`donation-panel flex flex-col gap-2.5 p-3.5 transition-all ${
                  kullanicininKendiKarti ? "ring-2 ring-orange-200" : ""
                }`}
              >
                {/* 1. SATIR: Avatar + bağışçı adı, sağda tutar */}
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="relative shrink-0">
                      {bagis.is_anonymous ? (
                        <div className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-gray-50">
                          <GradyenIkon icon={faUser} className="h-4 w-4" gradyanId={gradyanId} />
                        </div>
                      ) : (
                        <div
                          aria-hidden="true"
                          className={`flex h-10 w-10 items-center justify-center rounded-full border text-[13px] font-extrabold ${avatarRengi(gorunenAd)}`}
                        >
                          {basHarfler(gorunenAd)}
                        </div>
                      )}
                      {instagramVar && (
                        <span className="absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full border border-gray-100 bg-white shadow-sm">
                          <GradyenIkon icon={faInstagram} className="h-2.5 w-2.5" gradyanId={gradyanId} />
                        </span>
                      )}
                    </div>

                    <div className="min-w-0">
                      {instagramVar ? (
                        <a
                          href={"https://instagram.com/" + igKullanici}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block truncate text-[13px] font-bold text-gray-800 transition-colors hover:text-gray-600"
                        >
                          {gorunenAd}
                        </a>
                      ) : (
                        <span className="block truncate text-[13px] font-bold text-gray-800">
                          {gorunenAd}
                        </span>
                      )}

                      {kullanicininKendiKarti && (
                        <span className="mt-0.5 inline-block rounded-full bg-orange-50 px-1.5 py-px text-[10px] font-bold text-orange-600 ring-1 ring-orange-200">
                          Sizin bağışınız
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Sağ: (kendi kartıysa) Düzenle butonu ve (varsa) TL tutarı */}
                  <div className="flex shrink-0 items-center gap-2">
                    {kullanicininKendiKarti && !duzenlemeAcik && (
                      <button
                        type="button"
                        onClick={() => duzenlemeyiBaslat(bagis)}
                        aria-label="Bağış bilgilerini düzenle"
                        className="ui-focus inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-[11px] font-bold text-gray-700 transition-colors hover:bg-gray-100"
                      >
                        <GradyenIkon
                          icon={faPenToSquare}
                          className="h-3.5 w-3.5"
                          gradyanId={gradyanId}
                        />
                        <span>Düzenle</span>
                      </button>
                    )}

                    {tutarGorunur && (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-gradient-to-r from-orange-500 to-red-500 py-1 pl-2 pr-2.5 text-[13px] font-extrabold tabular-nums text-white shadow-sm shadow-orange-500/25">
                        <FontAwesomeIcon icon={faHeart} className="text-[10px] text-white/90" />
                        {paraFormati.format(tutar)} ₺
                      </span>
                    )}
                  </div>
                </div>

                {/* 2. SATIR: Bağışlanan ürünler (görselli rozetler) ve varsa nakdi kısım */}
                {bagis.urunler.length > 0 && (
                  <ul aria-label="Bağışlanan ürünler" className="flex flex-wrap items-center gap-1.5">
                    {bagis.urunler.map((u, idx) => (
                      <li
                        key={idx}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-orange-100 bg-gradient-to-r from-orange-50 to-red-50/60 py-0.5 pl-0.5 pr-2.5"
                      >
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white ring-1 ring-orange-100">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={u.gorsel}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-contain p-0.5"
                          />
                        </span>
                        <span className="text-xs font-bold text-gray-800">{u.ad}</span>
                        <span
                          aria-label={`${u.adet} adet`}
                          className="-mr-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-gradient-to-r from-orange-500 to-red-500 px-1.5 text-[10px] font-extrabold tabular-nums text-white"
                        >
                          ×{u.adet}
                        </span>
                      </li>
                    ))}

                    {/* Ürünlerle birlikte yapılan serbest nakdi yardım */}
                    {(bagis.nakdi_tutar ?? 0) > 0 && (
                      <li className="inline-flex h-8 items-center gap-1.5 rounded-full border border-orange-100 bg-gradient-to-r from-orange-50 to-red-50/60 py-0.5 pl-0.5 pr-2.5">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white ring-1 ring-orange-100">
                          <GradyenIkon
                            icon={faHandHoldingHeart}
                            className="h-3.5 w-3.5"
                            gradyanId={gradyanId}
                          />
                        </span>
                        <span className="text-xs font-bold tabular-nums text-gray-800">
                          {paraFormati.format(bagis.nakdi_tutar ?? 0)} ₺ nakdi
                        </span>
                      </li>
                    )}
                  </ul>
                )}

                {/* 3. SATIR: Mesaj kutusu her kartta yer alır; mesaj yoksa boş kalır */}
                {!duzenlemeAcik && (
                  <div className="flex min-h-[38px] w-full items-start gap-2 rounded-xl border border-gray-200/60 bg-gray-50/90 p-2.5">
                    <GradyenIkon
                      icon={faComment}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      gradyanId={gradyanId}
                    />
                    <p className="min-w-0 break-words text-xs leading-relaxed text-gray-700">
                      {bagis.mesaj?.trim() || <span className="sr-only">Mesaj yok</span>}
                    </p>
                  </div>
                )}

                {/* AÇILIR DÜZENLEME PANELİ */}
                {duzenlemeAcik && (
                  <div className="mt-1 w-full space-y-2.5 rounded-2xl border border-gray-200 bg-gray-50/90 p-3">
                    <div className="flex items-center justify-between border-b border-gray-200/80 pb-2">
                      <span className="text-xs font-extrabold text-gray-800">
                        Kart Bilgilerinizi Düzenleyin
                      </span>
                      <button
                        type="button"
                        onClick={() => setDuzenlenenId(null)}
                        aria-label="Düzenlemeyi kapat"
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg text-gray-400 hover:bg-gray-200 hover:text-gray-700"
                      >
                        <FontAwesomeIcon icon={faXmark} className="text-xs" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={adAlanId}
                          className="mb-1 block text-[11px] font-bold text-gray-600"
                        >
                          Ad Soyad
                        </label>
                        <input
                          id={adAlanId}
                          type="text"
                          maxLength={80}
                          autoComplete="name"
                          placeholder="Adınız Soyadınız"
                          value={formAdSoyad}
                          onChange={(e) => setFormAdSoyad(e.target.value)}
                          disabled={formAnonim}
                          className="h-9 w-full rounded-xl border border-gray-200 bg-white px-3 text-xs font-bold text-gray-800 focus:border-orange-400 focus:outline-none disabled:opacity-50"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={instagramAlanId}
                          className="mb-1 block text-[11px] font-bold text-gray-600"
                        >
                          Instagram Kullanıcı Adı
                        </label>
                        <input
                          id={instagramAlanId}
                          type="text"
                          maxLength={60}
                          autoCapitalize="none"
                          autoCorrect="off"
                          placeholder="@kullaniciadi"
                          value={formInstagram}
                          onChange={(e) => setFormInstagram(e.target.value)}
                          disabled={formAnonim}
                          className="h-9 w-full rounded-xl border border-gray-200 bg-white px-3 text-xs font-bold text-gray-800 focus:border-orange-400 focus:outline-none disabled:opacity-50"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor={mesajAlanId}
                        className="mb-1 block text-[11px] font-bold text-gray-600"
                      >
                        Mesajınız
                      </label>
                      <textarea
                        id={mesajAlanId}
                        rows={2}
                        maxLength={500}
                        placeholder="Mesajınızı buraya yazabilirsiniz..."
                        value={formMesaj}
                        onChange={(e) => setFormMesaj(e.target.value)}
                        className="w-full resize-none rounded-xl border border-gray-200 bg-white p-2.5 text-xs text-gray-800 focus:border-orange-400 focus:outline-none"
                      />
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-gray-200/80 bg-white p-2.5">
                      <input
                        type="checkbox"
                        checked={formAnonim}
                        onChange={(e) => setFormAnonim(e.target.checked)}
                        className="h-4 w-4 cursor-pointer rounded accent-orange-500"
                      />
                      <span className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
                        <GradyenIkon
                          icon={faShieldHalved}
                          className="h-3.5 w-3.5"
                          gradyanId={gradyanId}
                        />
                        İsmimi gizle (Anonim Bağışçı)
                      </span>
                    </label>

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setDuzenlenenId(null)}
                        className="h-9 cursor-pointer rounded-xl border border-gray-200 bg-white px-3.5 text-xs font-bold text-gray-600 hover:bg-gray-100"
                      >
                        Vazgeç
                      </button>

                      <button
                        type="button"
                        onClick={() => degisiklikleriKaydet(bagis.id)}
                        disabled={guncelleniyor}
                        className="flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-red-500 px-4 text-xs font-bold text-white shadow-xs hover:from-orange-600 hover:to-red-600 disabled:opacity-60"
                      >
                        {guncelleniyor ? (
                          <FontAwesomeIcon icon={faSpinner} spin className="text-xs" />
                        ) : (
                          <FontAwesomeIcon icon={faCheck} className="text-xs" />
                        )}
                        <span>{guncelleniyor ? "Kaydediliyor..." : "Kaydet"}</span>
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* DEVAMINI GÖR: 10 kart daha (en fazla 20) */}
      {!yukleniyor && dahaVar && sinir < EN_FAZLA_KART && siraliBagislar.length > 0 && (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={devaminiGoster}
            disabled={dahaYukleniyor}
            className="ui-focus group rounded-full bg-gradient-to-r from-orange-400 to-red-400 p-px shadow-sm shadow-orange-500/15 transition-shadow hover:shadow-md hover:shadow-orange-500/25 disabled:cursor-wait motion-reduce:transition-none"
          >
            <span className="flex h-10 cursor-pointer items-center gap-2.5 rounded-full bg-white py-1 pl-4 pr-1.5 transition-colors group-hover:bg-orange-50/60 motion-reduce:transition-none">
              <span className="bg-gradient-to-r from-orange-500 to-red-500 bg-clip-text text-[13px] font-extrabold text-transparent">
                {dahaYukleniyor ? "Yükleniyor..." : "Devamını gör"}
              </span>
              <span
                aria-hidden="true"
                className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-r from-orange-500 to-red-500 text-white transition-transform group-hover:translate-y-0.5 motion-reduce:transition-none"
              >
                <FontAwesomeIcon
                  icon={dahaYukleniyor ? faSpinner : faChevronDown}
                  spin={dahaYukleniyor}
                  className="text-[10px]"
                />
              </span>
            </span>
          </button>
        </div>
      )}
    </section>
  );
}
