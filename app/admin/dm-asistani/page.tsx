import type { Metadata } from "next";
import DmAsistaniEkrani from "@/components/admin/dm/DmAsistaniEkrani";

export const metadata: Metadata = {
  title: "DM Asistanı - Çocuklar Üşümesin",
  robots: { index: false, follow: false },
};

export default function DmAsistaniSayfasi() {
  return <DmAsistaniEkrani />;
}
