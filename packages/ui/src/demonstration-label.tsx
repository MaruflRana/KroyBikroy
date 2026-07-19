export function DemonstrationLabel({ locale = "en" }: { locale?: "en" | "bn" }) {
  return (
    <span
      className="demo-label"
      lang="en"
      title={locale === "bn" ? "ডেমোনস্ট্রেশন তথ্য" : undefined}
    >
      Demonstration data
    </span>
  );
}
