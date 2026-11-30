import { after, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { ayarlariOku, kisiIdTemizle } from "@/lib/dmStorage";
import { adminEchoIsle, gelenIsle, type GelenOlay } from "@/lib/dmBeyin";

// Gecikme + yapay zeka (büyük modeller yavaş olabilir) + gönderim süresi için.
export const maxDuration = 180;

/** Meta webhook doğrulaması. */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const mode = p.get("hub.mode");
  const token = p.get("hub.verify_token");
  const challenge = p.get("hub.challenge") ?? "";

  const ayar = await ayarlariOku();
  const beklenen = ayar.instagram_verify_token || process.env.INSTAGRAM_VERIFY_TOKEN || "";
  if (mode === "subscribe" && beklenen && token === beklenen) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

/** INSTAGRAM_APP_SECRET tanımlıysa X-Hub-Signature-256 imzasını doğrular. */
function imzaGecerli(ham: string, imza: string | null): boolean {
  const sir = process.env.INSTAGRAM_APP_SECRET || process.env.META_APP_SECRET;
  if (!sir) return true;
  if (!imza?.startsWith("sha256=")) return false;
  const beklenen = Buffer.from(`sha256=${createHmac("sha256", sir).update(ham).digest("hex")}`);
  const gelen = Buffer.from(imza);
  return beklenen.length === gelen.length && timingSafeEqual(beklenen, gelen);
}

type Ek = { type?: string; payload?: { url?: string } };

type Mesajlasma = {
  sender?: { id?: string };
  recipient?: { id?: string };
  message?: {
    mid?: string;
    text?: string;
    is_echo?: boolean;
    is_deleted?: boolean;
    attachments?: Ek[];
    reply_to?: { story?: { url?: string; id?: string }; mid?: string };
  };
  reaction?: { mid?: string; action?: string; reaction?: string; emoji?: string };
};

type Degisiklik = {
  field?: string;
  value?: {
    id?: string;
    text?: string;
    from?: { id?: string; username?: string };
    media?: { id?: string };
  };
};

type Giris = { id?: string; messaging?: Mesajlasma[]; changes?: Degisiklik[] };

type Is = { kisi: string; calistir: () => Promise<unknown> };

/** Mesajlaşma olayını merkezi beyne uygun iş birimine çevirir. */
function mesajIsi(olay: Mesajlasma): Is | null {
  const m = olay.message;

  if (m?.is_echo) {
    const kisi = kisiIdTemizle(olay.recipient?.id);
    if (!kisi || !m.text) return null;
    const text = m.text;
    return { kisi, calistir: () => adminEchoIsle(kisi, text, m.mid) };
  }

  const kisi = kisiIdTemizle(olay.sender?.id);
  if (!kisi) return null;

  if (olay.reaction) {
    if (olay.reaction.action !== "react") return null;
    const emoji = olay.reaction.emoji || "❤️";
    return {
      kisi,
      calistir: () => gelenIsle({ kanal: "instagram", kisi_id: kisi, metin: emoji, tur: "tepki" }, { gonder: true }),
    };
  }

  if (!m || m.is_deleted) return null;
  const metin = (m.text ?? "").trim();
  const ekler = Array.isArray(m.attachments) ? m.attachments : [];

  let gelen: GelenOlay;
  if (ekler.some((e) => e.type === "story_mention")) {
    gelen = { kanal: "instagram", kisi_id: kisi, metin: metin || "[Bizi hikayesinde etiketledi]", tur: "hikaye_paylasimi", mid: m.mid, gorsel_url: ekler[0]?.payload?.url ?? null };
  } else if (ekler.length > 0) {
    // Görsel / dekont / ses vb.: cevap verilmez, yönetici bakar.
    gelen = { kanal: "instagram", kisi_id: kisi, metin: metin || "[Görsel / ek gönderildi]", tur: "ek", mid: m.mid, gorsel_url: ekler[0]?.payload?.url ?? null };
  } else if (m.reply_to?.story) {
    gelen = { kanal: "instagram", kisi_id: kisi, metin: metin || "❤️", tur: "hikaye_yaniti", mid: m.mid, gorsel_url: m.reply_to.story.url ?? null };
  } else if (metin) {
    gelen = { kanal: "instagram", kisi_id: kisi, metin, tur: "dm", mid: m.mid };
  } else {
    return null;
  }
  return { kisi, calistir: () => gelenIsle(gelen, { gonder: true }) };
}

/** Gönderi yorumu olayı (yalnızca başkalarının yorumları). */
function yorumIsi(hesapId: string | undefined, d: Degisiklik): Is | null {
  if (d.field !== "comments" || !d.value) return null;
  const { id: yorumId, text, from } = d.value;
  const kisi = kisiIdTemizle(from?.id);
  // Kendi yorum cevaplarımız da webhook olarak gelir; döngüye girmemek için atlanır.
  if (!kisi || !yorumId || !text?.trim() || from?.id === hesapId) return null;
  const gelen: GelenOlay = { kanal: "instagram", kisi_id: kisi, username: from?.username, metin: text.trim(), tur: "yorum", mid: `yorum-${yorumId}`, yorum_id: yorumId };
  return { kisi, calistir: () => gelenIsle(gelen, { gonder: true }) };
}

export async function POST(req: Request) {
  const ham = await req.text();
  if (!imzaGecerli(ham, req.headers.get("x-hub-signature-256"))) {
    return new Response("Invalid signature", { status: 401 });
  }

  let govde: { entry?: Giris[] } | null = null;
  try {
    govde = JSON.parse(ham);
  } catch {
    return NextResponse.json({ ok: true });
  }

  const isler = (govde?.entry ?? []).flatMap((e) => [
    ...(e.messaging ?? []).map(mesajIsi),
    ...(e.changes ?? []).map((d) => yorumIsi(e.id, d)),
  ]).filter((i): i is Is => i !== null);

  // Meta'ya hemen 200 dönülür; gecikme ve cevap gönderimi yanıt sonrasında yapılır.
  // Aynı kişinin olayları sırayla (kayıt dosyası çakışmasın), farklı kişilerinki paralel işlenir.
  if (isler.length) {
    const kisiBasina = new Map<string, Is[]>();
    for (const is of isler) kisiBasina.set(is.kisi, [...(kisiBasina.get(is.kisi) ?? []), is]);
    after(async () => {
      await Promise.all(
        [...kisiBasina.values()].map(async (sira) => {
          for (const is of sira) {
            await is.calistir().catch((err) => console.error("Instagram webhook olayı işlenemedi:", err));
          }
        })
      );
    });
  }
  return NextResponse.json({ ok: true });
}
