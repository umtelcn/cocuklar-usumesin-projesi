"use client";

import { useState, type FormEvent } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCopy, faFloppyDisk, faPlus, faRotate, faSpinner, faTrash } from "@fortawesome/free-solid-svg-icons";
import { adminIstek, hataMesaji } from "@/lib/adminApi";
import { ALAN_SINIFI, BUTON, Dugme, ETIKET_SINIFI, METIN_ALANI_SINIFI, tarihBicimle, useBildirim } from "@/components/admin/ortak";
import { ModelSecici } from "@/components/admin/dm/parcalar";
import type { AyarKaydet, Ayarlar, Hafiza } from "@/components/admin/dm/tipler";

const SITE = "https://www.cocuklarusumesindestek.com";
const WEBHOOK_URL = `${SITE}/api/instagram-webhook`;

const MANYCHAT_GOVDE = `"Add Full Subscriber Data" seçin (başka alan gerekmez)

veya elle JSON:
{
  "subscriber_id": "{{user_id}}",
  "ig_username": "{{ig_username}}",
  "name": "{{full_name}}",
  "last_input_text": "{{last_input_text}}",
  "type": "dm"
}`;

const BOS_ANAHTARLAR = { openrouter_api_key: "", instagram_access_token: "", manychat_api_key: "" };
type AnahtarAlani = keyof typeof BOS_ANAHTARLAR;

type Bolum = "genel" | "yapay_zeka" | "hafiza" | "baglantilar";
const BOLUMLER: { id: Bolum; etiket: string }[] = [
  { id: "genel", etiket: "Genel" },
  { id: "yapay_zeka", etiket: "Yapay zeka" },
  { id: "hafiza", etiket: "Öğrenilenler" },
  { id: "baglantilar", etiket: "Bağlantılar" },
];

const KAYNAK_ROZETI: Record<Hafiza["kaynak"], { etiket: string; sinif: string }> = {
  instagram_admin: { etiket: "Instagram'dan verdiğiniz cevap", sinif: "bg-violet-50 text-violet-700 border-violet-100" },
  panel_ogreti: { etiket: "Sizin öğrettiğiniz", sinif: "bg-sky-50 text-sky-700 border-sky-100" },
};

function SalterSatiri({ baslik, aciklama, acik, degistir }: { baslik: string; aciklama: string; acik: boolean; degistir: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-gray-800">{baslik}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-gray-500">{aciklama}</p>
      </div>
      <Dugme acik={acik} degistir={degistir} etiket={baslik} />
    </div>
  );
}

function KopyaAlani({ etiket, deger }: { etiket: string; deger: string }) {
  const bildir = useBildirim();
  const kopyala = async () => {
    try {
      await navigator.clipboard.writeText(deger);
      bildir("Kopyalandı.", "basari");
    } catch {
      bildir("Kopyalanamadı, elle seçip kopyalayın.", "hata");
    }
  };
  return (
    <div>
      <span className={ETIKET_SINIFI}>{etiket}</span>
      <div className="flex min-w-0 gap-2">
        <input readOnly value={deger} onFocus={(e) => e.target.select()} aria-label={etiket} className={`${ALAN_SINIFI} text-xs`} />
        <button type="button" onClick={kopyala} aria-label="Kopyala" className={`${BUTON.ikincil} h-10 shrink-0`}>
          <FontAwesomeIcon icon={faCopy} />
        </button>
      </div>
    </div>
  );
}

export default function AyarlarSekmesi({
  ayar,
  setAyar,
  ayarKaydet,
  hafiza,
  setHafiza,
  hafizayaKaydet,
}: {
  ayar: Ayarlar;
  setAyar: (a: Ayarlar) => void;
  ayarKaydet: AyarKaydet;
  hafiza: Hafiza[];
  setHafiza: (h: Hafiza[]) => void;
  hafizayaKaydet: (soru: string, cevap: string) => Promise<boolean>;
}) {
  const bildir = useBildirim();
  // Gizli anahtar alanları boş başlar; kayıtlı anahtar yalnızca ipucu olarak gösterilir.
  // Böylece maske (••••) yanlışlıkla anahtarla birlikte kaydedilmez.
  const [taslak, setTaslak] = useState<Ayarlar>({ ...ayar, ...BOS_ANAHTARLAR });
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [yeniSoru, setYeniSoru] = useState("");
  const [yeniCevap, setYeniCevap] = useState("");
  const [hafizaEkleniyor, setHafizaEkleniyor] = useState(false);
  const [hafizaArama, setHafizaArama] = useState("");
  const [bolum, setBolum] = useState<Bolum>("genel");

  const guncelle = <K extends keyof Ayarlar>(alan: K, deger: Ayarlar[K]) => setTaslak((a) => ({ ...a, [alan]: deger }));

  const kaydet = async (e: FormEvent) => {
    e.preventDefault();
    setKaydediliyor(true);
    const { model, gecikme_saniye, sistem_talimati, instagram_verify_token } = taslak;
    const anahtarlar = Object.fromEntries(
      (Object.keys(BOS_ANAHTARLAR) as AnahtarAlani[]).filter((a) => taslak[a].trim()).map((a) => [a, taslak[a].trim()])
    );
    if (await ayarKaydet({ model, gecikme_saniye, sistem_talimati, instagram_verify_token, ...anahtarlar }, "Ayarlar kaydedildi.")) {
      setTaslak((t) => ({ ...t, ...BOS_ANAHTARLAR }));
    }
    setKaydediliyor(false);
  };

  const anahtarSil = async (alan: AnahtarAlani) => {
    if (!window.confirm("Bu anahtar silinsin mi?")) return;
    try {
      const veri = await adminIstek<{ ayarlar: Ayarlar }>("dm-settings", { method: "POST", body: { islem: "anahtar_sil", alan } });
      setAyar(veri.ayarlar);
      bildir("Anahtar silindi.", "basari");
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    }
  };

  /** Anahtar alanının ipucu metni: kayıtlıysa maskeli hali, yoksa ortam değişkeni / örnek. */
  const ipucu = (alan: AnahtarAlani, env: boolean | undefined, ornek: string) =>
    ayar[alan] ? `Kayıtlı (${ayar[alan]}) · değiştirmek için yenisini yapıştırın` : env ? "Ortam değişkeninden kullanılıyor" : ornek;

  const anahtarAlani = (alan: AnahtarAlani, id: string, etiket: string, env: boolean | undefined, ornek: string) => (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label htmlFor={id} className={`${ETIKET_SINIFI} mb-0`}>{etiket}</label>
        {ayar[alan] && (
          <button type="button" onClick={() => void anahtarSil(alan)} className="text-[11px] font-medium text-red-500 hover:text-red-700">Kaldır</button>
        )}
      </div>
      <input id={id} type="password" autoComplete="off" value={taslak[alan]} onChange={(e) => guncelle(alan, e.target.value)} placeholder={ipucu(alan, env, ornek)} className={ALAN_SINIFI} />
      {ayar[alan] && <p className="mt-1 text-[11px] text-emerald-600">✓ Kayıtlı</p>}
    </div>
  );

  const gizliYenile = async () => {
    if (!window.confirm("ManyChat gizli anahtarı yenilensin mi? ManyChat'teki URL'yi de güncellemeniz gerekir.")) return;
    try {
      const veri = await adminIstek<{ ayarlar: Ayarlar }>("dm-settings", { method: "POST", body: { islem: "manychat_anahtar_yenile" } });
      setAyar(veri.ayarlar);
      setTaslak((t) => ({ ...t, manychat_gizli_anahtar: veri.ayarlar.manychat_gizli_anahtar }));
      bildir("Yeni ManyChat anahtarı üretildi.", "basari");
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    }
  };

  const hafizaElleEkle = async (e: FormEvent) => {
    e.preventDefault();
    setHafizaEkleniyor(true);
    if (await hafizayaKaydet(yeniSoru, yeniCevap)) {
      setYeniSoru("");
      setYeniCevap("");
    }
    setHafizaEkleniyor(false);
  };

  const hafizaSil = async (id: string) => {
    if (!window.confirm("Bu hafıza kaydı silinsin mi?")) return;
    try {
      const veri = await adminIstek<{ hafiza: Hafiza[] }>("dm-settings", { method: "POST", body: { islem: "hafiza_sil", id } });
      setHafiza(veri.hafiza);
      bildir("Hafıza kaydı silindi.", "basari");
    } catch (err) {
      bildir(hataMesaji(err), "hata");
    }
  };

  const manychatUrl = `${SITE}/api/manychat?secret=${encodeURIComponent(ayar.manychat_gizli_anahtar)}`;
  const terim = hafizaArama.trim().toLocaleLowerCase("tr");
  const gosterilenHafiza = terim
    ? hafiza.filter((h) => `${h.soru} ${h.dogru_cevap}`.toLocaleLowerCase("tr").includes(terim))
    : hafiza;

  const kaydetDugmesi = (
    <button type="submit" disabled={kaydediliyor} className={`${BUTON.ana} w-full sm:w-auto`}>
      <FontAwesomeIcon icon={kaydediliyor ? faSpinner : faFloppyDisk} spin={kaydediliyor} /> Kaydet
    </button>
  );

  return (
    <div className="min-w-0 space-y-4">
      <div role="tablist" aria-label="Ayar bölümleri" className="grid grid-cols-4 gap-1 rounded-xl bg-gray-200/70 p-1">
        {BOLUMLER.map((b) => (
          <button
            key={b.id}
            type="button"
            role="tab"
            aria-selected={bolum === b.id}
            onClick={() => setBolum(b.id)}
            className={`ui-focus rounded-lg px-1 py-2 text-[11px] font-semibold transition-colors sm:text-sm ${bolum === b.id ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}
          >
            {b.etiket}
          </button>
        ))}
      </div>

      {bolum === "genel" && (
        <section className="min-w-0 space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-bold text-gray-900">Asistan neye, nasıl cevap versin?</h2>
            <p className="text-xs text-gray-500">Değişiklikler anında geçerli olur.</p>
          </div>
          <div className="divide-y divide-gray-100">
            <SalterSatiri
              baslik="DM ve hikaye yanıtlarına cevap ver"
              aciklama="Ana düğme. Kapalıyken mesajlar yine kaydedilir ama kimseye otomatik cevap gitmez. Kişi bazında durdurmak için Mesaj Kutusu'nda sohbetin üstündeki Bot düğmesini kullanın."
              acik={ayar.aktif}
              degistir={(v) => void ayarKaydet({ aktif: v }, v ? "Asistan başlatıldı." : "Asistan durduruldu.")}
            />
            <SalterSatiri
              baslik="Gönderi yorumlarına cevap ver"
              aciklama="Yorumlara kısa ve herkese açık bir cevap yazılır. Yorumda IBAN veya kişisel bilgi paylaşılmaz; ayrıntı için DM'e yönlendirilir."
              acik={ayar.yorum_cevapla_aktif}
              degistir={(v) => void ayarKaydet({ yorum_cevapla_aktif: v }, v ? "Yorum cevapları açıldı." : "Yorum cevapları kapatıldı.")}
            />
            <SalterSatiri
              baslik="Kalp ve işaretleri bağış isteği say"
              aciklama={'Yalnızca aktif bir "Bağış çağrısı" gönderiniz varken çalışır: takipçi ❤️, 🙌, "ben" veya "+" yazarsa teşekkür edilip bağış linki ve IBAN gönderilir. Çağrı yokken kalp, sıradan bir beğeni sayılır.'}
              acik={ayar.hikaye_isaret_modu}
              degistir={(v) => void ayarKaydet({ hikaye_isaret_modu: v }, v ? "İşaret algılama açıldı." : "İşaret algılama kapatıldı.")}
            />
            <SalterSatiri
              baslik="Dekont gönderene teşekkür et"
              aciklama="Takipçi hiçbir şey yazmadan fotoğraf veya PDF gönderirse asistan belgeye bakar: banka dekontu veya ödeme makbuzuysa teşekkür eder ve kişiyi bağışçı olarak işaretler. Dekont değilse ya da emin değilse cevap vermez, mesajı size bırakır. Tutarı ve ödemenin gerçekten ulaştığını doğrulamaz."
              acik={ayar.dekont_tesekkur}
              degistir={(v) => void ayarKaydet({ dekont_tesekkur: v }, v ? "Dekont teşekkürü açıldı." : "Dekont teşekkürü kapatıldı.")}
            />
            <SalterSatiri
              baslik="Elden yardım için şehirdeki aileyi öner"
              aciklama="Eşya vermek veya elden yardım etmek isteyen kişiye, sitedeki yardım başvurularından kendi şehrindeki en fazla 2 ailenin adı, ilçesi, ihtiyacı ve telefonu verilir (kişi başına toplam 4 aile; yorumlarda asla)."
              acik={ayar.yardim_eslestirme_aktif}
              degistir={(v) => void ayarKaydet({ yardim_eslestirme_aktif: v }, v ? "Şehir eşleştirme açıldı." : "Şehir eşleştirme kapatıldı.")}
            />
          </div>
        </section>
      )}

      {bolum === "yapay_zeka" && (
        <form onSubmit={kaydet} className="min-w-0 space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-bold text-gray-900">Yapay zeka</h2>
            <p className="text-xs text-gray-500">Hangi modelin, ne kadar bekleyip, hangi üslupla cevap vereceği.</p>
          </div>
          <ModelSecici secili={taslak.model} sec={(id) => guncelle("model", id)} />

          <div>
            <label htmlFor="dm-gecikme" className={ETIKET_SINIFI}>Cevaplamadan önce bekleme (saniye)</label>
            <input id="dm-gecikme" type="number" min={0} max={60} value={taslak.gecikme_saniye} onChange={(e) => guncelle("gecikme_saniye", Number(e.target.value))} className={`${ALAN_SINIFI} max-w-[140px]`} />
            <p className="mt-1 text-[11px] text-gray-500">Kişi bu sürede art arda yazarsa hepsine tek cevap verilir. Önerilen: 8.</p>
          </div>

          <div>
            <label htmlFor="dm-talimat" className={ETIKET_SINIFI}>Konuşma üslubu ve kurallar</label>
            <textarea id="dm-talimat" rows={12} value={taslak.sistem_talimati} onChange={(e) => guncelle("sistem_talimati", e.target.value)} className={`${METIN_ALANI_SINIFI} text-xs leading-relaxed`} />
            <p className="mt-1 text-[11px] text-gray-500">
              Asistan bunlara ek olarak her cevapta şunları kendiliğinden bilir: aktif gönderileriniz ve onlara özel talimatlar, sitedeki bağış
              kalemleri ve fiyatları, şehir bazlı yardım başvuruları, kişiyle önceki konuşması ve hakkındaki not, öğrenilen cevaplar.
            </p>
          </div>
          {kaydetDugmesi}
        </form>
      )}

      {bolum === "baglantilar" && (
        <>
          <form onSubmit={kaydet} className="min-w-0 space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
            <div>
              <h2 className="text-sm font-bold text-gray-900">API anahtarları</h2>
              <p className="text-xs text-gray-500">Gizli depolamada saklanır, burada maskeli görünür. Değiştirmek için yeni değeri yazıp kaydedin.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {anahtarAlani("openrouter_api_key", "dm-or", "OpenRouter API anahtarı", ayar.env_openrouter, "sk-or-...")}
              {anahtarAlani("instagram_access_token", "dm-ig", "Instagram erişim anahtarı", ayar.env_instagram, "IGAA...")}
              <div>
                <label htmlFor="dm-vt" className={ETIKET_SINIFI}>Instagram doğrulama kodu (Verify Token)</label>
                <input id="dm-vt" value={taslak.instagram_verify_token} onChange={(e) => guncelle("instagram_verify_token", e.target.value)} className={ALAN_SINIFI} />
              </div>
              {anahtarAlani("manychat_api_key", "dm-mc", "ManyChat API anahtarı", ayar.env_manychat, "ManyChat → Settings → API")}
            </div>
            {kaydetDugmesi}
          </form>

          <section className="min-w-0 space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
            <div>
              <h2 className="text-sm font-bold text-gray-900">Meta (Instagram) webhook</h2>
              <p className="text-xs text-gray-500">Meta geliştirici panelinde Instagram webhook ayarına yapıştırın.</p>
            </div>
            <KopyaAlani etiket="Callback URL" deger={WEBHOOK_URL} />
            <KopyaAlani etiket="Verify Token" deger={ayar.instagram_verify_token} />
            <p className="text-[11px] text-gray-500">Abone olunacak alanlar: <b>messages</b>, <b>messaging_reactions</b>, <b>comments</b>.</p>
          </section>

          <section className="min-w-0 space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-gray-900">ManyChat</h2>
                <p className="text-xs text-gray-500">Actions → External Request ile bağlayın.</p>
              </div>
              <button type="button" onClick={() => void gizliYenile()} className="shrink-0 text-[11px] font-medium text-orange-600 hover:text-orange-700">
                <FontAwesomeIcon icon={faRotate} className="mr-1" /> Anahtarı yenile
              </button>
            </div>
            {!ayar.manychat_api_key && !ayar.env_manychat && (
              <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-800">
                External Request ile cevapların Instagram&apos;a gitmesi için yukarıya <b>ManyChat API anahtarını</b> girmeniz gerekir.
              </p>
            )}
            {ayar.manychat_gizli_anahtar ? (
              <KopyaAlani etiket="Request URL (POST) · gizli anahtar içerir, paylaşmayın" deger={manychatUrl} />
            ) : (
              <p className="text-[11px] text-gray-500">Gizli anahtar ortam değişkeninden (MANYCHAT_WEBHOOK_TOKEN) kullanılıyor.</p>
            )}
            <div>
              <span className={ETIKET_SINIFI}>Body</span>
              <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl bg-gray-900 p-3 text-[11px] text-gray-100">{MANYCHAT_GOVDE}</pre>
            </div>
            <ul className="list-disc space-y-1 pl-4 text-[11px] text-gray-500">
              <li>Hikaye yanıtı akışında URL&apos;nin sonuna <code>&amp;type=story_reply</code>, yorum akışında <code>&amp;type=comment</code> ekleyin.</li>
              <li>Facebook Messenger akışında URL&apos;nin sonuna <code>&amp;kanal=facebook</code> ekleyin.</li>
              <li>Response mapping gerekmez; cevap ManyChat API ile doğrudan DM&apos;e gönderilir.</li>
            </ul>
          </section>
        </>
      )}

      {bolum === "hafiza" && (
      <section className="min-w-0 space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
        <div>
          <h2 className="text-sm font-bold text-gray-900">Öğrenilen cevaplar ({hafiza.length})</h2>
          <p className="text-xs text-gray-500">
            Asistan benzer sorularda bu cevapları örnek alır. Instagram&apos;dan sizin verdiğiniz cevaplar ve &quot;Doğrusunu öğret&quot; ile
            yaptığınız düzeltmeler buraya kendiliğinden eklenir.
          </p>
        </div>
        <form onSubmit={hafizaElleEkle} className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3">
          <input value={yeniSoru} onChange={(e) => setYeniSoru(e.target.value)} maxLength={2000} placeholder="Takipçinin sorusu (örn: Kargo ile kıyafet gönderebilir miyim?)" aria-label="Yeni hafıza sorusu" className={`${ALAN_SINIFI} bg-white`} />
          <textarea value={yeniCevap} onChange={(e) => setYeniCevap(e.target.value)} rows={3} maxLength={4000} placeholder="Bizim vereceğimiz doğru cevap" aria-label="Yeni hafıza cevabı" className={`${METIN_ALANI_SINIFI} bg-white`} />
          <button type="submit" disabled={hafizaEkleniyor || !yeniSoru.trim() || !yeniCevap.trim()} className={`${BUTON.ana} w-full`}>
            <FontAwesomeIcon icon={hafizaEkleniyor ? faSpinner : faPlus} spin={hafizaEkleniyor} /> Hafızaya Ekle
          </button>
        </form>
        {hafiza.length > 5 && (
          <input value={hafizaArama} onChange={(e) => setHafizaArama(e.target.value)} placeholder="Hafızada ara…" aria-label="Hafızada ara" className={ALAN_SINIFI} />
        )}
        {gosterilenHafiza.length === 0 ? (
          <p className="py-4 text-center text-xs text-gray-400">Henüz öğrenilmiş bir cevap yok.</p>
        ) : (
          <ul className="max-h-[520px] space-y-2 overflow-y-auto">
            {gosterilenHafiza.map((h) => {
              const rozet = KAYNAK_ROZETI[h.kaynak] ?? KAYNAK_ROZETI.panel_ogreti;
              return (
                <li key={h.id} className="min-w-0 space-y-1.5 rounded-xl border border-gray-100 bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${rozet.sinif}`}>{rozet.etiket}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-gray-400">{tarihBicimle(h.tarih)}</span>
                      <button type="button" onClick={() => void hafizaSil(h.id)} aria-label="Hafıza kaydını sil" className="ui-focus flex h-7 w-7 items-center justify-center rounded-lg text-xs text-red-500 hover:bg-red-50">
                        <FontAwesomeIcon icon={faTrash} />
                      </button>
                    </div>
                  </div>
                  <p className="break-words text-xs text-gray-700"><span className="font-semibold text-gray-500">Soru: </span>{h.soru}</p>
                  <p className="whitespace-pre-wrap break-words text-xs text-gray-700"><span className="font-semibold text-emerald-600">Doğru cevap: </span>{h.dogru_cevap}</p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      )}
    </div>
  );
}
