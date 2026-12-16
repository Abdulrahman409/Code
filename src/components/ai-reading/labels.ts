/** Message key for each AI-read field's label. */
export const FIELD_LABELS: Record<string, string> = {
  deedNumber: "assetForm.deedNumber",
  district: "assetForm.district",
  areaSqm: "assetForm.areaSqm",
  tenantName: "leases.tenantName",
  startDate: "leases.startDate",
  endDate: "leases.endDate",
  annualRent: "leases.annualRent",
  paymentFrequency: "leases.paymentFrequency",
  ejarContractNumber: "leases.ejarContractNumber",
};

const FREQUENCIES = ["MONTHLY", "QUARTERLY", "SEMI_ANNUAL", "ANNUAL"];

/** A read value as shown: payment frequency in words, everything else as read. */
export function shownValue(t: (key: string) => string, field: string, value: string) {
  return field === "paymentFrequency" && FREQUENCIES.includes(value)
    ? t(`leases.frequencies.${value}`)
    : value;
}
