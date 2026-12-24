export const APP_CONFIG = {
  productName: process.env.APP_NAME ?? "AIC Workspace",
  organisationPlaceholder: "[AIC organisation name]",
  contactEmailPlaceholder: "[AIC contact email]",
  grievanceOfficerPlaceholder: "[AIC Grievance Officer name and email]",
  speechServicePlaceholder: "[AIC speech service]",
  keepReasonPlaceholder: "[Reason for keeping records, confirmed by AIC's legal adviser]",
  dataBoardPlaceholder: "[Data Protection Board of India reporting link]",
  defaultTimeZone: "Asia/Kolkata",
  defaultLocale: "en" as const,
  supportedLocales: ["en", "hi"] as const,
  speechLocales: ["en", "hi", "bn"] as const,
  sessionIdleHours: 12,
  /** Nobody stays signed in longer than this, however much they use it. */
  sessionMaxDays: 7,
  otpExpiryMinutes: 10,
  otpMaxAttempts: 5,
  invitationExpiryDays: 7,
  anchorMinStartups: 2,
  anchorMaxStartups: 3,
  anchorMinMonths: 6,
  anchorMaxMonths: 8,
  /** How long a specialist helps with one need, counted from the day they accept. AIC may change it. */
  specialistDays: 31,
  notesRetentionDaysAfterEnd: 30,
  dataRequestDueDays: 30,
} as const;

export type AppLocale = (typeof APP_CONFIG.supportedLocales)[number];
export type SpeechLocale = (typeof APP_CONFIG.speechLocales)[number];
