import { NaradLoader } from "@/components/NaradLoader";

export function AnalysisSkeleton() {
  return (
    <div className="mt-6">
      <NaradLoader variant="report" showSteps />
    </div>
  );
}
