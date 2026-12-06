"use client";
import { useT } from "@/lib/i18n";
import { SettingsShell } from "@/components/Settings";
import { SettingForm } from "@/components/SettingForm";

export default function Page() {
  const t = useT();
  return (
    <SettingsShell title={t("ui.s.financial")}>
      <SettingForm
        settingKey="settings.finance"
        title={t("st.finance")}
        desc={t("st.financeDesc")}
        fields={[
          {
            name: "invoiceDueDays",
            label: t("st.invoiceDueDays"),
            type: "number",
            min: 1,
            max: 365,
          },
          {
            name: "monthlyDueDay",
            label: t("st.monthlyDueDay"),
            type: "number",
            min: 1,
            max: 28,
            hint: t("st.monthlyDueDayHint"),
          },
          {
            name: "invoiceFormat",
            label: t("st.invoiceFormat"),
            hint: t("st.documentFormatHint"),
          },
          {
            name: "receiptFormat",
            label: t("st.receiptFormat"),
            hint: t("st.documentFormatHint"),
          },
        ]}
      />
    </SettingsShell>
  );
}
