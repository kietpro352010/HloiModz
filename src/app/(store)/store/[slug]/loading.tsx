import { PageSectionSkeleton } from "@/components/shared/PageSectionSkeleton";

export default function ProductDetailLoading() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <PageSectionSkeleton />
    </div>
  );
}
