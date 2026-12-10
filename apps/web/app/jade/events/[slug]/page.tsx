import { ExperienceEditorPage } from "@/components/experiences/event-editor-page";

export const dynamic = "force-dynamic";

export default function Page({ params }: { params: { slug: string } }) {
  return <ExperienceEditorPage desk="jade" slug={params.slug} />;
}
