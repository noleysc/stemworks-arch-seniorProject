import { InvitePreviewPage } from "@/components/experiences/event-preview-page";

export const dynamic = "force-dynamic";

export default function Page({ params }: { params: { slug: string } }) {
  return <InvitePreviewPage desk="pampered_soul" slug={params.slug} />;
}
