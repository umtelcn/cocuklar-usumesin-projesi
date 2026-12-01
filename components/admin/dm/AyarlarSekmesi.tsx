"use client";

import { useState, type FormEvent } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCopy, faFloppyDisk, faPlus, faRotate, faSpinner, faTrash } from "@fortawesome/free-solid-svg-icons";
import { adminIstek, hataMesaji } from "@/lib/adminApi";
import { ALAN_SINIFI, BUTON, ETIKET_SINIFI, METIN_ALANI_SINIFI, tarihBicimle, useBildirim } from "@/components/admin/ortak";
import { ModelSecici } from "@/components/admin/dm/parcalar";
import type { AyarKaydet, Ayarlar, Hafiza } from "@/components/admin/dm/tipler";

const SITE = "https://www.cocuklarusumesindestek.com";
const WEBHOOK_URL = `${SITE}/api/instagram-webhook`;

const MANYCHAT_GOVDE = `Body → "Add Full Subscriber Data" (tek tık, başka alan gerekmez)

veya elle:
{
  "subscriber_id": "{{user_id}}",
  "ig_username": "{{ig_username}}",
  "name": "{{full_name}}",
  "last_input_text": "{{last_input_text}}",
  "type": "dm"
}`;

const KAYNAK_ROZETI: Record<Hafiza["kaynak"], { etiket: string; sinif: string }> = {
  instagram_admin: { etiket: "Instagram'dan öğrendi", sinif: "bg-violet-50 text-violet-700 border-violet-100" },
  panel_ogreti: { etiket: "Panelden öğretildi", sinif: "bg-sky-50 text-sky-700 border-sky-100" },
};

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
  const [taslak, setTaslak] = useState(ayar);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [yeniSoru, setYeniSoru] = useState("");
  const [yeniCevap, setYeniCevap] = useState("");
  const [hafizaEkleniyor, setHafizaEkleniyor] = useState(false);
  const [hafizaArama, setHafizaArama] = useState("");

  const guncelle = <K extends keyof Ayarlar>(alan: K, deger: Ayarlar[K]) => setTaslak((a) => ({ ...a, [alan]: deger }));

  const kaydet = async (e: FormEvent) => {
    e.preventDefault();
    setKaydediliyor(true);
    const { model, gecikme_saniye, sistem_talimati, openrouter_api_key, instagram_access_token, instagram_verify_token, manychat_api_key } = taslak;
    await ayarKaydet(
      { model, gecikme_saniye, sistem_talimati, openrouter_api_key, instagram_access_token, instagram_verify_token, manychat_api_key },
      "Yapay zeka ve bağlantı ayarları kaydedildi."
    );
    setKaydediliyor(false);
  };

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

  return (
    <div className="min-w-0 space-y-3">
      <form onSubmit={kaydet} className="donation-panel min-w-0 space-y-4 p-4">
        <h3 className="text-sm font-bold text-gray-800">⚙️ Yapay Zeka Ayarları</h3>
        <ModelSecici secili={taslak.model} sec={(id) => guncelle("model", id)} />

        <div>
          <label htmlFor="dm-gecikme" className={ETIKET_SINIFI}>Cevap Gecikmesi (Saniye)</label>
          <input id="dm-gecikme" type="number" min={0} max={60} value={taslak.gecikme_saniye} onChange={(e) => guncelle("gecikme_saniye", Number(e.target.value))} className={ALAN_SINIFI} />
          <p className="mt-1 text-[11px] text-gray-500">Bu sürede kişi yeni mesaj atarsa AI hepsini birlikte, tek cevapla yanıtlar.</p>
        </div>

        <div>
          <label htmlFor="dm-talimat" className={ETIKET_SINIFI}>Konuşma Üslubu ve Sistem Kuralları</label>
          <textarea id="dm-talimat" rows={12} value={taslak.sistem_talimati} onChange={(e) => guncelle("sistem_talimati", e.target.value)} className={`${METIN_ALANI_SINIFI} text-xs`} />
          <p className="mt-1 text-[11px] text-gray-500">
            Bunlara ek olarak AI her cevapta otomatik olarak şunları bilir: aktif hikaye, çocuk kampanyaları, sitedeki güncel bağış kalemleri
            (urunler), son gönderiler (instagram_posts), kişinin hafızası ve son 15 mesajı, öğrenilen cevaplar.
          </p>
        </div>

        <div className="space-y-3 rounded-xl border border-gray-200 p-3.5">
          <p className="text-sm font-semibold text-gray-700">🔑 API Anahtarları</p>
          <div>
            <label htmlFor="dm-or" className={ETIKET_SINIFI}>OpenRouter API Key</label>
            <input id="dm-or" type="password" autoComplete="off" value={taslak.openrouter_api_key} onChange={(e) => guncelle("openrouter_api_key", e.target.value)} placeholder={ayar.env_openrouter ? "Ortam değişkeninden kullanılıyor" : "sk-or-..."} className={ALAN_SINIFI} />
          </div>
          <div>
            <label htmlFor="dm-ig" className={ETIKET_SINIFI}>Instagram Access Token</label>
            <input id="dm-ig" type="password" autoComplete="off" value={taslak.instagram_access_token} onChange={(e) => guncelle("instagram_access_token", e.target.value)} placeholder={ayar.env_instagram ? "Ortam değişkeninden kullanılıyor" : "IGAA..."} className={ALAN_SINIFI} />
          </div>
          <div>
            <label htmlFor="dm-vt" className={ETIKET_SINIFI}>Instagram Verify Token</label>
            <input id="dm-vt" value={taslak.instagram_verify_token} onChange={(e) => guncelle("instagram_verify_token", e.target.value)} className={ALAN_SINIFI} />
          </div>
          <div>
            <label htmlFor="dm-mc" className={ETIKET_SINIFI}>ManyChat API Key (isteğe bağlı)</label>
            <input id="dm-mc" type="password" autoComplete="off" value={taslak.manychat_api_key} onChange={(e) => guncelle("manychat_api_key", e.target.value)} placeholder={ayar.env_manychat ? "Ortam değişkeninden kullanılıyor" : "ManyChat → Settings → API"} className={ALAN_SINIFI} />
            <p className="mt-1 text-[11px] text-gray-500">Girilirse ManyChat cevapları gecikmeli olarak API ile gönderilir; girilmezse cevap anında Dynamic Block olarak döner.</p>
          </div>
          <p className="text-[11px] text-gray-500">Anahtarlar özel (herkese kapalı) depolamada saklanır ve maskeli gösterilir. Değiştirmek için yeni değeri yazıp kaydedin.</p>
        </div>

        <button type="submit" disabled={kaydediliyor} className={`${BUTON.ana} w-full`}>
          <FontAwesomeIcon icon={kaydediliyor ? faSpinner : faFloppyDisk} spin={kaydediliyor} /> Ayarları Kaydet
        </button>
      </form>

      <section className="donation-panel min-w-0 space-y-3 p-4">
        <h3 className="text-sm font-bold text-gray-800">🔗 Bağlantı Bilgileri</h3>
        <div className="space-y-3 rounded-xl border border-gray-200 p-3.5">
          <p className="text-xs font-semibold text-gray-700">Meta (Instagram) Webhook</p>
          <KopyaAlani etiket="Callback URL (Meta paneline yapıştırın)" deger={WEBHOOK_URL} />
          <KopyaAlani etiket="Verify Token" deger={ayar.instagram_verify_token} />
          <p className="text-[11px] text-gray-500">Abone olunacak alanlar: <b>messages</b>, <b>messaging_reactions</b>, <b>comments</b> (yorum cevaplayıcı için).</p>
        </div>
        <div className="space-y-3 rounded-xl border border-gray-200 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-gray-700">ManyChat External Request</p>
            <button type="button" onClick={() => void gizliYenile()} className="text-[11px] font-medium text-orange-600 hover:text-orange-700">
              <FontAwesomeIcon icon={faRotate} className="mr-1" /> Anahtarı yenile
            </button>
          </div>
          {ayar.manychat_gizli_anahtar ? (
            <KopyaAlani etiket="POST URL (gizli anahtar içerir, paylaşmayın)" deger={manychatUrl} />
          ) : (
            <p className="text-[11px] text-gray-500">Gizli anahtar ortam değişkeninden (MANYCHAT_WEBHOOK_TOKEN) kullanılıyor.</p>
          )}
          <div>
            <span className={ETIKET_SINIFI}>Body (JSON)</span>
            <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl bg-gray-900 p-3 text-[11px] text-gray-100">{MANYCHAT_GOVDE}</pre>
            <p className="mt-1 text-[11px] text-gray-500">
              Hikaye yanıtı akışında URL&apos;ye <code>&amp;type=story_reply</code>, hikaye etiketlemede <code>&amp;type=story_mention</code>, yorum
              akışında <code>&amp;type=comment</code> ekleyin. Response mapping gerekmez (Dynamic Block döner); Custom Field&apos;a yazmak için{" "}
              <code>&amp;yanit=json</code> ekleyip <code>$.cevap</code> eşleyin. Cevap 8 sn&apos;de yetişmezse ManyChat API anahtarıyla ayrıca
              gönderilir; <code>&amp;mod=gecikmeli</code> ayarlardaki gecikmeyi uygular. <code>secret</code> olarak Instagram Verify Token da kabul edilir.
            </p>
          </div>
        </div>
      </section>

      <section className="donation-panel min-w-0 space-y-3 p-4">
        <div>
          <h3 className="text-sm font-bold text-gray-800">🧠 Öğrenen Hafıza ({hafiza.length})</h3>
          <p className="text-[11px] text-gray-500">
            AI benzer sorularda bu cevapların bilgisini ve üslubunu örnek alır. Instagram&apos;dan elle verdiğiniz cevaplar ve sohbetlerdeki
            &quot;✏️ Doğrusunu Öğret&quot; düzeltmeleri buraya otomatik eklenir.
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
    </div>
  );
}
