import { NaradLoader } from "@/components/NaradLoader";

export default function RootLoading() {
  return (
    <main className="mx-auto w-full max-w-[1280px] px-3 sm:px-4 py-6">
      <NaradLoader variant="page" showSteps />
    </main>
  );
}
