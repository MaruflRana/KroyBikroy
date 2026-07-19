interface MoneyProps {
  amountMinor: number;
  period: "FIXED" | "HOUR" | "DAY" | "WEEK" | "MONTH" | "YEAR";
  locale: "en" | "bn";
}

const periodLabels = {
  en: { FIXED: "", HOUR: "/ hour", DAY: "/ day", WEEK: "/ week", MONTH: "/ month", YEAR: "/ year" },
  bn: { FIXED: "", HOUR: "/ ঘণ্টা", DAY: "/ দিন", WEEK: "/ সপ্তাহ", MONTH: "/ মাস", YEAR: "/ বছর" },
} as const;

export function Money({ amountMinor, period, locale }: MoneyProps) {
  const value = new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  }).format(amountMinor / 100);
  return (
    <span className="money">
      {value} {periodLabels[locale][period]}
    </span>
  );
}
